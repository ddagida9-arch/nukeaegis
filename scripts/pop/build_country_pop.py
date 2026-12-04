#!/usr/bin/env python3
"""Build public/geo/country-pop.json (latest total population per country) from the World Bank indicator
SP.POP.TOTL as republished in https://github.com/datasets/population (data/population.csv).

    curl -LO https://raw.githubusercontent.com/datasets/population/main/data/population.csv
    python scripts/pop/build_country_pop.py population.csv public/geo/country-pop.json

Aggregates (World, regions, income groups) are dropped: only ISO 3166 alpha-3 codes that appear in the site's
country list (public/geo/gazetteer.json) are kept.
"""
import csv
import json
import sys
from datetime import date


def main(src: str, dst: str, gaz: str = 'public/geo/gazetteer.json') -> int:
    iso3 = {c[1] for c in json.load(open(gaz, encoding='utf-8'))['countries']}
    latest: dict[str, tuple[int, int]] = {}
    for r in csv.DictReader(open(src, encoding='utf-8')):
        code, y, v = r['Country Code'], int(r['Year']), r['Value']
        if code not in iso3 or not v:
            continue
        if code not in latest or y > latest[code][0]:
            latest[code] = (y, round(float(v)))
    out = {
        'source': 'World Bank, World Development Indicators — Population, total (SP.POP.TOTL)',
        'via': 'https://github.com/datasets/population',
        'url': 'https://data.worldbank.org/indicator/SP.POP.TOTL',
        'licence': 'CC BY 4.0 (World Bank); repackaged under ODC-PDDL',
        'built': date.today().isoformat(),
        'countries': {k: [y, v] for k, (y, v) in sorted(latest.items())},
    }
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'{len(latest)} countries → {dst}', file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
