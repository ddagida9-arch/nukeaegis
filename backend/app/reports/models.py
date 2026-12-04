"""Report request (from the scenario module of the integrated screen) and the renderer-neutral report document.

The request carries only what the browser legitimately owns: the scenario settings the user is looking at, the
simulation time, the map capture and the options. Everything that is a *result* (approved model outputs, observations,
forecasts, dispersion model values, shelters, evacuation policy, source status) is read on the server from the
database — a client cannot inject "validated" numbers into a report.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator

Chapter = Literal['map', 'impact', 'weather', 'radiation', 'shelters', 'evacuation']
CHAPTERS: tuple[str, ...] = ('map', 'impact', 'weather', 'radiation', 'shelters', 'evacuation')


class Location(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    name: str = Field('', max_length=120)
    virtual_city: bool = False


class ScenarioIn(BaseModel):
    id: int | None = None                 # edu_scenarios.id (presets / saved scenarios)
    slug: str | None = Field(None, max_length=64)
    title: str = Field(min_length=1, max_length=160)
    summary: str = Field('', max_length=1000)
    settings: dict[str, Any]

    @field_validator('settings')
    @classmethod
    def _settings(cls, v: dict[str, Any]) -> dict[str, Any]:
        if len(repr(v)) > 20_000:
            raise ValueError('settings too large')
        Location(**(v.get('location') or {}))   # must contain a valid location
        return v


class MapMeta(BaseModel):
    captured_at: datetime
    width: int = Field(ge=1, le=12000)
    height: int = Field(ge=1, le=12000)
    camera: dict[str, float] = Field(default_factory=dict)          # lat, lon, height_m, heading, pitch
    basemap: str = Field('', max_length=60)
    terrain: str = Field('', max_length=120)
    buildings: str = Field('', max_length=120)
    attribution: list[str] = Field(default_factory=list, max_length=20)
    legend: list[dict[str, str]] = Field(default_factory=list, max_length=30)   # [{label, color, kind}]
    target_marked: bool = False


class ReportOptions(BaseModel):
    title: str = Field('핵재난 대응 시나리오 분석 보고서', min_length=2, max_length=120)
    chapters: list[Chapter] = Field(default_factory=lambda: list(CHAPTERS))
    include_map: bool = True
    a3_map_appendix: bool = False
    shelter_radius_km: float = Field(2.0, gt=0, le=20)
    evac_instruction: Literal['unknown', 'shelter_in_place', 'evacuate'] = 'unknown'
    evac_profile: Literal['walk', 'elderly', 'wheelchair', 'car'] = 'walk'
    dispersion_run_id: int | None = None


class ReportRequest(BaseModel):
    simulation_id: str = Field(min_length=1, max_length=80)    # client session id of the simulation run
    scenario: ScenarioIn
    simulation_time_s: float = Field(0, ge=-3600, le=7 * 86400)
    ground_height_m: float | None = None
    shown_model_output_ids: list[int] = Field(default_factory=list, max_length=200)
    map_image: str | None = Field(None, description='data:image/png;base64,… (현재 Cesium 화면 캡처)')
    map_meta: MapMeta | None = None
    map_error: str | None = Field(None, max_length=300)       # why the browser could not capture
    options: ReportOptions = Field(default_factory=ReportOptions)


# ---------------------------------------------------------------- report document (renderer-neutral)
Status = Literal['ok', 'partial', 'no_data', 'not_performed', 'excluded']
STATUS_KO = {'ok': '', 'partial': '일부 자료', 'no_data': '데이터 미연동', 'not_performed': '분석 미수행', 'excluded': '보고서에서 제외됨'}


class Table(BaseModel):
    caption: str
    columns: list[str]
    rows: list[list[str]]
    widths: list[float] | None = None     # relative column widths
    note: str | None = None


class Block(BaseModel):
    no: str                               # "1.1"
    title: str
    status: Status = 'ok'
    status_note: str | None = None
    paragraphs: list[str] = Field(default_factory=list)
    bullets: list[str] = Field(default_factory=list)
    tables: list[Table] = Field(default_factory=list)
    image: Literal['map'] | None = None
    sources: list[str] = Field(default_factory=list)   # footnote-style source lines


class ChapterDoc(BaseModel):
    no: str                               # "제1장" / "부록 A"
    key: str
    title: str
    blocks: list[Block]


class MapImage(BaseModel):
    status: Literal['ok', 'failed', 'excluded']
    png: bytes | None = None
    width: int | None = None
    height: int | None = None
    caption: str = ''
    note: str | None = None
    meta: MapMeta | None = None


class ReportDoc(BaseModel):
    report_no: str
    version: str
    title: str
    org: str
    generated_at: datetime
    generated_by: str                     # masked
    target: str
    scenario_title: str
    simulation_id: str
    summary: list[str]
    chapters: list[ChapterDoc]
    appendices: list[ChapterDoc]
    map: MapImage
    a3_map_appendix: bool = False
    disclaimer: str


def status_text(b: Block) -> str:
    """'[데이터 미연동] reason' — without repeating the label when the reason already starts with it."""
    label = STATUS_KO[b.status] or '일부 자료'
    note = b.status_note or ''
    return note if note.startswith(label) else f'[{label}] {note}'.rstrip()
