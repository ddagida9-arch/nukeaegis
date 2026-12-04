"""Word (DOCX) renderer (python-docx): editable text and tables, built-in Heading 1/2 styles (navigation pane and TOC),
a TOC field Word refreshes on open, SEQ-field numbered table and figure captions, header rows repeated across pages
and rows that do not split, aspect-preserving map image, page breaks, an optional A3 landscape map section,
header / footer with PAGE / NUMPAGES fields, Korean East-Asian font on every style and core document properties.
"""
from __future__ import annotations

import io

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Mm, Pt, RGBColor

from ..config import get_settings
from .collect import kst
from .models import status_text, Block, ReportDoc

NAVY = RGBColor(0x0B, 0x1F, 0x3A)
CYAN = RGBColor(0x0E, 0x74, 0x90)
AMBER = RGBColor(0xB4, 0x53, 0x09)
GREY = RGBColor(0x47, 0x55, 0x69)


def _font(style_or_run, size: float | None = None, bold: bool | None = None, color: RGBColor | None = None) -> None:  # noqa: ANN001
    ko = get_settings().report_docx_font
    f = style_or_run.font
    f.name = 'Malgun Gothic'
    rpr = style_or_run.element.get_or_add_rPr()
    rf = rpr.find(qn('w:rFonts'))
    if rf is None:
        rf = OxmlElement('w:rFonts')
        rpr.append(rf)
    for k in ('w:ascii', 'w:hAnsi', 'w:cs'):
        rf.set(qn(k), 'Malgun Gothic')
    rf.set(qn('w:eastAsia'), ko)
    if size:
        f.size = Pt(size)
    if bold is not None:
        f.bold = bold
    if color is not None:
        f.color.rgb = color


def _field(par, code: str, placeholder: str = '1') -> None:  # noqa: ANN001
    """Insert a complex field (PAGE, NUMPAGES, SEQ, TOC …) that Word updates."""
    r = par.add_run()
    b = OxmlElement('w:fldChar')
    b.set(qn('w:fldCharType'), 'begin')
    r._r.append(b)
    r2 = par.add_run()
    it = OxmlElement('w:instrText')
    it.set(qn('xml:space'), 'preserve')
    it.text = f' {code} '
    r2._r.append(it)
    r3 = par.add_run()
    sp = OxmlElement('w:fldChar')
    sp.set(qn('w:fldCharType'), 'separate')
    r3._r.append(sp)
    r4 = par.add_run(placeholder)
    _font(r4)
    r5 = par.add_run()
    en = OxmlElement('w:fldChar')
    en.set(qn('w:fldCharType'), 'end')
    r5._r.append(en)


def _repeat_header(row) -> None:  # noqa: ANN001
    trpr = row._tr.get_or_add_trPr()
    h = OxmlElement('w:tblHeader')
    h.set(qn('w:val'), 'true')
    trpr.append(h)


def _cant_split(row) -> None:  # noqa: ANN001
    trpr = row._tr.get_or_add_trPr()
    c = OxmlElement('w:cantSplit')
    c.set(qn('w:val'), 'true')
    trpr.append(c)


def _shade(cell, hex_fill: str) -> None:  # noqa: ANN001
    tcpr = cell._tc.get_or_add_tcPr()
    sh = OxmlElement('w:shd')
    sh.set(qn('w:val'), 'clear')
    sh.set(qn('w:color'), 'auto')
    sh.set(qn('w:fill'), hex_fill)
    tcpr.append(sh)


def _caption(d, kind: str, text: str) -> None:  # noqa: ANN001
    p = d.add_paragraph(style='Caption')
    r = p.add_run(f'{kind} ')
    _font(r, 9, True, NAVY)
    _field(p, f'SEQ {kind} \\* ARABIC')
    r = p.add_run(f'. {text}')
    _font(r, 9, True, NAVY)
    p.paragraph_format.keep_with_next = True


def _decorate(section, doc: ReportDoc) -> None:  # noqa: ANN001
    hp = section.header.paragraphs[0]
    hp.text = ''
    r = hp.add_run(f'{doc.title}    |    교육·계획 검토용 — 공식 피해예측 아님')
    _font(r, 8, False, GREY)
    fp = section.footer.paragraphs[0]
    fp.text = ''
    r = fp.add_run(f'{doc.org} · 보고서 {doc.report_no} · v{doc.version} · 생성 {kst(doc.generated_at)}    ')
    _font(r, 8, False, GREY)
    _field(fp, 'PAGE')
    r = fp.add_run(' / ')
    _font(r, 8, False, GREY)
    _field(fp, 'NUMPAGES')


def _picture(d, doc: ReportDoc, max_w_cm: float, max_h_cm: float, label: str) -> None:  # noqa: ANN001
    m = doc.map
    if m.status != 'ok' or not m.png:
        p = d.add_paragraph()
        r = p.add_run('지도 이미지 생성 실패 — ' + (m.note or '이미지를 받지 못했습니다.') if m.status == 'failed' else '지도 이미지 제외')
        _font(r, 9.5, True, AMBER)
        return
    w, h = float(m.width or 1), float(m.height or 1)
    p = d.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    if h / w * max_w_cm <= max_h_cm:
        p.add_run().add_picture(io.BytesIO(m.png), width=Cm(max_w_cm))
    else:
        p.add_run().add_picture(io.BytesIO(m.png), height=Cm(max_h_cm))
    _caption(d, '그림', f'{label} {m.caption}')


def _table(d, t) -> None:  # noqa: ANN001
    _caption(d, '표', t.caption)
    ncol = len(t.columns)
    tb = d.add_table(rows=1, cols=ncol)
    tb.style = 'Table Grid'
    tb.alignment = WD_TABLE_ALIGNMENT.CENTER
    tb.autofit = False
    rel = t.widths if t.widths and len(t.widths) == ncol else [1.0] * ncol
    tot = sum(rel)
    widths = [Cm(16.5 * r / tot) for r in rel]
    hdr = tb.rows[0]
    _repeat_header(hdr)
    for i, ccell in enumerate(hdr.cells):
        ccell.width = widths[i]
        ccell.text = ''
        r = ccell.paragraphs[0].add_run(t.columns[i])
        _font(r, 8.5, True, RGBColor(0xFF, 0xFF, 0xFF))
        _shade(ccell, '0B1F3A')
    for row in t.rows or [['—'] * ncol]:
        cells = tb.add_row()
        _cant_split(cells)
        vals = list(row) + [''] * (ncol - len(row))
        for i, ccell in enumerate(cells.cells):
            ccell.width = widths[i]
            ccell.text = ''
            r = ccell.paragraphs[0].add_run(str(vals[i]))
            _font(r, 8.5)
    if t.note:
        p = d.add_paragraph()
        _font(p.add_run(t.note), 8, False, GREY)
    d.add_paragraph()


def _block(d, b: Block, doc: ReportDoc) -> None:  # noqa: ANN001
    d.add_heading(f'{b.no} {b.title}' if b.no not in ('A', 'B', 'C', 'D', 'E') else b.title, level=2)
    if b.status != 'ok':
        p = d.add_paragraph()
        r = p.add_run(status_text(b))
        _font(r, 9.5, True, AMBER)
    for x in b.paragraphs:
        d.add_paragraph(x)
    for x in b.bullets:
        d.add_paragraph(x, style='List Bullet')
    for t in b.tables:
        _table(d, t)
    if b.image == 'map':
        _picture(d, doc, 16.5, 13, '[3-1]')
    if b.sources:
        p = d.add_paragraph()
        _font(p.add_run('출처: ' + ' / '.join(b.sources)), 8, False, GREY)


def render(doc: ReportDoc) -> bytes:
    d = Document()
    sec = d.sections[0]
    sec.page_width, sec.page_height = Mm(210), Mm(297)
    sec.left_margin = sec.right_margin = Mm(20)
    sec.top_margin, sec.bottom_margin = Mm(22), Mm(20)
    for name, size, color in (('Normal', 10, None), ('Heading 1', 16, NAVY), ('Heading 2', 12.5, CYAN), ('Title', 24, NAVY), ('Caption', 9, NAVY), ('List Bullet', 10, None)):
        _font(d.styles[name], size, None, color)
    d.styles['Normal'].paragraph_format.space_after = Pt(4)
    d.styles['Normal'].paragraph_format.line_spacing = 1.25
    # Word asks to refresh fields (TOC, page numbers, SEQ) when the file is opened
    upd = OxmlElement('w:updateFields')
    upd.set(qn('w:val'), 'true')
    d.settings.element.append(upd)
    cp = d.core_properties
    cp.title, cp.author, cp.subject = doc.title, doc.org, f'{doc.scenario_title} · {doc.target}'
    cp.keywords, cp.comments, cp.category = f'핵재난, 민방위, 교육, {doc.report_no}', f'보고서 번호 {doc.report_no} · 버전 {doc.version} · 교육·계획 검토용', '재난대응 교육 보고서'
    cp.created = doc.generated_at
    _decorate(sec, doc)

    # cover
    for _ in range(4):
        d.add_paragraph()
    t = d.add_paragraph(doc.title, style='Title')
    t.alignment = WD_ALIGN_PARAGRAPH.CENTER
    for line in (doc.scenario_title, doc.target):
        p = d.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        _font(p.add_run(line), 12, False, GREY)
    d.add_paragraph()
    mt = d.add_table(rows=0, cols=2)
    mt.style = 'Table Grid'
    mt.alignment = WD_TABLE_ALIGNMENT.CENTER
    for k, v in (('보고서 번호', doc.report_no), ('문서 버전', doc.version), ('생성 일시', kst(doc.generated_at)), ('작성자', doc.generated_by),
                 ('시뮬레이션 ID', doc.simulation_id), ('작성 기관', doc.org)):
        row = mt.add_row()
        row.cells[0].text, row.cells[1].text = k, v
        _shade(row.cells[0], 'EEF2F7')
    d.add_paragraph()
    p = d.add_paragraph()
    _font(p.add_run(doc.disclaimer), 8.5, False, GREY)
    d.add_page_break()

    # TOC (Word fills it in on open / F9)
    d.add_heading('목차', level=1)
    p = d.add_paragraph()
    _field(p, 'TOC \\o "1-2" \\h \\z \\u', '목차를 표시하려면 Word에서 [필드 업데이트](F9)를 실행하세요.')
    d.add_page_break()

    d.add_heading('요약문', level=1)
    for x in doc.summary:
        d.add_paragraph(x, style='List Bullet')

    for ch in doc.chapters + doc.appendices:
        d.add_page_break()
        d.add_heading(f'{ch.no}. {ch.title}' if ch.no.startswith('제') else f'{ch.no} {ch.title}', level=1)
        for b in ch.blocks:
            _block(d, b, doc)

    if doc.a3_map_appendix:
        s2 = d.add_section()
        s2.orientation = WD_ORIENT.LANDSCAPE
        s2.page_width, s2.page_height = Mm(420), Mm(297)
        s2.left_margin = s2.right_margin = Mm(15)
        d.add_heading('지도 부록 (A3 가로)', level=1)
        _picture(d, doc, 38, 22, '[부록-1]')
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()


