"""PDF renderer (ReportLab): A4 portrait, optional A3 landscape map appendix, embedded Korean TrueType font,
cover, table of contents with page numbers, chapter / section styles, wrapping tables with repeated header rows,
aspect-preserving images kept with their captions, header / footer with report number, version and page n / N,
source footnotes and document metadata.

PDF/A: fonts are embedded (TrueType subset) and metadata is set, but the output is NOT claimed or validated as PDF/A
(ReportLab does not write the PDF/A identification / OutputIntent; see docs/REPORTS_KO.md).
"""
from __future__ import annotations

import io
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A3, A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.platypus import (BaseDocTemplate, Frame, Image, KeepTogether, NextPageTemplate, PageBreak, PageTemplate, Paragraph, Spacer, Table,
                                TableStyle)
from reportlab.platypus.tableofcontents import TableOfContents

from ..config import get_settings
from .collect import kst
from .models import status_text, Block, ReportDoc

NAVY = colors.HexColor('#0b1f3a')
CYAN = colors.HexColor('#0e7490')
AMBER = colors.HexColor('#b45309')
GREY = colors.HexColor('#475569')
LIGHT = colors.HexColor('#eef2f7')
_FONTS_OK = False


class FontError(RuntimeError):
    pass


def register_fonts() -> None:
    global _FONTS_OK
    if _FONTS_OK:
        return
    st = get_settings()
    for name, path in (('KR', st.report_font_regular), ('KR-Bold', st.report_font_bold)):
        if not Path(path).is_file():
            raise FontError(f'한글 TrueType 글꼴이 없습니다: {path} (REPORT_FONT_REGULAR / REPORT_FONT_BOLD 설정, Docker 이미지는 fonts-nanum 포함)')
        pdfmetrics.registerFont(TTFont(name, path))
    pdfmetrics.registerFontFamily('KR', normal='KR', bold='KR-Bold', italic='KR', boldItalic='KR-Bold')
    _FONTS_OK = True


def styles() -> dict[str, ParagraphStyle]:
    base = dict(fontName='KR', wordWrap='CJK', leading=15, fontSize=10, textColor=colors.HexColor('#111827'))
    return {
        'body': ParagraphStyle('body', **base, spaceAfter=4),
        'bullet': ParagraphStyle('bullet', **base, leftIndent=12, bulletIndent=2, spaceAfter=2),
        'small': ParagraphStyle('small', **{**base, 'fontSize': 7.6, 'leading': 10, 'textColor': GREY}),
        'cell': ParagraphStyle('cell', **{**base, 'fontSize': 8.2, 'leading': 10.6}),
        'head': ParagraphStyle('head', **{**base, 'fontName': 'KR-Bold', 'fontSize': 8.2, 'leading': 10.6, 'textColor': colors.white}),
        'caption': ParagraphStyle('caption', **{**base, 'fontName': 'KR-Bold', 'fontSize': 8.6, 'leading': 11, 'textColor': NAVY, 'spaceBefore': 6, 'spaceAfter': 3,
                                               'keepWithNext': 1}),
        'h1': ParagraphStyle('h1', **{**base, 'fontName': 'KR-Bold', 'fontSize': 17, 'leading': 22, 'textColor': NAVY, 'spaceAfter': 10, 'keepWithNext': 1}),
        'h2': ParagraphStyle('h2', **{**base, 'fontName': 'KR-Bold', 'fontSize': 12, 'leading': 16, 'textColor': CYAN, 'spaceBefore': 10, 'spaceAfter': 4, 'keepWithNext': 1}),
        'status': ParagraphStyle('status', **{**base, 'fontSize': 9, 'leading': 12, 'textColor': AMBER, 'borderColor': AMBER, 'borderWidth': 0.6,
                                              'borderPadding': 4, 'backColor': colors.HexColor('#fff7ed'), 'spaceBefore': 4, 'spaceAfter': 8}),
        'cover_title': ParagraphStyle('ct', **{**base, 'fontName': 'KR-Bold', 'fontSize': 24, 'leading': 32, 'textColor': NAVY, 'alignment': TA_CENTER}),
        'cover_sub': ParagraphStyle('cs', **{**base, 'fontSize': 12, 'leading': 18, 'textColor': GREY, 'alignment': TA_CENTER}),
        'toc1': ParagraphStyle('toc1', **{**base, 'fontName': 'KR-Bold', 'fontSize': 10.5, 'leftIndent': 0, 'spaceBefore': 4}),
        'toc2': ParagraphStyle('toc2', **{**base, 'fontSize': 9.2, 'leftIndent': 14}),
    }


def e(s: object) -> str:
    return escape(str(s))


class NumberedCanvas(rl_canvas.Canvas):
    """Two-pass page numbering: 'n / N' in the footer."""

    def __init__(self, *a, **k):  # noqa: ANN002, ANN003
        super().__init__(*a, **k)
        self._saved: list[dict] = []

    def showPage(self) -> None:  # noqa: N802
        self._saved.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        n = len(self._saved)
        for st in self._saved:
            self.__dict__.update(st)
            if self._pageNumber > 1:
                w, _ = self._pagesize
                self.setFont('KR', 7.5)
                self.setFillColor(GREY)
                self.drawRightString(w - 18 * mm, 10 * mm, f'{self._pageNumber} / {n}')
            super().showPage()
        super().save()


class ReportDocTemplate(BaseDocTemplate):
    def __init__(self, buf: io.BytesIO, doc: ReportDoc, **kw):  # noqa: ANN003
        super().__init__(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=20 * mm, bottomMargin=18 * mm,
                         title=doc.title, author=doc.org, subject=f'{doc.scenario_title} · {doc.target}', creator=f'{doc.org} 보고서 생성기 {doc.version}',
                         producer='ReportLab', keywords=['핵재난', '민방위', '교육', doc.report_no], **kw)
        self.rd = doc
        fw, fh = A4[0] - 36 * mm, A4[1] - 38 * mm
        portrait = Frame(18 * mm, 18 * mm, fw, fh, id='p', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
        a3 = landscape(A3)
        land = Frame(15 * mm, 16 * mm, a3[0] - 30 * mm, a3[1] - 34 * mm, id='l', leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
        self.addPageTemplates([
            PageTemplate(id='cover', frames=[portrait], pagesize=A4, onPage=self._cover),
            PageTemplate(id='body', frames=[portrait], pagesize=A4, onPage=self._decor),
            PageTemplate(id='a3', frames=[land], pagesize=a3, onPage=self._decor),
        ])

    def _cover(self, c: rl_canvas.Canvas, _d: object) -> None:
        w, h = A4
        c.setFillColor(NAVY)
        c.rect(0, h - 26 * mm, w, 26 * mm, fill=1, stroke=0)
        c.setFillColor(colors.white)
        c.setFont('KR-Bold', 13)
        c.drawString(18 * mm, h - 16 * mm, self.rd.org)
        c.setFont('KR', 8)
        c.drawRightString(w - 18 * mm, h - 16 * mm, '교육·계획 검토용 — 공식 피해예측 아님')

    def _decor(self, c: rl_canvas.Canvas, _d: object) -> None:
        w, h = c._pagesize
        c.saveState()
        c.setStrokeColor(NAVY)
        c.setLineWidth(0.6)
        c.line(18 * mm, h - 13 * mm, w - 18 * mm, h - 13 * mm)
        c.setFont('KR', 7.5)
        c.setFillColor(GREY)
        c.drawString(18 * mm, h - 11 * mm, self.rd.title[:60])
        c.drawRightString(w - 18 * mm, h - 11 * mm, '교육·계획 검토용 — 공식 피해예측 아님')
        c.line(18 * mm, 14 * mm, w - 18 * mm, 14 * mm)
        c.drawString(18 * mm, 10 * mm, f'{self.rd.org} · 보고서 {self.rd.report_no} · v{self.rd.version} · 생성 {kst(self.rd.generated_at)}')
        c.restoreState()

    def afterFlowable(self, f: object) -> None:  # noqa: N802 — TOC entries + PDF outline (bookmarks)
        if isinstance(f, Paragraph) and getattr(f, '_toc', None):
            lvl, text, key = f._toc
            self.notify('TOCEntry', (lvl, text, self.page, key))
            self.canv.bookmarkPage(key)
            self.canv.addOutlineEntry(text, key, level=lvl, closed=lvl > 0)


def heading(text: str, style: ParagraphStyle, lvl: int, key: str) -> Paragraph:
    p = Paragraph(e(text), style)
    p._toc = (lvl, text, key)  # type: ignore[attr-defined]
    return p


def table_flow(t, ss: dict[str, ParagraphStyle], width: float) -> list:  # noqa: ANN001
    out = [Paragraph(e(t.caption), ss['caption'])]
    ncol = len(t.columns)
    rel = t.widths if t.widths and len(t.widths) == ncol else [1.0] * ncol
    tot = sum(rel)
    cw = [width * r / tot for r in rel]
    data = [[Paragraph(e(c), ss['head']) for c in t.columns]]
    for r in t.rows or [['—'] * ncol]:
        cells = list(r) + [''] * (ncol - len(r))
        data.append([Paragraph(e(x), ss['cell']) for x in cells[:ncol]])
    tb = Table(data, colWidths=cw, repeatRows=1, splitByRow=1, hAlign='LEFT')
    sty = [('BACKGROUND', (0, 0), (-1, 0), NAVY), ('VALIGN', (0, 0), (-1, -1), 'TOP'), ('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#cbd5e1')),
           ('LEFTPADDING', (0, 0), (-1, -1), 3.5), ('RIGHTPADDING', (0, 0), (-1, -1), 3.5), ('TOPPADDING', (0, 0), (-1, -1), 2.5), ('BOTTOMPADDING', (0, 0), (-1, -1), 2.5)]
    sty += [('BACKGROUND', (0, i), (-1, i), LIGHT) for i in range(2, len(data), 2)]
    tb.setStyle(TableStyle(sty))
    out.append(tb)
    if t.note:
        out.append(Paragraph(e(t.note), ss['small']))
    out.append(Spacer(1, 4))
    return out


def map_flow(doc: ReportDoc, ss: dict[str, ParagraphStyle], max_w: float, max_h: float, label: str) -> list:
    m = doc.map
    if m.status != 'ok' or not m.png:
        return [Paragraph(e('지도 이미지 생성 실패 — ' + (m.note or '이미지를 받지 못했습니다.')) if m.status == 'failed' else '지도 이미지 제외', ss['status'])]
    w, h = float(m.width or 1), float(m.height or 1)
    s = min(max_w / w, max_h / h)
    img = Image(io.BytesIO(m.png), width=w * s, height=h * s)
    img.hAlign = 'CENTER'
    cap = Paragraph(e(f'{label} {m.caption}'), ss['small'])
    return [KeepTogether([img, Spacer(1, 3), cap])]


def block_flow(b: Block, doc: ReportDoc, ss: dict[str, ParagraphStyle], width: float, key: str) -> list:
    out: list = [heading(f'{b.no} {b.title}' if b.no not in ('A', 'B', 'C', 'D', 'E') else b.title, ss['h2'], 1, key)]
    if b.status != 'ok':
        out.append(Paragraph(e(status_text(b)), ss['status']))
    out += [Paragraph(e(p), ss['body']) for p in b.paragraphs]
    out += [Paragraph(e(x), ss['bullet'], bulletText='•') for x in b.bullets]
    for t in b.tables:
        out += table_flow(t, ss, width)
    if b.image == 'map':
        out += map_flow(doc, ss, width, 125 * mm, '[그림 3-1]')
    if b.sources:
        out.append(Paragraph(e('출처: ') + '<br/>'.join(e(x) for x in b.sources), ss['small']))
    return out


def render(doc: ReportDoc) -> bytes:
    register_fonts()
    ss = styles()
    buf = io.BytesIO()
    t = ReportDocTemplate(buf, doc)
    width = A4[0] - 36 * mm
    story: list = [Spacer(1, 42 * mm), Paragraph(e(doc.title), ss['cover_title']), Spacer(1, 8 * mm),
                   Paragraph(e(doc.scenario_title), ss['cover_sub']), Paragraph(e(doc.target), ss['cover_sub']), Spacer(1, 22 * mm)]
    meta = Table([[Paragraph(e(k), ss['cell']), Paragraph(e(v), ss['cell'])] for k, v in (
        ('보고서 번호', doc.report_no), ('문서 버전', doc.version), ('생성 일시', kst(doc.generated_at)), ('작성자', doc.generated_by),
        ('시뮬레이션 ID', doc.simulation_id), ('작성 기관', doc.org))], colWidths=[40 * mm, 90 * mm], hAlign='CENTER')
    meta.setStyle(TableStyle([('GRID', (0, 0), (-1, -1), 0.4, colors.HexColor('#cbd5e1')), ('BACKGROUND', (0, 0), (0, -1), LIGHT)]))
    story += [meta, Spacer(1, 18 * mm), Paragraph(e(doc.disclaimer), ss['small']), NextPageTemplate('body'), PageBreak()]
    toc = TableOfContents()
    toc.levelStyles = [ss['toc1'], ss['toc2']]
    toc.dotsMinLevel = 0
    story += [Paragraph('목차', ss['h1']), toc, PageBreak()]
    story += [heading('요약문', ss['h1'], 0, 'summary')] + [Paragraph(e(x), ss['bullet'], bulletText='•') for x in doc.summary] + [PageBreak()]
    k = 0
    for ch in doc.chapters + doc.appendices:
        story.append(heading(f'{ch.no}. {ch.title}' if ch.no.startswith('제') else f'{ch.no} {ch.title}', ss['h1'], 0, f'c{k}'))
        for b in ch.blocks:
            k += 1
            story += block_flow(b, doc, ss, width, f'b{k}')
        k += 1
        story.append(PageBreak())
    story.pop()   # no blank page at the end
    if doc.a3_map_appendix:
        a3 = landscape(A3)
        story += [NextPageTemplate('a3'), PageBreak(), heading('지도 부록 (A3 가로)', ss['h1'], 0, 'a3map'),
                  *map_flow(doc, ss, a3[0] - 30 * mm, a3[1] - 70 * mm, '[그림 부록-1]')]
    t.multiBuild(story, canvasmaker=NumberedCanvas)
    return buf.getvalue()

