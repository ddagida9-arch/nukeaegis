#!/usr/bin/env python3
"""Build public/data/climate.json for the climate dashboard.

    curl -LO https://raw.githubusercontent.com/datasets/global-temp/main/data/annual.csv        # NASA GISTEMP v4
    curl -LO https://raw.githubusercontent.com/datasets/co2-ppm/main/data/co2-mm-mlo.csv       # NOAA GML Mauna Loa
    python scripts/data/build_climate.py annual.csv co2-mm-mlo.csv public/data/climate.json

Observed series keep only complete years (a year is complete when all 12 months exist / the source marks it).
IPCC AR6 projections are typed in from the Summary for Policymakers (checked against two secondary copies,
see "check" below) — only numbers that were confirmed are included; the others are left out, not guessed.
"""
import csv
import json
import sys
from collections import defaultdict
from datetime import date


def main(temp_csv: str, co2_csv: str, dst: str) -> int:
    this_year = date.today().year
    gis = []
    for r in csv.DictReader(open(temp_csv, encoding='utf-8')):
        if r['Source'] == 'GISTEMP' and int(r['Year']) < this_year:
            gis.append([int(r['Year']), round(float(r['Mean']), 3)])
    gis.sort()

    months = defaultdict(list)
    latest = None
    with open(co2_csv, encoding='utf-8') as f:
        rd = csv.reader(f)
        next(rd)
        for row in rd:
            ym, avg = row[0], float(row[2])     # columns: YYYY-MM, decimal date, monthly mean ppm, de-seasonalised, ...
            if avg <= 0:
                continue
            y = int(ym[:4])
            months[y].append(avg)
            latest = [ym, round(avg, 2)]
    co2 = [[y, round(sum(v) / len(v), 2)] for y, v in sorted(months.items()) if len(v) == 12]

    out = {
        'built': date.today().isoformat(),
        'observed': {
            'gistemp': {'name': 'NASA GISTEMP v4 — global surface temperature anomaly', 'unit': '°C vs 1951–1980',
                        'url': 'https://data.giss.nasa.gov/gistemp/', 'via': 'https://github.com/datasets/global-temp', 'data': gis},
            'co2_mlo': {'name': 'NOAA GML Mauna Loa CO2 — annual mean of monthly means (complete years)', 'unit': 'ppm',
                        'url': 'https://gml.noaa.gov/ccgg/trends/', 'via': 'https://github.com/datasets/co2-ppm', 'data': co2, 'latest_month': latest},
        },
        'ar6': {
            'source': 'IPCC AR6 WGI Summary for Policymakers (2021), Table SPM.1 and B.5.3 — doi:10.1017/9781009157896.001',
            'check': ['https://www.hko.gov.hk/en/climate_change/proj_global_temp.htm', 'https://www.hko.gov.hk/en/climate_change/proj_global_sea_level.htm',
                      'Template:AR6 SSP table (Wikipedia copy of Table SPM.1)'],
            'gsat': {
                'unit': '°C vs 1850–1900',
                'note': '2041–2060: best estimate only (range not included here). 2081–2100: best estimate and very likely range (5–95%).',
                'ssp': {
                    'SSP1-1.9': {'2041-2060': 1.6, '2081-2100': [1.4, 1.0, 1.8]},
                    'SSP1-2.6': {'2041-2060': 1.7, '2081-2100': [1.8, 1.3, 2.4]},
                    'SSP2-4.5': {'2041-2060': 2.0, '2081-2100': [2.7, 2.1, 3.5]},
                    'SSP3-7.0': {'2041-2060': 2.1, '2081-2100': [3.6, 2.8, 4.6]},
                    'SSP5-8.5': {'2041-2060': 2.4, '2081-2100': [4.4, 3.3, 5.7]},
                },
            },
            'gmsl_2100': {
                'unit': 'm vs 1995–2014', 'note': 'median and likely range (17–83%), medium confidence processes only',
                'ssp': {'SSP1-1.9': [0.38, 0.28, 0.55], 'SSP1-2.6': [0.44, 0.32, 0.62], 'SSP2-4.5': [0.56, 0.44, 0.76],
                        'SSP3-7.0': [0.68, 0.55, 0.90], 'SSP5-8.5': [0.77, 0.63, 1.01]},
            },
        },
    }
    json.dump(out, open(dst, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print(f'GISTEMP {gis[0][0]}-{gis[-1][0]}, CO2 {co2[0][0]}-{co2[-1][0]} (latest month {latest}) → {dst}', file=sys.stderr)
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:]))
