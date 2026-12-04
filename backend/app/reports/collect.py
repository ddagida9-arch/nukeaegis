"""Data adapter: turns the platform's stored data into the renderer-neutral ReportDoc.

Rules (enforced here, covered by tests):
  * no number is computed or estimated here — values are copied from approved model outputs, observations, forecasts,
    the shelter DB and the evacuation engine, each labelled with its kind, source and time;
  * a chapter without data says "데이터 미연동" / "분석 미수행" with the reason — never filler values;
  * samples (is_sample) and unapproved / rejected uploads are never included;
  * the educational visual (flash / cloud / rings) is described as an illustration, not as a damage estimate.
"""
from __future__ import annotations

import base64
import binascii
import io
import json
import re
import secrets
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import Response
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from ..config import get_settings
from ..db import rows
from ..security import User
from .models import Block, ChapterDoc, MapImage, ReportDoc, ReportRequest, Table

KST = ZoneInfo('Asia/Seoul')
SEED = Path(__file__).resolve().parents[2] / 'seed'
VERSION = '1.0'
DISCLAIMER = ('이 보고서는 민방위·재난대응 교육과 계획 검토를 위한 자료입니다. 시각화 효과(섬광·버섯구름·충격파 링)는 연출이며 실제 피해 범위를 '
              '나타내지 않습니다. 피해 관련 수치는 관리자 검토를 통과한 외부 모델 결과에 한해 원문 그대로 옮겼고, 이 시스템은 피해를 계산하지 않습니다. '
              '기상·방사선 자료는 수집 시점의 값이며, 실제 상황에서는 정부의 공식 경보와 안내(재난문자·방송)를 따르십시오.')
KIND_KO = {'thermal': '열복사', 'blast': '폭풍압', 'initial_radiation': '초기 방사선', 'fallout': '방사성 낙진', 'building_protection': '건물 방호',
           'shelter_exposure': '대피시설 노출', 'other': '기타'}
QTY_KO = {'ambient_dose_equivalent_rate': '주변선량당량률', 'air_kerma_rate': '공기커마율', 'exposure_rate': '조사선량률', 'gamma_dose_rate': '감마선량률',
          'air_concentration': '공기 중 농도', 'time_integrated_concentration': '시간적분 농도', 'deposition': '지표 침적량', 'dose': '누적 선량',
          'trajectory': '공기 궤적', 'other': '기타'}


# ---------------------------------------------------------------- formatting / masking
def kst(v: Any) -> str:
    if not v:
        return '—'
    if isinstance(v, str):
        try:
            v = datetime.fromisoformat(v.replace('Z', '+00:00'))
        except ValueError:
            return v
    if isinstance(v, datetime):
        if v.tzinfo is None:
            v = v.replace(tzinfo=timezone.utc)
        return v.astimezone(KST).strftime('%Y-%m-%d %H:%M KST')
    return str(v)


def num(v: Any, unit: str = '', nd: int = 1) -> str:
    if v is None or v == '':
        return '—'
    try:
        f = float(v)
    except (TypeError, ValueError):
        return str(v)
    s = f'{f:,.0f}' if nd == 0 or (f.is_integer() and abs(f) >= 100) else f'{f:,.{nd}f}'
    return f'{s}{unit}'


EMAIL = re.compile(r'([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9])[A-Za-z0-9.-]*\.([A-Za-z]{2,})')
PHONE = re.compile(r'\b(01[016789])[-\s]?(\d{3,4})[-\s]?(\d{4})\b')


def mask(s: str | None) -> str:
    """Mask e-mail addresses and mobile numbers in free text (titles, inputs, user names)."""
    if not s:
        return ''
    s = EMAIL.sub(lambda m: f'{m.group(1)}***@{m.group(2)}***.{m.group(3)}', s)
    return PHONE.sub(lambda m: f'{m.group(1)}-****-{m.group(3)}', s)


def report_no(now: datetime) -> str:
    return f"RPT-{now.astimezone(KST):%Y%m%d-%H%M%S}-{secrets.token_hex(2).upper()}"


def _ref() -> dict[str, Any]:
    return json.loads((SEED / 'scenario_reference.json').read_text(encoding='utf-8'))


def ref_line(ref: dict[str, Any], r: Any) -> str:
    key, loc = (r['src'], r.get('locator')) if isinstance(r, dict) else (r, None)
    s = ref['sources'].get(key)
    if not s:
        return str(key)
    return f"{s['org']} ({s['year']}) 「{s['title']}」{' · ' + loc if loc else ''} — {s['url']}"


# ---------------------------------------------------------------- map image
def decode_map(req: ReportRequest) -> MapImage:
    if not req.options.include_map:
        return MapImage(status='excluded', caption='지도 이미지를 포함하지 않도록 선택했습니다.')
    if not req.map_image:
        why = req.map_error or '브라우저에서 지도 캡처 결과를 받지 못했습니다.'
        return MapImage(status='failed', caption='지도 이미지 생성 실패', note=why, meta=req.map_meta)
    m = re.match(r'^data:image/png;base64,(.+)$', req.map_image, re.S)
    if not m:
        return MapImage(status='failed', caption='지도 이미지 생성 실패', note='PNG 형식이 아닙니다.', meta=req.map_meta)
    try:
        png = base64.b64decode(m.group(1), validate=True)
    except (binascii.Error, ValueError):
        return MapImage(status='failed', caption='지도 이미지 생성 실패', note='이미지 데이터가 손상되었습니다.', meta=req.map_meta)
    lim = get_settings().report_max_image_mb * 1024 * 1024
    if len(png) > lim:
        return MapImage(status='failed', caption='지도 이미지 생성 실패', note=f'이미지가 너무 큽니다 (최대 {get_settings().report_max_image_mb} MB).', meta=req.map_meta)
    from PIL import Image, UnidentifiedImageError
    try:
        im = Image.open(io.BytesIO(png))
        im.verify()
        im = Image.open(io.BytesIO(png))
        if im.format != 'PNG' or im.width * im.height > 50_000_000:
            raise ValueError('not a reasonable PNG')
        w, h = im.size
        # re-encode: strips any ancillary chunks, normalises colour mode (no alpha → safe in PDF and Word)
        buf = io.BytesIO()
        im.convert('RGB').save(buf, 'PNG', optimize=True)
        png = buf.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError):
        return MapImage(status='failed', caption='지도 이미지 생성 실패', note='이미지를 읽을 수 없습니다.', meta=req.map_meta)
    meta = req.map_meta
    cap = '현재 Cesium 3D 지구본 분석 화면'
    if meta:
        cap += f' · 캡처 {kst(meta.captured_at)}'
    return MapImage(status='ok', png=png, width=w, height=h, caption=cap, meta=meta)


# ---------------------------------------------------------------- data access
async def model_outputs(c: AsyncConnection, scenario_id: int | None, lat: float, lon: float) -> list[dict[str, Any]]:
    """Approved outputs registered for this scenario or covering the analysis location. Never pending / rejected."""
    return rows(await c.execute(text("""
        SELECT id, scenario_id, title, layer_kind, format, feature_count, provenance, reviewed_at, created_at, sha256,
               CASE WHEN format = 'geojson' THEN geojson END AS geojson, tileset_url
        FROM model_outputs
        WHERE review_status = 'approved'
          AND ((CAST(:sid AS bigint) IS NOT NULL AND scenario_id = :sid)
               OR (geom_bbox IS NOT NULL AND ST_Intersects(geom_bbox, ST_Buffer(ST_SetSRID(ST_MakePoint(:lon, :lat), 4326), 0.05))))
        ORDER BY layer_kind, id"""), {'sid': scenario_id, 'lat': lat, 'lon': lon}))


async def rad_near(c: AsyncConnection, lat: float, lon: float, km: float = 60) -> tuple[list[dict[str, Any]], int]:
    real = rows(await c.execute(text("""
        SELECT s.id, s.network, s.station_id, s.name, s.operator, s.source, s.license,
               ST_Distance(s.geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography) / 1000 AS km,
               m.observed_at, m.period_s, m.quantity, m.value, m.unit, m.value_nsv_h, m.qc_status, m.collected_at
        FROM rad_stations s
        LEFT JOIN LATERAL (SELECT * FROM rad_measurements x WHERE x.station_pk = s.id AND NOT x.is_sample ORDER BY observed_at DESC LIMIT 1) m ON TRUE
        WHERE NOT s.is_sample AND ST_DWithin(s.geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :r)
        ORDER BY km LIMIT 10"""), {'lat': lat, 'lon': lon, 'r': km * 1000}))
    samples = (await c.execute(text("""SELECT count(*) FROM rad_stations WHERE is_sample
        AND ST_DWithin(geom, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, :r)"""), {'lat': lat, 'lon': lon, 'r': km * 1000})).scalar_one()
    return real, samples


async def dispersion_runs(c: AsyncConnection, lat: float, lon: float, run_id: int | None) -> list[dict[str, Any]]:
    return rows(await c.execute(text("""
        SELECT id, title, model_name, model_version, organization, source_url, license, quantity, unit, species, levels_m, run_at,
               valid_from, valid_to, met_data, assumptions, limitations, uncertainty, validation, reviewed_at
        FROM dispersion_runs
        WHERE review_status = 'approved' AND NOT is_sample
          AND (id = CAST(:rid AS bigint) OR (geom_bbox IS NOT NULL AND ST_Intersects(geom_bbox, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326))))
        ORDER BY (id = CAST(:rid AS bigint)) DESC NULLS LAST, run_at DESC NULLS LAST LIMIT 3"""), {'lat': lat, 'lon': lon, 'rid': run_id}))


async def dispersion_series(c: AsyncConnection, run: dict[str, Any], lat: float, lon: float) -> list[list[str]]:
    from ..dispersion.store import load_grid, sample_point
    frames = rows(await c.execute(text("""SELECT idx, valid_start, valid_end, level_m, species, path FROM dispersion_frames
        WHERE run_id = :r AND kind = 'grid' ORDER BY level_m, species, idx"""), {'r': run['id']}))
    if not frames:
        return []
    lvl, sp = frames[0]['level_m'], frames[0]['species']
    out = []
    for f in [x for x in frames if x['level_m'] == lvl and x['species'] == sp][:48]:
        try:
            v = sample_point(load_grid(f['path']), lat, lon)
        except Exception:  # noqa: BLE001 — a missing frame file is reported, not invented
            v = None
        out.append([kst(f['valid_start']), kst(f['valid_end']), f"{num(lvl, ' m', 0)}{' · ' + sp if sp else ''}",
                    '격자 밖' if v is None else f"{v:.4g} {run['unit']}"])
    return out


async def sources_rows(c: AsyncConnection, keys: list[str]) -> list[Any]:
    return list((await c.execute(text("""SELECT key, name, provider, license, terms_url, enabled, last_success_at, last_status, last_error, config, requires_key,
        interval_s, api_key_enc, category, last_run_at, last_count, last_latency_ms FROM data_sources WHERE key = ANY(:k) ORDER BY category, key"""), {'k': keys})).all())


# ---------------------------------------------------------------- builder
def blk(no: str, title: str, **k: Any) -> Block:
    return Block(no=no, title=title, **k)


def excluded(no: str, title: str) -> Block:
    return Block(no=no, title=title, status='excluded', status_note='보고서 설정에서 이 항목을 제외했습니다.')


async def build(c: AsyncConnection, req: ReportRequest, user: User, *, preview: bool = False) -> ReportDoc:
    now = datetime.now(timezone.utc)
    st = get_settings()
    ref = _ref()
    sc = req.scenario
    s = sc.settings
    loc = s.get('location') or {}
    lat, lon = float(loc['lat']), float(loc['lon'])
    virtual = bool(loc.get('virtual_city'))
    target = f"{mask(loc.get('name') or '')} ({lat:.4f}, {lon:.4f})"
    on = set(req.options.chapters)
    mp = decode_map(req)
    used_sources: set[str] = set()
    facts: list[str] = []

    # ------------------------------------------------ chapter 1
    ch1 = ChapterDoc(no='제1장', key='overview', title='시뮬레이션 개요', blocks=[
        blk('1.1', '분석 목적', paragraphs=[
            '이 보고서는 핵폭발 재난 상황을 가정한 민방위·재난대응 교육 시나리오의 설정, 3D 지도 화면, 그리고 플랫폼에 연동된 기상·환경방사선·대기확산·대피시설·대피 정책 자료를 한 문서로 정리한 것입니다.',
            '목적은 대응 교육과 계획 검토이며, 실제 피해를 예측하거나 공격·표적을 분석하는 것이 아닙니다. 이 시스템은 피해 범위를 계산하지 않습니다.']),
        blk('1.2', '시나리오 개요', tables=[Table(caption='시나리오', columns=['항목', '내용'], widths=[1, 3], rows=[
            ['시나리오 이름', mask(sc.title)], ['설명', mask(sc.summary) or '—'], ['시나리오 식별자', f"{sc.slug or '—'} (DB id {sc.id if sc.id is not None else '—'})"],
            ['시뮬레이션 ID', mask(req.simulation_id)], ['시뮬레이션 시각', f'폭발 연출 기준 T{req.simulation_time_s:+.0f}초'],
        ])]),
        blk('1.3', '분석 대상 및 범위', tables=[Table(caption='분석 대상', columns=['항목', '내용'], widths=[1, 3], rows=[
            ['분석 대상 위치', target], ['위치 구분', '가상도시 (실제 도시 아님 — 실측 자료와 비교하지 않음)' if virtual else '실제 좌표'],
            ['대피시설 검색 반경', f'{req.options.shelter_radius_km:g} km'], ['환경방사선 관측소 검색 반경', '60 km'],
            ['포함한 장', ', '.join(x for x, k in (('3장 3D 공간정보', 'map'), ('4장 피해평가', 'impact'), ('5장 기상', 'weather'), ('6장 방사선', 'radiation'),
                                                  ('7장 대피시설', 'shelters'), ('8장 대피 지원', 'evacuation')) if k in on) or '없음'],
        ])]),
    ])

    # ------------------------------------------------ chapter 2
    burst = {'air': '공중폭발', 'surface': '지표폭발'}.get(s.get('burst'), '—')
    vc = next((v['label_ko'] for v in ref['visual_classes']['classes'] if v['id'] == s.get('visual_class')), '—')
    focus = [next((x['title_ko'] for x in ref['concepts'] if x['id'] == f), f) for f in s.get('focus', [])]
    ch2 = ChapterDoc(no='제2장', key='scenario', title='핵폭발 시나리오', blocks=[
        blk('2.1', '시나리오 설정값', tables=[Table(caption='사용자 입력 설정값 (계산 결과 아님)', columns=['설정', '값'], widths=[1, 3], rows=[
            ['폭발 형태', burst], ['연출 등급', vc], ['기준 날짜', str(s.get('date') or '—')], ['현지 시각', str(s.get('local_time') or '—')],
            ['조명', {'day': '주간', 'night': '야간', 'auto': '시각에 따라 자동'}.get(s.get('lighting'), '—')],
            ['카메라', {'map': '지도', 'orbit': '궤도', 'ground': '지상 시점'}.get(s.get('camera'), '—')],
            ['연출용 바람 방향(향하는 쪽)', num(s.get('wind_to_deg'), '°', 0)], ['학습 중점', ', '.join(focus) or '—'],
        ])]),
        blk('2.2', '폭발 유형', paragraphs=[
            f'선택된 폭발 형태는 {burst}입니다. 이 값은 교육 화면의 연출(구름 모양, 지면 먼지 표현)만 바꾸며, 위력이나 피해 반경을 뜻하지 않습니다.',
            '폭발 형태에 따른 위험의 일반적인 차이는 4장의 참고정보(출처 포함)를 보십시오.']),
        blk('2.3', '시각화 조건', paragraphs=[ref['visual_classes']['note_ko'], ref['disclaimer']['ko']]),
        blk('2.4', '분석 시각 및 기준정보', tables=[Table(caption='기준 시각', columns=['항목', '시각'], widths=[1, 2], rows=[
            ['보고서 생성', kst(now)], ['지도 캡처', kst(mp.meta.captured_at) if mp.meta else '—'],
            ['시나리오 기준 시각', f"{s.get('date') or '—'} {s.get('local_time') or ''} (현지)"], ['시뮬레이션 진행', f'T{req.simulation_time_s:+.0f}초'],
        ])]),
    ])

    # ------------------------------------------------ chapter 3 (map)
    if 'map' in on:
        m = mp.meta
        img_note = None if mp.status == 'ok' else (f'지도 이미지 생성 실패 — {mp.note}' if mp.status == 'failed' else '지도 이미지 제외')
        legend_rows = [[x.get('label', ''), x.get('kind', ''), x.get('color', '')] for x in (m.legend if m else [])]
        ch3 = ChapterDoc(no='제3장', key='map', title='3D 공간정보 분석', blocks=[
            blk('3.1', 'Cesium 3D 지도', paragraphs=['CesiumJS 3D 지구본에서 사용자가 보고 있던 분석 화면을 그대로 캡처했습니다. 화면 비율을 유지했고, 분석 대상 위치를 표시했습니다.'],
                tables=[Table(caption='지도 화면 정보', columns=['항목', '값'], widths=[1, 3], rows=[
                    ['캡처 시각', kst(m.captured_at) if m else '—'], ['원본 크기', f'{m.width} × {m.height} px' if m else '—'],
                    ['카메라', f"위도 {num(m.camera.get('lat'), '', 4)}, 경도 {num(m.camera.get('lon'), '', 4)}, 고도 {num(m.camera.get('height_m'), ' m', 0)}" if m and m.camera else '—'],
                    ['기본 지도', (m.basemap if m else '') or '—'], ['분석 대상 표시', '예' if m and m.target_marked else '아니오 (화면 밖)'],
                ])]),
            blk('3.2', '지형 및 건물정보', status='ok' if m else 'no_data', status_note=None if m else '지도 정보를 받지 못했습니다.',
                tables=[Table(caption='지형·건물 자료', columns=['항목', '내용'], widths=[1, 3], rows=[
                    ['지형', (m.terrain if m else '') or '—'], ['3D 건물', (m.buildings if m else '') or '—'],
                    ['분석 지점 지면 높이', num(req.ground_height_m, ' m', 0) if req.ground_height_m is not None else '—'],
                ])] if m else []),
            blk('3.3', '분석 구역 지도', status='ok' if mp.status == 'ok' else 'no_data' if mp.status == 'failed' else 'excluded',
                status_note=img_note, image='map' if mp.status == 'ok' else None),
            blk('3.4', '지도 이미지 및 범례', status='ok' if m else 'no_data',
                tables=[Table(caption='범례', columns=['표시', '자료 종류', '색'], widths=[3, 2, 1], rows=legend_rows)] if legend_rows else [],
                sources=[f'지도 자료: {a}' for a in (m.attribution if m else [])]),
        ])
    else:
        ch3 = ChapterDoc(no='제3장', key='map', title='3D 공간정보 분석', blocks=[excluded(n, t) for n, t in (('3.1', 'Cesium 3D 지도'), ('3.2', '지형 및 건물정보'), ('3.3', '분석 구역 지도'), ('3.4', '지도 이미지 및 범례'))])

    # ------------------------------------------------ chapter 4 (impact)
    concept = {x['id']: x for x in ref['concepts']}

    def concept_block(no: str, title: str, ids: list[str], outs: list[dict[str, Any]]) -> Block:
        paras, bullets, srcs = [], [], []
        for i in ids:
            x = concept.get(i)
            if not x:
                continue
            paras.append(f"[{x['title_ko']}] {x['body_ko']}")
            bullets += x['key_points_ko']
            srcs += [ref_line(ref, r) for r in x['refs']]
        mine = [o for o in outs if o['layer_kind'] in ids]
        paras.append(f"이 시나리오에 승인된 {title.replace(' 관련 참고정보', '')} 모델 결과: {len(mine)}건" + (' (4.1 참조).' if mine else ' — 수치는 제시하지 않습니다.'))
        return blk(no, title, paragraphs=['다음은 일반 개념 참고정보이며 이 시나리오의 계산값이 아닙니다.', *paras], bullets=bullets, sources=srcs)

    if 'impact' in on:
        outs = await model_outputs(c, sc.id, lat, lon)
        b41: Block
        if not outs:
            b41 = blk('4.1', '검증된 외부 모델 결과', status='no_data', status_note='데이터 미연동 — 승인된 외부 피해평가 모델 결과 없음',
                      paragraphs=['관리자 검토를 통과한 외부 피해평가 모델 결과가 이 시나리오와 위치에 등록되어 있지 않습니다. 이 보고서는 피해 범위나 피해 수치를 제시하지 않습니다.'])
        else:
            tbl = Table(caption='승인된 외부 모델 결과 (원문 그대로, 이 시스템이 계산하지 않음)', columns=['결과', '종류', '모델 · 버전', '기관', '실행', '승인', '객체 수'],
                        widths=[3, 1.2, 2.2, 2, 1.6, 1.6, 0.9],
                        rows=[[o['title'], KIND_KO.get(o['layer_kind'], o['layer_kind']), f"{o['provenance'].get('model_name', '—')} {o['provenance'].get('model_version', '')}",
                               o['provenance'].get('organization', '—'), kst(o['provenance'].get('run_at')), kst(o['reviewed_at']), str(o['feature_count'])] for o in outs])
            tables = [tbl]
            for o in outs:
                fc = o.get('geojson') or {}
                feats = fc.get('features') or []
                keys: list[str] = []
                for f in feats[:200]:
                    for k in (f.get('properties') or {}):
                        if k not in keys and len(keys) < 5:
                            keys.append(k)
                if feats and keys:
                    tables.append(Table(caption=f"「{o['title']}」 객체 속성 (모델 제공값)", columns=keys,
                                        rows=[[str((f.get('properties') or {}).get(k, '—'))[:120] for k in keys] for f in feats[:60]],
                                        note=f'전체 {len(feats)}개 중 {min(60, len(feats))}개 표시' if len(feats) > 60 else None))
            shown = set(req.shown_model_output_ids)
            b41 = blk('4.1', '검증된 외부 모델 결과', paragraphs=[f'승인된 외부 모델 결과 {len(outs)}건이 있습니다. 화면에 표시되어 있던 결과: {len([o for o in outs if o["id"] in shown])}건.'],
                      tables=tables, sources=[f"{o['provenance'].get('organization', '')} · {o['provenance'].get('source_url', '')} · {o['provenance'].get('license', '')} · SHA-256 {o['sha256'][:16]}…" for o in outs])
            facts.append(f'승인된 외부 모델 결과 {len(outs)}건을 원문 그대로 수록했습니다.')
        lim: list[str] = []
        for o in outs:
            p = o['provenance']
            lim += [f"[{o['title']}] 가정: {a}" for a in p.get('assumptions', [])]
            lim += [f"[{o['title']}] 한계: {a}" for a in p.get('limitations', [])]
            if p.get('uncertainty'):
                lim.append(f"[{o['title']}] 불확실성: {p['uncertainty'] if isinstance(p['uncertainty'], str) else json.dumps(p['uncertainty'], ensure_ascii=False)}")
        ch4 = ChapterDoc(no='제4장', key='impact', title='피해평가 자료', blocks=[
            b41,
            concept_block('4.2', '폭풍압 관련 참고정보', ['blast', 'building_protection'], outs),
            concept_block('4.3', '열복사 관련 참고정보', ['thermal'], outs),
            concept_block('4.4', '방사선 관련 참고정보', ['initial_radiation', 'fallout'], outs),
            blk('4.5', '분석 한계와 불확실성', bullets=lim or ['등록된 모델 결과가 없어 모델별 가정·한계를 제시할 수 없습니다.'],
                paragraphs=[ref['disclaimer']['ko']]),
        ])
    else:
        ch4 = ChapterDoc(no='제4장', key='impact', title='피해평가 자료', blocks=[excluded(n, t) for n, t in (('4.1', '검증된 외부 모델 결과'), ('4.2', '폭풍압 관련 참고정보'),
                                                                                                  ('4.3', '열복사 관련 참고정보'), ('4.4', '방사선 관련 참고정보'), ('4.5', '분석 한계와 불확실성'))])

    # ------------------------------------------------ chapter 5 (weather)
    if 'weather' in on and virtual:
        ch5 = ChapterDoc(no='제5장', key='weather', title='기상정보 분석', blocks=[blk(n, t, status='not_performed', status_note='분석 미수행 — 가상도시는 실제 기상 자료와 연결하지 않습니다.')
                                                                            for n, t in (('5.1', '기온 및 기압'), ('5.2', '풍향 및 풍속'), ('5.3', '기상청 관측자료'), ('5.4', 'ECMWF 예보자료'), ('5.5', '데이터 갱신 시각'))])
    elif 'weather' in on:
        from ..routers import weather as W
        cur = await W.current(None, c, Response(), lat=lat, lon=lon, live=False)  # type: ignore[arg-type]
        fc = await W.forecast(None, c, Response(), lat=lat, lon=lon, hours=48, live=False)  # type: ignore[arg-type]
        obs, mdl = cur.get('observation'), cur.get('model')
        used_sources.update({'kma_aws', 'kma_ultra_ncst', 'kma_vilage_fcst', 'ecmwf_ifs'})
        ov, mv = (obs or {}).get('values', {}), (mdl or {}).get('values', {})

        def wx_rows(items: list[tuple[str, str, str, str]]) -> list[list[str]]:
            return [[lab, num(ov.get(k1), u), num(mv.get(k2), u)] for lab, k1, k2, u in items]
        cols = ['요소', f"관측값 (기상청 AWS{(' · ' + obs['station']['name_ko']) if obs else ''})", f"예보값 (ECMWF{(' · ' + kst(mdl['valid_at'])) if mdl else ''})"]
        missing = [f"{u['item']}: {u['reason']}" for u in cur.get('unavailable', [])]
        b51 = blk('5.1', '기온 및 기압', status='ok' if obs or mdl else 'no_data', status_note=None if obs or mdl else '데이터 미연동 — 관측·예보 자료 없음',
                  tables=[Table(caption='기온·기압 (관측과 예보를 구분)', columns=cols, widths=[1.3, 2, 2],
                                rows=wx_rows([('기온', 'temperature_c', 'temperature_c', ' °C'), ('해면기압', 'pressure_sea_hpa', 'pressure_sea_hpa', ' hPa'),
                                              ('현지기압', 'pressure_station_hpa', '_', ' hPa'), ('습도', 'humidity_pct', '_', ' %')]))] if obs or mdl else [])
        b52 = blk('5.2', '풍향 및 풍속', status='ok' if obs or mdl else 'no_data', status_note=None if obs or mdl else '데이터 미연동 — 관측·예보 자료 없음',
                  tables=[Table(caption='바람 (풍향은 불어오는 방향)', columns=cols, widths=[1.3, 2, 2],
                                rows=wx_rows([('풍향', 'wind_dir_deg', 'wind_dir_deg', '°'), ('풍속', 'wind_speed_ms', 'wind_speed_ms', ' m/s'),
                                              ('최대풍속(10분)', 'wind_max_10min_ms', '_', ' m/s'), ('돌풍', '_', 'gust_ms', ' m/s')]))] if obs or mdl else [],
                  paragraphs=['풍향·풍속은 낙진 이동 방향의 참고 자료일 뿐이며, 이 보고서는 낙진 범위를 계산하지 않습니다.'])
        b53 = blk('5.3', '기상청 관측자료', status='ok' if obs else 'no_data', status_note=None if obs else '데이터 미연동 — 30 km 안에 최근 3시간 AWS 관측 없음',
                  paragraphs=[f"관측소 {obs['station']['name_ko']} ({obs['station']['stn_id']}) · 분석 지점에서 {obs['station']['distance_km']} km · 관측 {kst(obs['observed_at'])}" ] if obs else missing[:2],
                  sources=[f"{obs['source']} · {obs['license']}"] if obs else [])
        series = (fc.get('ecmwf') or {}).get('items') or []
        b54 = blk('5.4', 'ECMWF 예보자료', status='ok' if series else 'no_data', status_note=None if series else '데이터 미연동 — 수집된 ECMWF 예보장이 없습니다.',
                  tables=[Table(caption=f"ECMWF IFS 예보 (실행 {kst(fc['ecmwf']['run_at'])}) — 예보값", columns=['유효 시각', '기온', '해면기압', '풍향', '풍속', '돌풍', '누적강수'],
                                rows=[[kst(x['valid_at']), num(x['temperature_c'], ' °C'), num(x['pressure_sea_hpa'], ' hPa'), num(x['wind_dir_deg'], '°', 0), num(x['wind_speed_ms'], ' m/s'),
                                       num(x['gust_ms'], ' m/s'), num(x['precip_accum_mm'], ' mm')] for x in series[:24]])] if series else [],
                  sources=[f"{fc['ecmwf']['source']} · {fc['ecmwf']['license']}"] if series else [])
        times = [['기상청 AWS 관측', kst(obs['observed_at']) if obs else '—', kst(obs['collected_at']) if obs else '—'],
                 ['기상청 초단기실황(분석)', kst((cur.get('analysis') or {}).get('base_at')), kst((cur.get('analysis') or {}).get('collected_at'))],
                 ['기상청 단기예보', kst((fc.get('kma_short') or {}).get('base_at')), kst((fc.get('kma_short') or {}).get('collected_at'))],
                 ['ECMWF 예보', kst((fc.get('ecmwf') or {}).get('run_at')), '—']]
        b55 = blk('5.5', '데이터 갱신 시각', tables=[Table(caption='자료별 기준·수집 시각', columns=['자료', '기준(관측·발표) 시각', '수집 시각'], rows=times)], bullets=missing)
        ch5 = ChapterDoc(no='제5장', key='weather', title='기상정보 분석', blocks=[b51, b52, b53, b54, b55])
        facts.append('기상: ' + ('기상청 관측 있음' if obs else '기상청 관측 미연동') + ' · ' + ('ECMWF 예보 있음' if series else 'ECMWF 예보 미연동'))
    else:
        ch5 = ChapterDoc(no='제5장', key='weather', title='기상정보 분석', blocks=[excluded(n, t) for n, t in (('5.1', '기온 및 기압'), ('5.2', '풍향 및 풍속'), ('5.3', '기상청 관측자료'), ('5.4', 'ECMWF 예보자료'), ('5.5', '데이터 갱신 시각'))])

    # ------------------------------------------------ chapter 6 (radiation)
    if 'radiation' in on and virtual:
        ch6 = ChapterDoc(no='제6장', key='radiation', title='방사성 낙진 및 환경방사선', blocks=[blk(n, t, status='not_performed', status_note='분석 미수행 — 가상도시는 실측 관측망과 연결하지 않습니다.')
                                                                                     for n, t in (('6.1', '환경방사선 관측자료'), ('6.2', '대기확산 모델 결과'), ('6.3', '시간대별 시각화'), ('6.4', '모델 검증 및 불확실성'))])
    elif 'radiation' in on:
        stations, n_sample = await rad_near(c, lat, lon)
        used_sources.update({'rad_csv', 'rad_cap', 'korad_openapi', 'radiation_kr'})
        with_val = [x for x in stations if x['observed_at']]
        b61 = blk('6.1', '환경방사선 관측자료', status='ok' if with_val else 'no_data', status_note=None if with_val else '데이터 미연동 — 60 km 안에 실측 관측값이 없습니다.',
                  tables=[Table(caption='가까운 관측소의 최근 관측값 (관측값 · 공간선량률 계열)', columns=['관측소', '거리', '관측 시각', '물리량', '값', '품질'], widths=[2.4, 0.9, 1.8, 1.4, 1.4, 0.8],
                                rows=[[f"{x['name']} ({x['network']})", num(x['km'], ' km'), kst(x['observed_at']), QTY_KO.get(x['quantity'], x['quantity'] or '—'),
                                       f"{num(x['value'], '', 3)} {x['unit']}", x['qc_status']] for x in with_val])] if with_val else [],
                  paragraphs=[f'샘플(시험용) 관측소 {n_sample}곳은 실제 값이 아니므로 보고서에 넣지 않았습니다.'] if n_sample else [],
                  sources=sorted({f"{x['source']} · {x['license']}" for x in with_val}))
        runs = await dispersion_runs(c, lat, lon, req.options.dispersion_run_id)
        if runs:
            b62 = blk('6.2', '대기확산 모델 결과', paragraphs=['다음은 관리자 검토를 통과한 외부 대기확산 모델 결과입니다. 예측(모델)이며 관측값이 아닙니다.'],
                      tables=[Table(caption='승인된 대기확산 모델 결과', columns=['결과', '모델 · 버전', '기관', '물리량 · 단위', '핵종', '유효 기간'], widths=[2.4, 1.8, 1.6, 1.6, 1, 2.4],
                                    rows=[[r['title'], f"{r['model_name']} {r['model_version']}", r['organization'], f"{QTY_KO.get(r['quantity'], r['quantity'])} · {r['unit']}",
                                           ', '.join(r['species'] or []) or '—', f"{kst(r['valid_from'])} ~ {kst(r['valid_to'])}"] for r in runs])],
                      sources=[f"{r['organization']} · {r['source_url']} · {r['license']}" for r in runs])
            series_tables = []
            for r in runs:
                if r['quantity'] == 'trajectory':
                    continue
                ser = await dispersion_series(c, r, lat, lon)
                if ser:
                    series_tables.append(Table(caption=f"「{r['title']}」 분석 지점 값 (모델 출력 그대로)", columns=['시작', '종료', '고도 · 핵종', '값'], rows=ser))
            b63 = blk('6.3', '시간대별 시각화', status='ok' if series_tables else 'no_data', status_note=None if series_tables else '분석 지점에 해당하는 격자 값이 없습니다.',
                      tables=series_tables, paragraphs=['통합 상황실의 방사선·확산 모듈에서 같은 결과를 시간대별 지도로 볼 수 있습니다.'])
            b64 = blk('6.4', '모델 검증 및 불확실성', bullets=[*(f"[{r['title']}] 검증: {r['validation'] or '기재 없음'}" for r in runs),
                                                          *(f"[{r['title']}] 불확실성: {json.dumps(r['uncertainty'], ensure_ascii=False)}" for r in runs),
                                                          *(f"[{r['title']}] 한계: {x}" for r in runs for x in (r['limitations'] or []))],
                      paragraphs=['관측소 값(Sv/h 계열 공간선량률)과 모델의 물리량(예: Bq/m³ 농도)이 다르면 직접 비교하지 않습니다.'])
            facts.append(f'승인된 대기확산 모델 결과 {len(runs)}건을 수록했습니다.')
        else:
            note = '데이터 미연동 — 이 위치를 포함하는 승인된 대기확산 모델 결과가 없습니다.'
            b62 = blk('6.2', '대기확산 모델 결과', status='no_data', status_note=note)
            b63 = blk('6.3', '시간대별 시각화', status='no_data', status_note=note)
            b64 = blk('6.4', '모델 검증 및 불확실성', status='no_data', status_note=note)
        ch6 = ChapterDoc(no='제6장', key='radiation', title='방사성 낙진 및 환경방사선', blocks=[b61, b62, b63, b64])
        facts.append(f'환경방사선 실측 관측소 {len(with_val)}곳 (60 km 이내).')
    else:
        ch6 = ChapterDoc(no='제6장', key='radiation', title='방사성 낙진 및 환경방사선', blocks=[excluded(n, t) for n, t in (('6.1', '환경방사선 관측자료'), ('6.2', '대기확산 모델 결과'), ('6.3', '시간대별 시각화'), ('6.4', '모델 검증 및 불확실성'))])

    # ------------------------------------------------ chapter 7 (shelters)
    sh_items: list[dict[str, Any]] = []
    if 'shelters' in on and virtual:
        ch7 = ChapterDoc(no='제7장', key='shelters', title='대피시설 분석', blocks=[blk(n, t, status='not_performed', status_note='분석 미수행 — 가상도시에는 실제 대피시설을 연결하지 않습니다.')
                                                                             for n, t in (('7.1', '주변 민방위 대피시설'), ('7.2', '시설 위치 및 주소'), ('7.3', '공시 수용인원'), ('7.4', '방호성능 확인 여부'), ('7.5', '시설 접근성'))])
    elif 'shelters' in on:
        from ..shelters import service as SS
        res = await SS.search(c, SS.Filters(lat=lat, lon=lon, radius_km=req.options.shelter_radius_km), limit=300, sort='distance')
        sh_items = res['items']
        used_sources.update({x['source_key'] for x in sh_items})
        if not sh_items:
            note = f"데이터 미연동 — 반경 {req.options.shelter_radius_km:g} km 안에 등록된 대피시설이 없습니다 (공공데이터 동기화 여부를 확인하세요)."
            ch7 = ChapterDoc(no='제7장', key='shelters', title='대피시설 분석', blocks=[blk(n, t, status='no_data', status_note=note) for n, t in
                                                                                 (('7.1', '주변 민방위 대피시설'), ('7.2', '시설 위치 및 주소'), ('7.3', '공시 수용인원'), ('7.4', '방호성능 확인 여부'), ('7.5', '시설 접근성'))])
        else:
            grades: dict[str, int] = {}
            for x in sh_items:
                grades[x['grade']['code']] = grades.get(x['grade']['code'], 0) + 1
            cap_known = [x['capacity'] for x in sh_items if x['capacity'] is not None]
            ch7 = ChapterDoc(no='제7장', key='shelters', title='대피시설 분석', blocks=[
                blk('7.1', '주변 민방위 대피시설', paragraphs=[f"분석 지점 반경 {req.options.shelter_radius_km:g} km 안에 대피시설 {len(sh_items)}곳이 있습니다 (공공데이터 및 승인된 관리자 등록 시설)."],
                    tables=[Table(caption='내부 관리등급별 시설 수', columns=['등급', '의미', '시설 수'], widths=[0.6, 3, 0.8],
                                  rows=[[g, {'A': '방호성능 검증 자료 확보', 'B': '일부 방호성능 자료 확보', 'C': '일반 민방위 대피시설', 'U': '방호성능 미확인'}[g], str(grades.get(g, 0))] for g in 'ABCU'])]),
                blk('7.2', '시설 위치 및 주소', tables=[Table(caption='거리순 시설 목록', columns=['시설명', '도로명주소', '거리', '지상·지하', '출처'], widths=[2.4, 3, 0.8, 0.9, 1.6],
                                                         rows=[[x['name'], x['address_road'] or x['address_jibun'] or '미확인', num(x.get('distance_m'), ' m', 0),
                                                                '미확인' if x['is_underground'] is None else '지하' if x['is_underground'] else '지상', x['source_name']] for x in sh_items])]),
                blk('7.3', '공시 수용인원', paragraphs=[f"공시 수용인원이 확인된 시설 {len(cap_known)}곳의 합계는 {num(sum(cap_known), '명', 0)}입니다. 공시값이며 실제 이용 가능 인원과 다를 수 있습니다." if cap_known else '공시 수용인원 자료가 없습니다.'],
                    tables=[Table(caption='수용인원 (값마다 의미가 다름)', columns=['시설명', '공시', '현장 검증', '현재 이용 가능', '실시간 입실'], widths=[2.6, 1, 1, 1.2, 1.4],
                                  rows=[[x['name'], x['capacity_info']['published']['display'], x['capacity_info']['field_verified']['display'],
                                         x['capacity_info']['available_now']['display'], x['capacity_info']['realtime_occupancy']['display']] for x in sh_items])]),
                blk('7.4', '방호성능 확인 여부', paragraphs=['내부 관리등급은 플랫폼의 자료 관리 구분이며 국가 공식 인증등급이 아닙니다. 일반 민방위 대피시설(C)을 핵폭발 방호시설로 분류하지 않습니다.'],
                    tables=[Table(caption='시설별 방호성능 확인 여부', columns=['시설명', '등급', '방호성능 검증 여부', '근거'], widths=[2.4, 0.6, 2.4, 2.6],
                                  rows=[[x['name'], x['grade']['code'], x['grade']['protection_status'], x['grade']['basis'] or '—'] for x in sh_items])]),
                blk('7.5', '시설 접근성', tables=[Table(caption='접근성·운영 상태 (미확인은 "없음"이 아님)', columns=['시설명', '장애인 접근성', '운영 상태', '상태 갱신'], widths=[2.6, 1.2, 1.2, 1.8],
                                                       rows=[[x['name'], x['facilities']['accessible']['display'], x['operating']['label'], kst(x['operating']['updated_at'])] for x in sh_items])]),
            ])
            facts.append(f"반경 {req.options.shelter_radius_km:g} km 안 대피시설 {len(sh_items)}곳 (방호성능 자료 승인 A·B {grades.get('A', 0) + grades.get('B', 0)}곳).")
    else:
        ch7 = ChapterDoc(no='제7장', key='shelters', title='대피시설 분석', blocks=[excluded(n, t) for n, t in (('7.1', '주변 민방위 대피시설'), ('7.2', '시설 위치 및 주소'), ('7.3', '공시 수용인원'), ('7.4', '방호성능 확인 여부'), ('7.5', '시설 접근성'))])

    # ------------------------------------------------ chapter 8 (evacuation)
    if 'evacuation' in on:
        from ..evacuation import policy, service as ES
        dec = await policy.decide(c, lat, lon, 'nuclear', req.options.evac_instruction)
        alerts = dec.get('official_alerts') or []
        closures = (await c.execute(text("""SELECT count(*) FROM evac_closures WHERE (valid_to IS NULL OR valid_to > now())
            AND ST_DWithin(geom::geography, ST_SetSRID(ST_MakePoint(:lon, :lat), 4326)::geography, 5000)"""), {'lat': lat, 'lon': lon})).scalar_one()
        instr = {'unknown': '확인 안 됨', 'shelter_in_place': '실내 대피 지시', 'evacuate': '대피(이동) 지시'}[req.options.evac_instruction]
        b81 = blk('8.1', '실내 대피 우선 판단', paragraphs=[f"재난 종류: 핵폭발 · 공식 지시: {instr} → 판단: {'실내 대피 (이동 경로 안내 안 함)' if not dec['routes_allowed'] else '공식 대피 지시에 따른 이동 경로 검토'}"],
                  bullets=dec.get('reasons') or dec.get('warnings') or [])
        b82 = blk('8.2', '공식 통제정보', tables=[Table(caption='분석 지점의 공식 경보·통제', columns=['구분', '내용'], widths=[1, 3], rows=[
            ['공식 방사선 경보', f'{len(alerts)}건' + (': ' + ' / '.join(f"{a['issuer']} {a['title']}" for a in alerts) if alerts else '')],
            ['도로 통제 (반경 5 km)', f'{closures}건 (운영자가 등록한 공식 통제정보)'],
        ])], paragraphs=['공식 통제정보가 없는 구간을 안전이 확인된 구간으로 간주하지 않습니다.'])
        if not dec['routes_allowed']:
            note = '분석 미수행 — 핵재난에서 공식 대피 지시가 확인되지 않아 이동 경로를 계산하지 않았습니다 (실내 대피 우선).'
            b83 = blk('8.3', '이동 가능한 대피 경로', status='not_performed', status_note=note)
            b84 = blk('8.4', '예상 이동 거리 및 시간', status='not_performed', status_note=note)
            plan_unc: list[str] = []
        else:
            try:
                plan = await ES.plan(c, lat=lat, lon=lon, profile=req.options.evac_profile, incident='nuclear', instruction='evacuate')
            except Exception as e:  # noqa: BLE001
                plan = {'routes': [], 'error': {'message': f'경로 계산 오류: {type(e).__name__}'}}
            routes = plan.get('routes') or []
            if routes:
                kinds = {'primary': '우선 경로', 'alternative': '대체 경로', 'other_shelter': '다른 대피시설'}
                names = {x['id']: x['name'] for x in plan.get('shelters', [])}
                b83 = blk('8.3', '이동 가능한 대피 경로', paragraphs=['도로망(OpenStreetMap) 기반으로 계산한 경로입니다. 공식 지시된 방향·경로가 있으면 그것이 우선합니다.'],
                          tables=[Table(caption='경로 요약', columns=['구분', '목적지', '주요 경유 도로', '주의 구간'], widths=[1, 2, 3, 1.5],
                                        rows=[[kinds.get(r['kind'], r['kind']), names.get(r['shelter_id'], f"#{r['shelter_id']}"), ' → '.join(r['main_roads'][:5]) or '—',
                                               f"{len(r['hazards_crossed'])}곳"] for r in routes])])
                b84 = blk('8.4', '예상 이동 거리 및 시간', tables=[Table(caption=f"이동 방법: {req.options.evac_profile} (속도는 가정값, 혼잡 미반영)", columns=['구분', '거리', '시간'],
                                                                    rows=[[kinds.get(r['kind'], r['kind']), num(r['distance_m'], ' m', 0), f"{r['time_s'] / 60:.0f}분"] for r in routes])])
            else:
                why = (plan.get('error') or {}).get('message') or '도로망 자료가 없거나 도달 가능한 시설이 없습니다.'
                b83 = blk('8.3', '이동 가능한 대피 경로', status='no_data', status_note=f'데이터 미연동 — {why}')
                b84 = blk('8.4', '예상 이동 거리 및 시간', status='no_data', status_note=f'데이터 미연동 — {why}')
            plan_unc = [f"{u['item']}: {u['text']}" for u in plan.get('uncertainty', [])]
        b85 = blk('8.5', '대피 경로 정보의 한계', bullets=[
            '경로는 도로망 자료와 운영자가 등록한 통제·위험 정보만 반영합니다. 실시간 교통 혼잡은 반영하지 않습니다.',
            '보행·차량 속도는 측정값이 아닌 가정값입니다.',
            '핵·방사선 상황에서 외부 이동은 노출을 늘릴 수 있습니다. 공식 지시가 없으면 실내 대피가 우선입니다.', *plan_unc])
        ch8 = ChapterDoc(no='제8장', key='evacuation', title='AI 대피 지원', blocks=[b81, b82, b83, b84, b85])
        facts.append('대피 판단: ' + ('실내 대피 우선 (이동 경로 미안내)' if not dec['routes_allowed'] else '공식 대피 지시에 따른 경로 검토'))
    else:
        ch8 = ChapterDoc(no='제8장', key='evacuation', title='AI 대피 지원', blocks=[excluded(n, t) for n, t in (('8.1', '실내 대피 우선 판단'), ('8.2', '공식 통제정보'), ('8.3', '이동 가능한 대피 경로'),
                                                                                                    ('8.4', '예상 이동 거리 및 시간'), ('8.5', '대피 경로 정보의 한계'))])

    # ------------------------------------------------ status of the sources used
    from ..pipeline.runner import api_key_for
    from ..routers.status import STATE_KO, classify
    src = await sources_rows(c, sorted(used_sources))
    st_rows, not_connected = [], []
    for r in src:
        has_key = bool(api_key_for(r)) or (r.key.startswith('kma_') and bool(st.data_go_kr_key))
        state = classify(r, now, has_key)
        st_rows.append([r.name, STATE_KO[state], kst(r.last_success_at), r.license])
        if state not in ('connected', 'stale', 'manual'):
            not_connected.append(r.name)
    ch1.blocks.append(blk('1.4', '사용 데이터와 모델', paragraphs=['각 자료는 수집 시점의 값이며, 연결되지 않은 자료는 해당 장에 "데이터 미연동"으로 표시했습니다.'],
                          tables=[Table(caption='자료원별 연결 상태 (보고서 생성 시점)', columns=['자료원', '상태', '마지막 성공', '이용조건'], widths=[3, 1.2, 1.8, 2.6],
                                        rows=st_rows or [['(이 보고서에 사용한 자동 수집 자료원 없음)', '—', '—', '—']])]))

    # ------------------------------------------------ chapter 9
    actions = [a for a in ref['actions'] if a['phase'] in ('warning', 'flash', 'after_blast', 'fallout', 'shelter')]
    recs = [f"{a['title_ko']}: {x}" for a in actions for x in a['items_ko']]
    improve: list[str] = []
    if sh_items:
        unk_power = sum(1 for x in sh_items if x['facilities']['emergency_power']['value'] is None)
        unk_acc = sum(1 for x in sh_items if x['facilities']['accessible']['value'] is None)
        cu = sum(1 for x in sh_items if x['grade']['code'] in ('C', 'U'))
        improve += [f'반경 안 시설 {len(sh_items)}곳 중 {cu}곳은 방호성능 검증 자료가 없습니다 (등급 C·U). 방호성능 평가 자료 확보를 검토할 필요가 있습니다.',
                    f'비상전원 정보가 미확인인 시설 {unk_power}곳, 장애인 접근성이 미확인인 시설 {unk_acc}곳에 대한 현장 확인이 필요합니다.']
    else:
        improve.append('대피시설 자료가 없어 시설 개선 검토사항을 도출하지 못했습니다.')
    future = [f'미연결 자료원 연동: {", ".join(not_connected)}' if not_connected else '현재 사용한 자료원은 모두 연결되어 있습니다.',
              '검증된 외부 피해평가 모델 결과(기관 산출물)의 확보와 검토·등록', '대피시설 수용인원의 현장 검증과 실시간 입실 정보 연계',
              '공식 통제정보(도로 통제) 연계 체계 마련']
    ch9 = ChapterDoc(no='제9장', key='conclusion', title='종합 결론', blocks=[
        blk('9.1', '분석 결과 요약', bullets=facts or ['연동된 분석 자료가 없습니다.']),
        blk('9.2', '시민 보호 권고사항', bullets=recs, sources=sorted({ref_line(ref, r) for a in actions for r in a['refs']})),
        blk('9.3', '방호시설 개선 검토사항', bullets=improve, paragraphs=['다음 항목은 보고서에 수록한 자료의 개수를 센 것이며, 시설의 실제 방호 성능을 평가한 것이 아닙니다.']),
        blk('9.4', '향후 연구과제', bullets=future),
    ])

    # ------------------------------------------------ appendices
    ref_sources = [f"{v['org']} ({v['year']}) 「{v['title']}」 — {v['url']}" for v in ref['sources'].values()]
    app_a = ChapterDoc(no='부록 A', key='appx_sources', title='데이터 출처', blocks=[
        blk('A', '데이터 출처', tables=[Table(caption='자동 수집 자료원', columns=['자료원', '제공기관', '이용조건', '약관·안내'], widths=[2.4, 2, 2, 2.4],
                                         rows=[[r.name, r.provider, r.license, r.terms_url or '—'] for r in src] or [['—', '—', '—', '—']])],
            sources=[*(f'지도: {a}' for a in (mp.meta.attribution if mp.meta else [])), '대피시설: 행정안전부·지자체 공공데이터 및 승인된 관리자 입력 (출처는 7장 표에 표시)'])])
    app_b = ChapterDoc(no='부록 B', key='appx_models', title='모델 버전 및 검증정보', blocks=[
        blk('B', '모델 버전 및 검증정보', tables=[Table(caption='소프트웨어·모델', columns=['구분', '내용'], widths=[1, 3], rows=[
            ['보고서 생성기', f'{st.report_org} 보고서 생성기 {VERSION} (ReportLab · python-docx)'],
            ['교육 시나리오 참고자료', f"scenario_reference.json 버전 {ref.get('version', '—')}"],
            ['시각화', '고정 연출 상수 기반 교육용 시각화 — 피해 계산 모델 아님'],
            ['피해평가 모델', '외부 기관 산출물(승인된 경우에만 4장에 수록) — 이 시스템은 피해를 계산하지 않음'],
            ['대피 경로', 'pgRouting / 내장 A* (도로망 기반, 가정 속도)'],
        ])])])
    inputs = {'simulation_id': mask(req.simulation_id), 'scenario': {'id': sc.id, 'slug': sc.slug, 'title': mask(sc.title), 'settings': s},
              'simulation_time_s': req.simulation_time_s, 'options': req.options.model_dump(), 'map': {'status': mp.status, 'note': mp.note}}
    app_c = ChapterDoc(no='부록 C', key='appx_inputs', title='분석 입력값', blocks=[
        blk('C', '분석 입력값', paragraphs=['보고서를 만들 때 사용한 입력값입니다 (개인정보는 가림 처리).'],
            tables=[Table(caption='입력값', columns=['항목', '값'], widths=[1, 3], rows=[[k, json.dumps(v, ensure_ascii=False, default=str)[:900]] for k, v in inputs.items()])])])
    app_d = ChapterDoc(no='부록 D', key='appx_refs', title='관련 참고자료', blocks=[blk('D', '관련 참고자료', bullets=ref_sources)])
    app_e = ChapterDoc(no='부록 E', key='appx_disclaimer', title='면책 및 사용 제한', blocks=[blk('E', '면책 및 사용 제한', paragraphs=[
        DISCLAIMER, '이 보고서의 등급(A·B·C·U)은 내부 데이터 관리 구분이며 국가 공식 인증이 아닙니다. 방호 성능을 보장하지 않습니다.',
        '샘플·검토 대기·반려된 자료는 수록하지 않았습니다. 수록 자료의 재배포는 각 자료원의 이용조건을 따르십시오.'])])

    summary = [f'분석 대상: {target}', f'시나리오: {mask(sc.title)} ({burst} · {vc}, 교육용 시각화)',
               *facts, '피해 범위·피해 수치: 승인된 외부 모델 결과가 있는 경우에만 원문 그대로 수록했고, 이 시스템이 계산한 값은 없습니다.']
    by = user.get('email') or user.get('display_name') or '알 수 없음'
    return ReportDoc(report_no='미리보기' if preview else report_no(now), version=VERSION, title=mask(req.options.title), org=st.report_org, generated_at=now,
                     generated_by=mask(str(by)), target=target, scenario_title=mask(sc.title), simulation_id=mask(req.simulation_id), summary=summary,
                     chapters=[ch1, ch2, ch3, ch4, ch5, ch6, ch7, ch8, ch9], appendices=[app_a, app_b, app_c, app_d, app_e], map=mp,
                     a3_map_appendix=req.options.a3_map_appendix and mp.status == 'ok', disclaimer=DISCLAIMER)


def outline(doc: ReportDoc) -> list[dict[str, Any]]:
    return [{'no': ch.no, 'title': ch.title, 'blocks': [{'no': b.no, 'title': b.title, 'status': b.status, 'note': b.status_note} for b in ch.blocks]}
            for ch in doc.chapters + doc.appendices]

