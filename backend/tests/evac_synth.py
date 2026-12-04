"""Synthetic OSM XML road network for tests (a 6×6 street grid + special ways). Not real streets."""
from __future__ import annotations

LON0, LAT0, D = 127.9000, 36.9000, 0.0020   # rural test area; ~178 m east-west, ~222 m north-south
N = 6


def nid(i: int, j: int) -> int:
    return 1000 + i * 10 + j            # i = column (x), j = row (y)


def ll(i: int, j: int) -> tuple[float, float]:
    return LON0 + i * D, LAT0 + j * D


def osm_xml() -> str:
    ts = 'timestamp="2026-10-20T12:00:00Z"'
    out = ['<?xml version="1.0" encoding="UTF-8"?>', '<osm version="0.6" generator="k-test">']
    for i in range(N):
        for j in range(N):
            x, y = ll(i, j)
            out.append(f'<node id="{nid(i, j)}" lat="{y:.7f}" lon="{x:.7f}" version="1" {ts}/>')
    # extra nodes for a stepped footpath and a motorway spur
    out.append(f'<node id="9001" lat="{LAT0 + 0.5 * D:.7f}" lon="{LON0 + 0.5 * D:.7f}" version="1" {ts}/>')
    wid = 1

    def way(nodes: list[int], tags: dict[str, str]) -> None:
        nonlocal wid
        out.append(f'<way id="{wid}" version="1" {ts}>' + ''.join(f'<nd ref="{n}"/>' for n in nodes) +
                   ''.join(f'<tag k="{k}" v="{v}"/>' for k, v in tags.items()) + '</way>')
        wid += 1

    for j in range(N):  # east-west streets
        tags = {'highway': 'residential', 'name': f'가로{j}'}
        if j == 2:
            tags = {'highway': 'primary', 'name': '중앙대로', 'oneway': 'yes', 'maxspeed': '50'}   # cars only eastbound
        way([nid(i, j) for i in range(N)], tags)
    for i in range(N):  # north-south streets
        way([nid(i, j) for j in range(N)], {'highway': 'residential', 'name': f'세로{i}'})
    way([nid(0, 0), 9001, nid(1, 1)], {'highway': 'steps', 'name': '계단길'})                       # diagonal shortcut with steps
    way([nid(5, 0), nid(5, 5)], {'highway': 'motorway', 'name': '고속도로'})                       # parallel motorway (no pedestrians)
    way([nid(0, 5), nid(1, 5)], {'highway': 'footway', 'bridge': 'yes', 'name': '보행교'})
    out.append('</osm>')
    return '\n'.join(out)
