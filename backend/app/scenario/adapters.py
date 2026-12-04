"""Adapters for EXTERNAL, already-validated hazard-model outputs → map layers.

This module never computes weapon effects. It checks that a file someone else produced is well-formed,
that it carries complete provenance (model, version, organisation, assumptions, uncertainty, limits),
and converts it to an RFC 7946 FeatureCollection or a registered OGC 3D Tiles tileset.

Supported inputs
  • GeoJSON (RFC 7946) — FeatureCollection / Feature / bare geometry
  • KML / KMZ — e.g. HotSpot 3.0 "TEDE / Deposition Contour File" exports for Google Earth
  • OGC 3D Tiles 1.0 / 1.1 — registered by tileset.json URL (served by the producer, https + CORS)
"""
from __future__ import annotations

import hashlib
import io
import json
import math
import re
import zipfile
from typing import Any

from defusedxml import ElementTree as DET  # XML bombs / external entities are rejected

LAYER_KINDS = ('thermal', 'blast', 'initial_radiation', 'fallout', 'building_protection', 'shelter_exposure', 'other')
GEOM_TYPES = ('Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon')
MAX_FEATURES = 5000
MAX_POSITIONS = 250_000
MAX_KMZ_BYTES = 20 * 1024 * 1024
KNOWN_PROPS = ('label', 'value', 'unit', 'threshold', 'band', 'description', 'name')
REQUIRED_TEXT = ('model_name', 'model_version', 'organization', 'source_url', 'license')
REQUIRED_LIST = ('assumptions', 'limitations')


class AdapterError(ValueError):
    def __init__(self, errors: list[str]):
        super().__init__('; '.join(errors))
        self.errors = errors


# ------------------------------------------------------------------ provenance
def validate_provenance(p: Any) -> dict[str, Any]:
    """Every layer must say which model produced it, which version, under which assumptions,
    with what uncertainty and within which limits. Missing items are rejected, not defaulted."""
    errs: list[str] = []
    if not isinstance(p, dict):
        raise AdapterError(['provenance must be an object'])
    out: dict[str, Any] = {}
    for k in REQUIRED_TEXT:
        v = p.get(k)
        if not isinstance(v, str) or not v.strip():
            errs.append(f'provenance.{k} is required')
        else:
            out[k] = v.strip()[:500]
    if 'source_url' in out and not re.match(r'^https?://[^\s]+$', out['source_url']):
        errs.append('provenance.source_url must be an http(s) URL')
    for k in REQUIRED_LIST:
        v = p.get(k)
        items = [str(x).strip()[:1000] for x in v if str(x).strip()] if isinstance(v, list) else []
        if not items:
            errs.append(f'provenance.{k} must be a non-empty list')
        out[k] = items[:50]
    u = p.get('uncertainty')
    if isinstance(u, str) and u.strip():
        out['uncertainty'] = {'description': u.strip()[:2000]}
    elif isinstance(u, dict) and isinstance(u.get('description'), str) and u['description'].strip():
        out['uncertainty'] = {k: v for k, v in u.items() if k in ('description', 'method', 'range', 'confidence')}
    else:
        errs.append('provenance.uncertainty is required (text or {description, method?, range?, confidence?})')
    for k in ('run_at', 'validation', 'input_summary', 'contact', 'model_url'):
        if isinstance(p.get(k), str) and p[k].strip():
            out[k] = p[k].strip()[:2000]
    if errs:
        raise AdapterError(errs)
    return out


# ------------------------------------------------------------------ GeoJSON
def _pos(p: Any, where: str, errs: list[str]) -> list[float] | None:
    if not isinstance(p, (list, tuple)) or len(p) not in (2, 3) or not all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in p):
        errs.append(f'{where}: position must be [lon, lat] or [lon, lat, alt]')
        return None
    if not all(math.isfinite(float(x)) for x in p):
        errs.append(f'{where}: non-finite coordinate')
        return None
    lon, lat = float(p[0]), float(p[1])
    if not (-180 <= lon <= 180 and -90 <= lat <= 90):
        errs.append(f'{where}: coordinate out of range (GeoJSON order is lon, lat)')
        return None
    return [round(float(x), 7) for x in p]


def _geom(g: Any, where: str, errs: list[str], warns: list[str], count: list[int]) -> dict[str, Any] | None:
    if not isinstance(g, dict) or g.get('type') not in GEOM_TYPES:
        errs.append(f'{where}: geometry type must be one of {", ".join(GEOM_TYPES)}')
        return None
    t, c = g['type'], g.get('coordinates')

    def line(a: Any, w: str, ring: bool) -> list[list[float]] | None:
        if not isinstance(a, list):
            errs.append(f'{w}: coordinates must be an array')
            return None
        pts = [q for i, x in enumerate(a) if (q := _pos(x, f'{w}[{i}]', errs)) is not None]
        count[0] += len(pts)
        if ring:
            if len(pts) >= 3 and pts[0][:2] != pts[-1][:2]:
                pts.append(pts[0])
                warns.append(f'{w}: ring was not closed; closed automatically')
            if len(pts) < 4:
                errs.append(f'{w}: polygon ring needs at least 4 positions')
                return None
        elif len(pts) < 2:
            errs.append(f'{w}: line needs at least 2 positions')
            return None
        return pts

    if t == 'Point':
        p = _pos(c, where, errs)
        count[0] += 1
        return {'type': t, 'coordinates': p} if p else None
    if t in ('MultiPoint', 'LineString'):
        if t == 'MultiPoint':
            pts = [q for i, x in enumerate(c or []) if (q := _pos(x, f'{where}[{i}]', errs)) is not None]
            count[0] += len(pts)
            return {'type': t, 'coordinates': pts} if pts else None
        ln = line(c, where, False)
        return {'type': t, 'coordinates': ln} if ln else None
    if t == 'MultiLineString':
        ls = [x for i, a in enumerate(c or []) if (x := line(a, f'{where}[{i}]', False))]
        return {'type': t, 'coordinates': ls} if ls else None
    if t == 'Polygon':
        rings = [x for i, a in enumerate(c or []) if (x := line(a, f'{where}[{i}]', True))]
        return {'type': t, 'coordinates': rings} if rings else None
    polys = []
    for j, poly in enumerate(c or []):
        rings = [x for i, a in enumerate(poly or []) if (x := line(a, f'{where}[{j}][{i}]', True))]
        if rings:
            polys.append(rings)
    return {'type': t, 'coordinates': polys} if polys else None


def _props(p: Any) -> dict[str, Any]:
    if not isinstance(p, dict):
        return {}
    out: dict[str, Any] = {}
    for k, v in list(p.items())[:40]:
        key = str(k)[:64]
        if isinstance(v, bool) or v is None or isinstance(v, (int, float)) and math.isfinite(v):
            out[key] = v
        elif isinstance(v, str):
            out[key] = v[:500]
        else:
            out[key] = json.dumps(v, ensure_ascii=False)[:500]
    return out


def normalize_geojson(obj: Any) -> tuple[dict[str, Any], list[str]]:
    """Return (FeatureCollection, warnings). Raises AdapterError listing every problem found."""
    errs: list[str] = []
    warns: list[str] = []
    if not isinstance(obj, dict) or 'type' not in obj:
        raise AdapterError(['not a GeoJSON object'])
    crs = obj.get('crs')
    if crs is not None:
        name = json.dumps(crs)
        if not re.search(r'CRS84|EPSG:+4326', name):
            raise AdapterError(['only WGS 84 longitude/latitude (RFC 7946 / CRS84) is accepted; reproject the file first'])
        warns.append('legacy "crs" member removed (RFC 7946 is always WGS 84)')
    if obj['type'] == 'FeatureCollection':
        feats = obj.get('features')
        if not isinstance(feats, list):
            raise AdapterError(['FeatureCollection.features must be an array'])
    elif obj['type'] == 'Feature':
        feats = [obj]
    else:
        feats = [{'type': 'Feature', 'properties': {}, 'geometry': obj}]
    if not feats:
        raise AdapterError(['no features'])
    if len(feats) > MAX_FEATURES:
        raise AdapterError([f'too many features ({len(feats)} > {MAX_FEATURES})'])
    count = [0]
    out = []
    for i, f in enumerate(feats):
        if not isinstance(f, dict) or f.get('type') != 'Feature':
            errs.append(f'features[{i}]: not a Feature')
            continue
        g = _geom(f.get('geometry'), f'features[{i}].geometry', errs, warns, count)
        if g:
            out.append({'type': 'Feature', 'properties': _props(f.get('properties')), 'geometry': g})
        if count[0] > MAX_POSITIONS:
            errs.append(f'too many positions (> {MAX_POSITIONS}); simplify the geometry')
            break
    if errs:
        raise AdapterError(errs[:30])
    return {'type': 'FeatureCollection', 'features': out}, warns


def bbox(fc: dict[str, Any]) -> tuple[float, float, float, float]:
    xs: list[float] = []
    ys: list[float] = []

    def walk(c: Any) -> None:
        if c and isinstance(c[0], (int, float)):
            xs.append(c[0])
            ys.append(c[1])
        else:
            for x in c:
                walk(x)
    for f in fc['features']:
        walk(f['geometry']['coordinates'])
    return min(xs), min(ys), max(xs), max(ys)


def digest(obj: Any) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


# ------------------------------------------------------------------ KML / KMZ
def _local(tag: str) -> str:
    return tag.rsplit('}', 1)[-1]


def _coords(text: str | None) -> list[list[float]]:
    pts = []
    for tok in (text or '').split():
        parts = tok.split(',')
        try:
            vals = [float(x) for x in parts[:3]]
        except ValueError:
            continue
        if len(vals) >= 2:
            pts.append(vals[:2] if len(vals) == 2 or vals[2] == 0 else vals)
    return pts


def _kml_geoms(el: Any) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for g in el:
        n = _local(g.tag)
        if n == 'Point':
            c = next((x for x in g.iter() if _local(x.tag) == 'coordinates'), None)
            pts = _coords(c.text if c is not None else '')
            if pts:
                out.append({'type': 'Point', 'coordinates': pts[0]})
        elif n in ('LineString', 'LinearRing'):
            c = next((x for x in g.iter() if _local(x.tag) == 'coordinates'), None)
            pts = _coords(c.text if c is not None else '')
            out.append({'type': 'Polygon', 'coordinates': [pts]} if n == 'LinearRing' else {'type': 'LineString', 'coordinates': pts})
        elif n == 'Polygon':
            rings = []
            for b in g:
                if _local(b.tag) in ('outerBoundaryIs', 'innerBoundaryIs'):
                    c = next((x for x in b.iter() if _local(x.tag) == 'coordinates'), None)
                    pts = _coords(c.text if c is not None else '')
                    if _local(b.tag) == 'outerBoundaryIs':
                        rings.insert(0, pts)
                    else:
                        rings.append(pts)
            out.append({'type': 'Polygon', 'coordinates': rings})
        elif n == 'MultiGeometry':
            out.extend(_kml_geoms(g))
    return out


def kml_to_geojson(data: bytes, filename: str = '') -> tuple[dict[str, Any], list[str]]:
    """KML (or KMZ) → normalised FeatureCollection. Placemark name/description → label/description;
    ExtendedData <Data name=…><value> pairs are kept as properties."""
    if filename.lower().endswith('.kmz') or data[:2] == b'PK':
        try:
            with zipfile.ZipFile(io.BytesIO(data)) as z:
                kml = next((i for i in z.infolist() if i.filename.lower().endswith('.kml')), None)
                if kml is None:
                    raise AdapterError(['KMZ contains no .kml file'])
                if kml.file_size > MAX_KMZ_BYTES:
                    raise AdapterError(['KML inside KMZ is too large'])
                data = z.read(kml)
        except zipfile.BadZipFile:
            raise AdapterError(['invalid KMZ archive'])
    try:
        root = DET.fromstring(data, forbid_dtd=True)
    except Exception as e:  # defusedxml raises on DTD/entities; ParseError on malformed XML
        raise AdapterError([f'invalid KML: {type(e).__name__}'])
    feats = []
    for pm in root.iter():
        if _local(pm.tag) != 'Placemark':
            continue
        props: dict[str, Any] = {}
        geoms: list[dict[str, Any]] = []
        for ch in pm:
            n = _local(ch.tag)
            if n == 'name' and ch.text:
                props['label'] = ch.text.strip()
            elif n == 'description' and ch.text:
                props['description'] = re.sub(r'<[^>]+>', ' ', ch.text).strip()
            elif n == 'ExtendedData':
                for d in ch.iter():
                    if _local(d.tag) == 'Data' and d.get('name'):
                        v = next((x.text for x in d if _local(x.tag) == 'value'), None)
                        if v is not None:
                            props[d.get('name')] = v.strip()
            else:
                geoms.extend(_kml_geoms([ch]))
        for g in geoms:
            feats.append({'type': 'Feature', 'properties': dict(props), 'geometry': g})
    if not feats:
        raise AdapterError(['no Placemark geometries found in KML'])
    return normalize_geojson({'type': 'FeatureCollection', 'features': feats})


# ------------------------------------------------------------------ 3D Tiles
def validate_tileset(url: str, tileset: Any) -> dict[str, Any]:
    """Check a tileset.json (OGC 3D Tiles 1.0/1.1) supplied with its public URL. Returns metadata incl. bbox."""
    errs: list[str] = []
    if not isinstance(url, str) or not re.match(r'^https://[^\s]+\.json(\?[^\s]*)?$', url):
        errs.append('tileset_url must be an https URL of a .json tileset')
    if not isinstance(tileset, dict):
        raise AdapterError(errs + ['tileset must be the tileset.json object'])
    asset = tileset.get('asset')
    ver = asset.get('version') if isinstance(asset, dict) else None
    if ver not in ('1.0', '1.1'):
        errs.append('asset.version must be "1.0" or "1.1"')
    if not isinstance(tileset.get('geometricError'), (int, float)) or tileset['geometricError'] < 0:
        errs.append('geometricError must be a non-negative number')
    root = tileset.get('root')
    bb = None
    if not isinstance(root, dict):
        errs.append('root tile is required')
    else:
        bv = root.get('boundingVolume') or {}
        if isinstance(bv.get('region'), list) and len(bv['region']) == 6:
            w, s, e, n = (math.degrees(x) for x in bv['region'][:4])
            if not (-180 <= w <= 180 and -180 <= e <= 180 and -90 <= s <= n <= 90):
                errs.append('root.boundingVolume.region out of range (radians expected)')
            bb = (w, s, e, n)
        elif not ((isinstance(bv.get('box'), list) and len(bv['box']) == 12) or (isinstance(bv.get('sphere'), list) and len(bv['sphere']) == 4)):
            errs.append('root.boundingVolume must be region[6], box[12] or sphere[4]')
        if not isinstance(root.get('geometricError'), (int, float)):
            errs.append('root.geometricError is required')
    if errs:
        raise AdapterError(errs)
    return {'asset_version': ver, 'generator': (asset or {}).get('generator'), 'bbox': bb, 'geometricError': tileset['geometricError']}
