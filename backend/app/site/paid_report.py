"""Paid analysis report (3,000원): content model, canonical hash, PDF renderer.

The browser builds the report from the analysis it just ran (nothing is stored on the server). At order time the
server keeps only the SHA-256 of the canonical content; after payment the browser sends the same content again and
the server renders the PDF only if the hash matches the paid order."""
from __future__ import annotations

import hashlib
import io
import json
from datetime import datetime
from xml.sax.saxutils import escape

from pydantic import BaseModel, Field
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from ..reports.render_pdf import register_fonts
from .privacy import KST

KIND_KO = {'nuclear': '핵재난 분석 보고서', 'climate': '기후위기 분석 보고서', 'carbon': '탄소배출 분석 보고서'}
Str = Field(max_length=400)


class Section(BaseModel):
    heading: str = Field(min_length=1, max_length=120)
    rows: list[tuple[str, str]] = Field(default_factory=list, max_length=80)
    notes: list[str] = Field(default_factory=list, max_length=20)


class ReportContent(BaseModel):
    kind: str = Field(pattern='^(nuclear|climate|carbon)$')
    title: str = Field(min_length=1, max_length=120)
    subtitle: str = Field('', max_length=300)
    generated_at: str = Field(min_length=1, max_length=40)
    sections: list[Section] = Field(min_length=1, max_length=14)
    sources: list[str] = Field(default_factory=list, max_length=24)
    caveats: list[str] = Field(default_factory=list, max_length=24)

    def model_post_init(self, _ctx: object) -> None:
        for s in self.sections:
            for a, b in s.rows:
                if len(a) > 200 or len(b) > 400:
                    raise ValueError('row text too long')
            if any(len(n) > 600 for n in s.notes):
                raise ValueError('note too long')
        if any(len(x) > 400 for x in self.sources + self.caveats):
            raise ValueError('source/caveat too long')


def canonical(c: ReportContent) -> bytes:
    return json.dumps(c.model_dump(mode='json'), sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()


def content_hash(c: ReportContent) -> str:
    return hashlib.sha256(canonical(c)).hexdigest()


def render(c: ReportContent, *, order_id: str, amount: int, approved_at: datetime | None, provider_label: str) -> bytes:
    register_fonts()
    base = dict(fontName='KR', wordWrap='CJK', leading=14.5, fontSize=9.6, textColor=colors.HexColor('#111827'))
    st = {
        'h1': ParagraphStyle('h1', **{**base, 'fontName': 'KR-Bold', 'fontSize': 19, 'leading': 25}),
        'sub': ParagraphStyle('sub', **{**base, 'textColor': colors.HexColor('#475569')}),
        'h2': ParagraphStyle('h2', **{**base, 'fontName': 'KR-Bold', 'fontSize': 12.5, 'leading': 18, 'spaceBefore': 8, 'spaceAfter': 4,
                                      'textColor': colors.HexColor('#0b1f3a')}),
        'body': ParagraphStyle('body', **base),
        'small': ParagraphStyle('small', **{**base, 'fontSize': 8.2, 'leading': 12, 'textColor': colors.HexColor('#475569')}),
        'cell': ParagraphStyle('cell', **{**base, 'fontSize': 9}),
        'cellb': ParagraphStyle('cellb', **{**base, 'fontSize': 9, 'fontName': 'KR-Bold'}),
    }
    P = lambda t, s='body': Paragraph(escape(t).replace('\n', '<br/>'), st[s])  # noqa: E731
    out: list = []
    out.append(P(c.title, 'h1'))
    out.append(P(f'{KIND_KO[c.kind]} · NUKE AEGIS', 'sub'))
    if c.subtitle:
        out.append(P(c.subtitle, 'sub'))
    out.append(Spacer(1, 6))
    meta = [
        ['보고서 번호', order_id], ['분석 시각', c.generated_at],
        ['결제', f'{amount:,}원 · {provider_label}' + (f' · 승인 {approved_at.astimezone(KST):%Y-%m-%d %H:%M} KST' if approved_at else '')],
        ['용도', '교육·훈련·민방위 대비용. 실제 공격 예측·표적 분석 자료가 아닙니다.'],
    ]
    t = Table([[P(a, 'cellb'), P(b, 'cell')] for a, b in meta], colWidths=[32 * mm, 140 * mm])
    t.setStyle(TableStyle([('BACKGROUND', (0, 0), (0, -1), colors.HexColor('#eef2f7')), ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#cbd5e1')),
                           ('VALIGN', (0, 0), (-1, -1), 'TOP')]))
    out += [t, Spacer(1, 8)]
    for sec in c.sections:
        block = [P(sec.heading, 'h2')]
        if sec.rows:
            tb = Table([[P(a, 'cellb'), P(b, 'cell')] for a, b in sec.rows], colWidths=[62 * mm, 110 * mm], repeatRows=0)
            tb.setStyle(TableStyle([('GRID', (0, 0), (-1, -1), 0.3, colors.HexColor('#cbd5e1')), ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                                    ('ROWBACKGROUNDS', (0, 0), (-1, -1), [colors.white, colors.HexColor('#f8fafc')])]))
            block.append(tb)
        for n in sec.notes:
            block.append(P('· ' + n, 'small'))
        out.append(KeepTogether(block) if len(sec.rows) < 18 else block[0])
        if len(sec.rows) >= 18:
            out += block[1:]
    if c.caveats:
        out.append(P('해석 시 유의사항', 'h2'))
        out += [P('· ' + x, 'small') for x in c.caveats]
    if c.sources:
        out.append(P('자료 출처', 'h2'))
        out += [P('· ' + x, 'small') for x in c.sources]

    def footer(cv, doc):  # noqa: ANN001
        cv.saveState()
        cv.setFont('KR', 7.5)
        cv.setFillColor(colors.HexColor('#64748b'))
        cv.drawString(18 * mm, 10 * mm, f'NUKE AEGIS · {order_id} · 교육·훈련용')
        cv.drawRightString(A4[0] - 18 * mm, 10 * mm, f'{doc.page}')
        cv.restoreState()

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=16 * mm,
                            title=c.title, author='NUKE AEGIS', subject=KIND_KO[c.kind], creator='NUKE AEGIS')
    doc.build(out, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue()
