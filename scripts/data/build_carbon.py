#!/usr/bin/env python3
"""Build public/data/carbon.json for the carbon dashboard from Our World in Data's CO2 dataset.

    curl -LO https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-data.csv
    python scripts/data/build_carbon.py owid-co2-data.csv public/data/carbon.json

Sources inside the OWID file (kept in the output's "sources"):
  CO2 by fuel / per capita   Global Carbon Budget (2025)            — Mt CO2, fossil + industry, excl. land-use change
  CH4, N2O, total GHG        Jones et al., National contributions to climate change (2025) — Mt CO2e, GWP100
Entities: ISO-3 countries plus the OWID aggregates World / Asia / Europe / Africa / North America /
South America / Oceania. Years 1990..latest. Missing values stay null — nothing is filled in.
"""
import csv
import json
import sys
from datetime import date

FIELDS = ['co2', 'methane', 'nitrous_oxide', 'total_ghg', 'coal_co2', 'oil_co2', 'gas_co2', 'cement_co2', 'flaring_co2',
          'other_industry_co2', 'land_use_change_co2', 'co2_per_capita', 'population', 'share_global_co2']
AGG = ['World', 'Asia', 'Europe', 'Africa', 'North America', 'South America', 'Oceania']
Y0 = 1990


def num(v, f):
    if v in ('', None):
        return None
    x = float(v)
    if f == 'population':
        return round(x)
    return round(x, 3 if f in ('co2_per_capita', 'share_global_co2') else 2)


def main(src: str, dst: str) -> int:
    rows = list(csv.DictReader(open(src, encoding='utf-8')))
    ents: dict[str, dict] = {}
    last = 0
    for r in rows:
        y = int(r['year'])
        if y < Y0:
            continue
        name, iso = r['country'], r['iso_code']
        if not (len(iso) == 3 and not iso.startswith('OWID')) and name not in AGG:
            continue
        key = iso if len(iso) == 3 and not iso.startswith('OWID') else name
        e = ents.setdefault(key, {'name': name, 'iso3': iso if not iso.startswith('OWID') else None, 'agg': name in AGG, 'rows': {}})
        vals = [num(r.get(f), f) for f in FIELDS]
        if any(v is not None for v in vals[:4]):
            e['rows'][y] = vals
            if vals[0] is not None:
                last = max(last, y)
    years = list(range(Y0, last + 1))
    out = {
        'built': date.today().isoformat(),
        'years': [Y0, last],
        'fields': FIELDS,
        'units': {'co2': 'Mt CO2', 'methane': 'Mt CO2e (GWP100)', 'nitrous_oxide': 'Mt CO2e (GWP100)', 'total_ghg': 'Mt CO2e (GWP100, incl. land use)',
                  'coal_co2': 'Mt CO2', 'oil_co2': 'Mt CO2', 'gas_co2': 'Mt CO2', 'cement_co2': 'Mt CO2', 'flaring_co2': 'Mt CO2',
                  'other_industry_co2': 'Mt CO2', 'land_use_change_co2': 'Mt CO2', 'co2_per_capita': 't CO2 / person', 'population': 'persons',
                  'share_global_co2': '% of world fossil CO2'},
        'sources': [
            {'name': 'Our World in Data — CO2 and Greenhouse Gas Emissions dataset', 'url': 'https://github.com/owid/co2-data', 'licence': 'CC BY 4.0'},
            {'name': 'Global Carbon Budget (2025)', 'url': 'https://globalcarbonbudget.org/', 'covers': 'CO2 (fossil fuels and industry, by fuel), per capita'},
            {'name': 'Jones et al. — National contributions to climate change (2025)', 'url': 'https://zenodo.org/records/7636699/latest', 'covers': 'CH4, N2O, total GHG in CO2e (GWP100)'},
        ],
        'entities': {k: {'name': v['name'], 'iso3': v['iso3'], 'agg': v['agg'], 'data': [v['rows'].get(y) for y in years]}
                     for k, v in sorted(ents.items()) if v['rows']},
    }
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'{len(out["entities"])} entities, {Y0}-{last} → {dst}', file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
