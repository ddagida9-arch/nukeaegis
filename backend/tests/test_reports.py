"""Report export: PDF (ReportLab, embedded Korean font, TOC, A3 map appendix), DOCX (python-docx, editable structure),
preview, map capture handling (incl. failure), "데이터 미연동" / "분석 미수행" instead of invented values, only approved
and non-sample data, auth, size limit, quota, masking, audit log, temp-file cleanup and a large report."""
import base64
import io
import json
import re
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from PIL import Image
from sqlalchemy import text

from app import db
from app.reports import collect
from app.reports.models import ReportRequest

from .conftest import fx
from . import hysplit_synth

H = lambda t: {'Authorization': f'Bearer {t}'}  # noqa: E731
NOW = datetime.now(timezone.utc)
SEOUL = {'lat': 37.5665, 'lon': 126.978, 'name': '서울특별시청 일대', 'virtual_city': False}
PROV = {'model_name': 'TEST-IMPACT', 'model_version': '0.1-test', 'organization': '시험용 기관 (실제 모델 아님)', 'source_url': 'https://example.org/model',
        'run_at': '2026-10-01T00:00:00Z', 'assumptions': ['시험 가정'], 'limitations': ['시험용 한계'], 'uncertainty': '±50 %', 'license': 'test'}


def png(w=640, h=360) -> str:
    im = Image.new('RGB', (w, h), (20, 40, 80))
    for x in range(0, w, 40):
        for y in range(h):
            im.putpixel((x, y), (0, 212, 255))
    b = io.BytesIO()
    im.save(b, 'PNG')
    return 'data:image/png;base64,' + base64.b64encode(b.getvalue()).decode()


def body(**k):
    b = {
        'simulation_id': 'sim-test-0001',
        'scenario': {'id': k.pop('scenario_id', None), 'slug': 'test', 'title': '시험 시나리오', 'summary': '보고서 시험',
                     'settings': {'location': k.pop('location', SEOUL), 'burst': 'air', 'visual_class': 'M', 'local_time': '11:00', 'lighting': 'day', 'camera': 'orbit',
                                  'wind_to_deg': 90, 'focus': ['thermal', 'blast']}},
        'simulation_time_s': 30, 'ground_height_m': 38.0, 'shown_model_output_ids': [],
        'map_image': png(), 'map_meta': {'captured_at': NOW.isoformat(), 'width': 640, 'height': 360, 'camera': {'lat': 37.5, 'lon': 126.9, 'height_m': 4200},
                                         'basemap': 'hybrid', 'terrain': 'Cesium World Terrain', 'buildings': 'Cesium OSM Buildings',
                                         'attribution': ['© OpenStreetMap contributors', 'Cesium ion'], 'legend': [{'label': '분석 대상', 'kind': '기준 자료', 'color': '#22d3ee'}],
                                         'target_marked': True},
        'options': {'title': '핵재난 대응 시나리오 분석 보고서'},
    }
    for key, v in k.items():
        if key == 'options':
            b['options'].update(v)
        else:
            b[key] = v
    return b


# ------------------------------------------------------------------ unit
def test_mask_format_and_map_decoding():
    assert collect.mask('담당 hong.gildong@agency.go.kr 010-1234-5678') == '담당 h***@a***.kr 010-****-5678'
    assert collect.num(None) == '—' and collect.num(12345.6, ' m', 0) == '12,346 m'
    assert collect.kst('2026-10-29T00:00:00Z') == '2026-10-29 09:00 KST'
    r = ReportRequest(**body())
    assert collect.decode_map(r).status == 'ok'
    assert collect.decode_map(ReportRequest(**body(map_image=None, map_error='SecurityError: tainted canvas'))).note == 'SecurityError: tainted canvas'
    assert collect.decode_map(ReportRequest(**body(map_image='data:image/png;base64,@@@'))).status == 'failed'
    jpg = io.BytesIO()
    Image.new('RGB', (10, 10)).save(jpg, 'JPEG')
    assert collect.decode_map(ReportRequest(**body(map_image='data:image/png;base64,' + base64.b64encode(jpg.getvalue()).decode()))).status == 'failed'
    assert collect.decode_map(ReportRequest(**body(options={'include_map': False}))).status == 'excluded'


# ------------------------------------------------------------------ fixtures
@pytest.fixture(scope='module')
async def tokens(client, admin_token):
    for email, role in (('rpt-op@test.local', 'operator'), ('rpt-viewer@test.local', 'viewer')):
        await client.post('/api/admin/users', headers=H(admin_token), json={'email': email, 'password': 'Report-Pass-2026!', 'role': role})
    tok = {}
    for email, k in (('rpt-op@test.local', 'op'), ('rpt-viewer@test.local', 'viewer')):
        tok[k] = (await client.post('/api/auth/login', json={'email': email, 'password': 'Report-Pass-2026!'})).json()['token']
    return tok


@pytest.fixture(scope='module', autouse=True)
async def data(client, admin_token, tmp_path_factory):
    from app.config import get_settings
    st = get_settings()
    st.report_tmp_dir = str(tmp_path_factory.mktemp('reports'))
    st.dispersion_data_dir = str(tmp_path_factory.mktemp('disp-rpt'))
    await client.post('/api/admin/shelters/import', files={'file': ('shelters.csv', fx('shelters.csv'), 'text/csv')}, headers=H(admin_token))
    async with db.engine().begin() as c:
        sid = (await c.execute(text("SELECT id FROM data_sources WHERE key = 'kma_aws'"))).scalar_one()
        await c.execute(text("""INSERT INTO weather_stations (network, stn_id, name_ko, geom, height_m, source_id, license)
            VALUES ('AWS', 'T108', '시험 서울', ST_SetSRID(ST_MakePoint(126.9658, 37.5714), 4326)::geography, 85, :s, 'test') ON CONFLICT DO NOTHING"""), {'s': sid})
        await c.execute(text("""INSERT INTO station_observations (source_id, network, stn_id, observed_at, ta_c, hm_pct, wd_deg, ws_ms, pa_hpa, ps_hpa, raw, license)
            VALUES (:s, 'AWS', 'T108', now() - interval '20 minutes', 14.2, 61, 270, 3.4, 1004.1, 1013.6, '{}', 'test')"""), {'s': sid})
        await c.execute(text("""INSERT INTO rad_stations (network, station_id, name, geom, source, license, is_sample) VALUES
            ('RPTTEST', 'R-SEOUL', '시험 서울 관측소', ST_SetSRID(ST_MakePoint(126.99, 37.57), 4326)::geography, 'test feed', 'test', false),
            ('SAMPLE', 'S-SEOUL', '[샘플] 서울', ST_SetSRID(ST_MakePoint(126.98, 37.56), 4326)::geography, 'sample', 'sample', true)"""))
        await c.execute(text("""INSERT INTO rad_measurements (station_pk, observed_at, period_s, quantity, value, unit, value_nsv_h, qc_status, source, license)
            SELECT id, now() - interval '15 minutes', 900, 'ambient_dose_equivalent_rate', 118, 'nSv/h', 118, 'pass', 'test feed', 'test' FROM rad_stations WHERE station_id = 'R-SEOUL'"""))
        scn = (await c.execute(text("SELECT id FROM edu_scenarios ORDER BY id LIMIT 1"))).scalar_one()
        fc = {'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {'zone': f'구역 {i}', 'level': i}, 'geometry': {'type': 'Polygon',
              'coordinates': [[[126.97, 37.56], [126.99, 37.56], [126.99, 37.575], [126.97, 37.575], [126.97, 37.56]]]}} for i in range(1, 4)]}
        for title, status in (('승인된 시험 결과', 'approved'), ('검토 대기 시험 결과', 'pending')):
            await c.execute(text("""INSERT INTO model_outputs (scenario_id, title, layer_kind, format, geojson, geom_bbox, feature_count, provenance, sha256, review_status, reviewed_at)
                VALUES (:sc, :t, 'blast', 'geojson', CAST(:g AS jsonb), ST_MakeEnvelope(126.97, 37.56, 126.99, 37.575, 4326), 3, CAST(:p AS jsonb), md5(:t), :st, now())"""),
                {'sc': scn, 't': title, 'g': json.dumps(fc, ensure_ascii=False), 'p': json.dumps(PROV, ensure_ascii=False), 'st': status})
    cd = hysplit_synth.write_cdump({(0, 0, i, j): 3.0 for i in range(10) for j in range(12)}, lat0=37.4, lon0=126.8, levels=(0,))
    r = await client.post('/api/dispersion/runs', headers=H(admin_token), files={'file': ('seoul.cdump', cd)},
                          data={'meta': json.dumps({'title': '시험 확산 결과', 'format': 'hysplit_cdump', 'quantity': 'deposition', 'unit': 'Bq/m2', 'provenance': {
                              'model_name': 'TEST-DISP', 'model_version': '1', 'organization': '시험', 'source_url': 'https://example.org/d', 'license': 'test',
                              'assumptions': ['a'], 'limitations': ['l'], 'uncertainty': {'description': 'u'}}})})
    assert r.status_code == 201, r.text
    async with db.engine().begin() as c:   # approve directly (the review workflow is tested in test_radiation)
        await c.execute(text("UPDATE dispersion_runs SET review_status = 'approved', reviewed_at = now() WHERE id = :i"), {'i': r.json()['id']})
    yield {'scenario_id': scn}
    async with db.engine().begin() as c:
        await c.execute(text("DELETE FROM shelters WHERE source_id IN (SELECT id FROM data_sources WHERE key IN ('shelter_csv'))"))
        await c.execute(text("DELETE FROM rad_stations WHERE network IN ('RPTTEST', 'SAMPLE') AND station_id IN ('R-SEOUL', 'S-SEOUL')"))
        await c.execute(text("DELETE FROM model_outputs WHERE title LIKE '%시험 결과'"))
        await c.execute(text("DELETE FROM dispersion_runs WHERE title = '시험 확산 결과'"))
        await c.execute(text("DELETE FROM station_observations WHERE stn_id = 'T108'"))
        await c.execute(text("DELETE FROM weather_stations WHERE stn_id = 'T108'"))


def block(prev, no):
    return next(b for ch in prev['outline'] for b in ch['blocks'] if b['no'] == no)


# ------------------------------------------------------------------ API
async def test_auth_required(client):
    r = await client.post('/api/reports/export/pdf', json=body())
    assert r.status_code == 401 and '로그인' in r.json()['detail']
    assert (await client.post('/api/reports/preview', json=body())).status_code == 401


async def test_preview_uses_only_stored_approved_real_data(client, tokens, data):
    p = (await client.post('/api/reports/preview', json=body(scenario_id=data['scenario_id']), headers=H(tokens['viewer']))).json()
    assert p['report_no'] == '미리보기' and p['map']['status'] == 'ok'
    assert block(p, '4.1')['status'] == 'ok' and '승인된 시험 결과' in p['html'] and '검토 대기 시험 결과' not in p['html']
    assert block(p, '5.3')['status'] == 'ok' and '시험 서울' in p['html'] and '14.2 °C' in p['html']
    assert block(p, '5.4')['status'] == 'no_data' and '데이터 미연동' in block(p, '5.4')['note']       # no ECMWF field collected → said so
    assert block(p, '6.1')['status'] == 'ok' and '시험 서울 관측소' in p['html'] and '[샘플] 서울' not in p['html'] and '샘플(시험용) 관측소 1곳' in p['html']
    assert block(p, '6.2')['status'] == 'ok' and block(p, '6.3')['status'] == 'ok' and '3 Bq/m2' in p['html']
    assert block(p, '7.1')['status'] == 'ok' and '시청역 지하상가' in p['html'] and '일반 민방위 대피시설' in p['html']
    assert block(p, '8.1')['status'] == 'ok' and block(p, '8.3')['status'] == 'not_performed' and '실내 대피' in block(p, '8.3')['note']
    assert '이 시스템은 피해를 계산하지 않습니다' in p['html']


async def test_virtual_city_and_excluded_chapters(client, tokens):
    virt = {'lat': 35.805, 'lon': 126.585, 'name': '가상도시 (실제 도시 아님)', 'virtual_city': True}
    p = (await client.post('/api/reports/preview', json=body(location=virt), headers=H(tokens['viewer']))).json()
    for no in ('5.1', '6.1', '7.1'):
        assert block(p, no)['status'] == 'not_performed', no
    p = (await client.post('/api/reports/preview', json=body(options={'chapters': ['weather'], 'include_map': False}), headers=H(tokens['viewer']))).json()
    assert block(p, '4.1')['status'] == 'excluded' and block(p, '3.3')['status'] == 'excluded' and block(p, '7.2')['status'] == 'excluded'
    assert p['map']['status'] == 'excluded'


async def test_pdf_export_korean_font_toc_images_audit(client, tokens, data, admin_token):
    from pypdf import PdfReader
    t0 = time.monotonic()
    r = await client.post('/api/reports/export/pdf', json=body(scenario_id=data['scenario_id'], options={'a3_map_appendix': True}), headers=H(tokens['op']))
    assert r.status_code == 200, r.text[:300]
    assert r.headers['content-type'] == 'application/pdf' and r.content[:5] == b'%PDF-'
    cd = r.headers['content-disposition']
    assert cd.startswith('attachment;') and "filename*=UTF-8''" in cd and re.search(r'RPT-\d{8}-\d{6}-[0-9A-F]{4}', r.headers['x-report-no'])
    pdf = PdfReader(io.BytesIO(r.content))
    assert pdf.metadata.title == '핵재난 대응 시나리오 분석 보고서'
    raw = r.content
    assert b'/FontFile2' in raw and b'NanumGothic' in raw                         # TrueType Korean font embedded
    txt = '\n'.join(pg.extract_text() or '' for pg in pdf.pages)
    for s in ('목차', '요약문', '제1장. 시뮬레이션 개요', '1.1 분석 목적', '제9장. 종합 결론', '부록 E 면책 및 사용 제한', '데이터 미연동', r.headers['x-report-no']):
        assert s in txt, s
    toc_page = next(pg.extract_text() for pg in pdf.pages if '목차' in (pg.extract_text() or '') and '제4장' in (pg.extract_text() or ''))
    assert re.search(r'제1장\. 시뮬레이션 개요[\s.]*\d+', toc_page)   # TOC with page numbers
    imgs = sum(len(pg.images) for pg in pdf.pages)
    assert imgs >= 2                                                              # map in 3.3 and in the A3 appendix
    last = pdf.pages[-1]
    assert round(float(last.mediabox.width)) == 1191 and round(float(last.mediabox.height)) == 842   # A3 landscape
    assert round(float(pdf.pages[1].mediabox.width)) == 595                       # A4 portrait body
    assert re.search(r'\d+ / ' + str(len(pdf.pages)), pdf.pages[2].extract_text())   # page n / N
    assert time.monotonic() - t0 < 30
    logs = (await client.get('/api/admin/audit', headers=H(admin_token))).json()
    a = next(x for x in logs if x['action'] == 'report_export' and x['target'] == r.headers['x-report-no'])
    assert a['detail']['sha256'] == r.headers['x-report-sha256'] and a['detail']['format'] == 'pdf'
    assert not any(Path(__import__('app.config', fromlist=['x']).get_settings().report_tmp_dir).glob('rpt-*'))   # temp files removed


async def test_docx_export_editable_structure(client, tokens, data):
    from docx import Document
    title = '시험 보고서 담당 kim.reporter@agency.go.kr'
    r = await client.post('/api/reports/export/docx', json=body(scenario_id=data['scenario_id'], options={'title': title, 'a3_map_appendix': True}), headers=H(tokens['op']))
    assert r.status_code == 200, r.text[:300]
    assert r.headers['content-type'].startswith('application/vnd.openxmlformats-officedocument.wordprocessingml.document')
    d = Document(io.BytesIO(r.content))
    assert d.core_properties.title == '시험 보고서 담당 k***@a***.kr'             # masked
    heads1 = [p.text for p in d.paragraphs if p.style.name == 'Heading 1']
    heads2 = [p.text for p in d.paragraphs if p.style.name == 'Heading 2']
    assert '제1장. 시뮬레이션 개요' in heads1 and '부록 A 데이터 출처' in heads1 and '지도 부록 (A3 가로)' in heads1
    assert '4.1 검증된 외부 모델 결과' in heads2 and '8.3 이동 가능한 대피 경로' in heads2
    assert len(d.tables) >= 15 and len(d.inline_shapes) == 2                     # editable tables + map twice
    xml = d.element.xml
    assert 'TOC \\o' in xml and 'SEQ 표' in xml and 'SEQ 그림' in xml and 'w:tblHeader' in xml and 'w:cantSplit' in xml
    styles = d.styles.element.xml
    assert 'w:eastAsia="맑은 고딕"' in styles
    footer = d.sections[0].footer._element.xml
    assert 'PAGE' in footer and 'NUMPAGES' in footer
    assert d.sections[-1].orientation == 1 and round(d.sections[-1].page_width.mm) == 420
    assert '분석 미수행' in '\n'.join(p.text for p in d.paragraphs)


async def test_map_failure_still_produces_report(client, tokens):
    r = await client.post('/api/reports/export/docx', json=body(map_image=None, map_error='SecurityError: The canvas has been tainted'), headers=H(tokens['op']))
    assert r.status_code == 200
    from docx import Document
    d = Document(io.BytesIO(r.content))
    text_all = '\n'.join(p.text for p in d.paragraphs)
    assert '지도 이미지 생성 실패' in text_all and 'tainted' in text_all and len(d.inline_shapes) == 0
    r = await client.post('/api/reports/export/pdf', json=body(map_image=None, map_error='timeout'), headers=H(tokens['op']))
    assert r.status_code == 200 and b'%PDF' in r.content[:8]


async def test_validation_size_limit_and_quota(client, tokens, admin_token):
    from app.config import get_settings
    st = get_settings()
    bad = body()
    bad['scenario']['settings']['location'] = {'lat': 200, 'lon': 0}
    assert (await client.post('/api/reports/preview', json=bad, headers=H(tokens['viewer']))).status_code == 422
    assert (await client.post('/api/reports/preview', json=body(options={'chapters': ['nukes']}), headers=H(tokens['viewer']))).status_code == 422
    old = st.report_max_request_mb
    st.report_max_request_mb = 1
    try:
        noise = io.BytesIO()
        Image.frombytes('RGB', (800, 800), __import__('os').urandom(800 * 800 * 3)).save(noise, 'PNG')   # incompressible, ≈1.9 MB
        big = body(map_image='data:image/png;base64,' + base64.b64encode(noise.getvalue()).decode())
        r = await client.post('/api/reports/export/pdf', json=big, headers=H(tokens['op']))
        assert r.status_code == 413 and '최대 1 MB' in r.json()['detail']
    finally:
        st.report_max_request_mb = old
    await client.post('/api/admin/users', headers=H(admin_token), json={'email': 'rpt-quota@test.local', 'password': 'Report-Pass-2026!', 'role': 'viewer'})
    tq = (await client.post('/api/auth/login', json={'email': 'rpt-quota@test.local', 'password': 'Report-Pass-2026!'})).json()['token']
    old = st.report_per_hour
    st.report_per_hour = 2
    try:
        codes = [(await client.post('/api/reports/preview', json=body(), headers=H(tq))).status_code for _ in range(3)]
        assert codes == [200, 200, 429]
    finally:
        st.report_per_hour = old


async def test_large_report(client, tokens, admin_token):
    """300 shelters within the radius: tables split across pages with repeated headers; the file still builds quickly."""
    from pypdf import PdfReader
    rows = ['관리번호,민방위대피시설명,민방위대피시설구분,소재지도로명주소,민방위대피시설면적,대피가능인원수,개방여부,관리기관명,위도,경도,지상지하구분,데이터기준일자']
    for i in range(300):
        rows.append(f'BIG-{i:03d},대용량 시험 시설 {i:03d} (긴 이름으로 줄바꿈 확인 — 지하 2층 주차장 및 상가 연결 통로),공공용시설,'
                    f'서울특별시 중구 시험로 {i}길 {i} (시험동 {i}번지 지하 1층부터 지하 3층까지),{500 + i},{600 + i},개방,서울특별시 중구청,'
                    f'{37.5665 + (i % 20 - 10) * 0.0008},{126.978 + (i // 20 - 7) * 0.0009},지하,2026-10-01')
    await client.post('/api/admin/shelters/import', files={'file': ('big.csv', '\n'.join(rows).encode(), 'text/csv')}, headers=H(admin_token))
    t0 = time.monotonic()
    r = await client.post('/api/reports/export/pdf', json=body(options={'chapters': ['shelters', 'map']}), headers=H(tokens['op']))
    dt = time.monotonic() - t0
    assert r.status_code == 200, r.text[:300]
    pdf = PdfReader(io.BytesIO(r.content))
    pages_with_header = [i for i, pg in enumerate(pdf.pages) if '시설명' in (pg.extract_text() or '') and '도로명주소' in (pg.extract_text() or '')]
    assert len(pdf.pages) > 20 and len(pages_with_header) >= 5, (len(pdf.pages), pages_with_header)
    assert dt < 60, dt
    r2 = await client.post('/api/reports/export/docx', json=body(options={'chapters': ['shelters']}), headers=H(tokens['op']))
    assert r2.status_code == 200
    from docx import Document
    assert max(len(t.rows) for t in Document(io.BytesIO(r2.content)).tables) >= 300
    _ = timedelta
