"""HTML rendering of the same ReportDoc for the in-browser preview and printing (white, print-friendly)."""
from __future__ import annotations

import base64
from html import escape as h

from .collect import kst
from .models import status_text, ReportDoc

CSS = """
body{font-family:'IBM Plex Sans KR','Malgun Gothic','Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#111827;margin:0;background:#fff;line-height:1.55;font-size:14px}
.page{max-width:820px;margin:0 auto;padding:24px 28px}
.cover{border-top:10px solid #0b1f3a;padding:48px 0 24px;text-align:center}
.cover h1{color:#0b1f3a;font-size:28px;margin:0 0 12px}.cover p{color:#475569;margin:4px 0}
.badge{display:inline-block;margin-top:10px;padding:3px 10px;border:1px solid #b45309;color:#b45309;border-radius:4px;font-size:12px}
table{border-collapse:collapse;width:100%;margin:4px 0 12px;font-size:12px;page-break-inside:auto}
th{background:#0b1f3a;color:#fff;text-align:left;padding:4px 6px}td{border:1px solid #cbd5e1;padding:4px 6px;vertical-align:top;word-break:keep-all;overflow-wrap:anywhere}
tr{page-break-inside:avoid}thead{display:table-header-group}tr:nth-child(even) td{background:#eef2f7}
h2.ch{color:#0b1f3a;border-bottom:2px solid #0b1f3a;padding-bottom:4px;margin-top:36px;page-break-before:always}
h3{color:#0e7490;margin:18px 0 6px;page-break-after:avoid}.cap{font-weight:700;color:#0b1f3a;font-size:12.5px;margin-top:8px;page-break-after:avoid}
.status{border:1px solid #b45309;background:#fff7ed;color:#b45309;padding:6px 8px;border-radius:4px;margin:6px 0}
.src{color:#475569;font-size:11px}.meta td:first-child{width:9em;background:#eef2f7}
figure{margin:8px 0;text-align:center;page-break-inside:avoid}figure img{max-width:100%;height:auto;border:1px solid #cbd5e1}figcaption{font-size:11px;color:#475569}
.toc a{color:#0b1f3a;text-decoration:none}.toc li{margin:2px 0}
@media print{.page{padding:0}h2.ch:first-of-type{page-break-before:auto}}
"""


def render(doc: ReportDoc) -> str:
    img = f'data:image/png;base64,{base64.b64encode(doc.map.png).decode()}' if doc.map.status == 'ok' and doc.map.png else None
    o = [f'<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{h(doc.title)}</title><style>{CSS}</style></head><body><div class="page">']
    o.append(f'<section class="cover"><h1>{h(doc.title)}</h1><p>{h(doc.scenario_title)}</p><p>{h(doc.target)}</p><span class="badge">교육·계획 검토용 — 공식 피해예측 아님</span></section>')
    o.append('<table class="meta">' + ''.join(f'<tr><td>{h(k)}</td><td>{h(v)}</td></tr>' for k, v in (
        ('보고서 번호', doc.report_no), ('문서 버전', doc.version), ('생성 일시', kst(doc.generated_at)), ('작성자', doc.generated_by),
        ('시뮬레이션 ID', doc.simulation_id), ('작성 기관', doc.org))) + '</table>')
    o.append(f'<p class="src">{h(doc.disclaimer)}</p>')
    allch = doc.chapters + doc.appendices
    o.append('<h2 class="ch" style="page-break-before:auto">목차</h2><ol class="toc" style="list-style:none;padding:0">')
    for i, ch in enumerate(allch):
        o.append(f'<li><a href="#c{i}"><b>{h(ch.no)} {h(ch.title)}</b></a></li>')
    o.append('</ol><h2 class="ch">요약문</h2><ul>' + ''.join(f'<li>{h(x)}</li>' for x in doc.summary) + '</ul>')
    for i, ch in enumerate(allch):
        o.append(f'<h2 class="ch" id="c{i}">{h(ch.no)} {h(ch.title)}</h2>')
        for b in ch.blocks:
            o.append(f'<h3>{h(b.no + " " + b.title if b.no not in "ABCDE" else b.title)}</h3>')
            if b.status != 'ok':
                o.append(f'<div class="status" data-status="{b.status}">{h(status_text(b))}</div>')
            o += [f'<p>{h(p)}</p>' for p in b.paragraphs]
            if b.bullets:
                o.append('<ul>' + ''.join(f'<li>{h(x)}</li>' for x in b.bullets) + '</ul>')
            for t in b.tables:
                o.append(f'<div class="cap">{h(t.caption)}</div><table><thead><tr>' + ''.join(f'<th>{h(c)}</th>' for c in t.columns) + '</tr></thead><tbody>')
                o += ['<tr>' + ''.join(f'<td>{h(str(x))}</td>' for x in r) + '</tr>' for r in t.rows]
                o.append('</tbody></table>' + (f'<p class="src">{h(t.note)}</p>' if t.note else ''))
            if b.image == 'map':
                o.append(f'<figure><img src="{img}" alt="분석 구역 3D 지도"><figcaption>{h(doc.map.caption)}</figcaption></figure>' if img
                         else f'<div class="status">지도 이미지 생성 실패 — {h(doc.map.note or "")}</div>')
            if b.sources:
                o.append('<p class="src">출처: ' + ' / '.join(h(x) for x in b.sources) + '</p>')
    o.append('</div></body></html>')
    return ''.join(o)
