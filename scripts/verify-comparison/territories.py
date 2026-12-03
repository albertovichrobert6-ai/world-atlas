"""Cross-check territories, and identify external official observations for empty cells."""
import csv
import gzip
import hashlib
import io
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from html import unescape
from pathlib import Path
from urllib.request import Request, urlopen
from reference import ISO, M49, ROOT

work = Path(sys.argv[1])
source_dir = work / 'external'
source_dir.mkdir(exist_ok=True)
sources = {
    'm49': 'https://unstats.un.org/unsd/methodology/m49/overview/',
    'wpp': 'https://population.un.org/wpp/assets/Excel%20Files/1_Indicator%20(Standard)/CSV_FILES/WPP2024_Demographic_Indicators_Medium.csv.gz',
    **{code: 'https://www.abs.gov.au/census/find-census-data/quickstats/2021/' + area for code, area in [('NF','90104'),('CC','90102'),('CX','90101')]},
}

def archive(item):
    key, url = item
    path = source_dir / key
    if not path.exists():
        with urlopen(Request(url, headers={'User-Agent':'World Atlas country statistics audit'}), timeout=90) as response:
            body = response.read()
        path.write_bytes(body)
    return key, {'url':url, 'sha256':hashlib.sha256(path.read_bytes()).hexdigest()}

with ThreadPoolExecutor(max_workers=4) as pool:
    manifest = dict(pool.map(archive, sources.items()))

def tables(text):
    for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', text, re.I|re.S):
        yield [unescape(re.sub(r'<[^>]+>', '', c)).strip() for c in re.findall(r'<t[dh]\b[^>]*>(.*?)</t[dh]>', row, re.I|re.S)]

official = {}
for row in tables((source_dir / 'm49').read_text(encoding='utf8')):
    for i, val in enumerate(row[:-2]):
        if re.fullmatch(r'\d{3}',val) and re.fullmatch(r'[A-Z]{2}',row[i+1]) and re.fullmatch(r'[A-Z]{3}',row[i+2]):
            code, iso3 = row[i+1:i+3]
            assert M49[str(int(val))] == ISO[iso3] == code
            official[code] = {'m49':val, 'iso3':iso3, 'name':row[i-1]}
assert set(json.loads((ROOT/'country-data/country-codes.json').read_text())) - official.keys() == {'TW','XK'}
observations = []
for code in ('NF','CC','CX'):
    row, = [r for r in tables((source_dir / code).read_text(encoding='utf8')) if r and r[0] == 'Unemployed']
    observations.append({'country':code, 'criterion':'work', 'year':2021, 'value':float(row[2]), 'unit':'%', 'source':code, 'scope':'census_reference_week'})
# WPP 2024 historical estimates end in 2023. Medium projections after the boundary are excluded.
with gzip.open(source_dir/'wpp', 'rt', encoding='utf-8-sig', newline='') as f:
    for row in csv.DictReader(f):
        if row['Variant'] not in ('Estimates', 'Medium') or row['Time'] != '2023' or row['LocTypeName'] != 'Country/Area':
            continue
        code = ISO.get(row['ISO3_code'])
        if not code:
            continue
        for field, criterion, unit in [('LEx','life_expectancy','years'),('Q5','child_mortality','per 1,000 live births')]:
            if row[field].strip():
                observations.append({'country':code, 'criterion':criterion, 'year':2023, 'value':float(row[field]),
                                     'unit':unit, 'source':'wpp', 'field':field, 'scope':'annual_demographic_estimate'})
assert any(item.get('source') == 'wpp' for item in observations)
(work/'external.json').write_text(json.dumps({'sources':manifest,'m49':official,'candidates':observations},ensure_ascii=False), encoding='utf8')
print(len(official),'M49 territories matched;',len(observations),'external published values checked')
