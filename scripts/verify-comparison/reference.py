"""Read the captured publisher files independently of the application and its cache."""
import csv
import gzip
import hashlib
import io
import json
import math
import re
import xml.etree.ElementTree as ET
from collections import defaultdict
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[2]
ISO = json.loads((ROOT / 'country-data/country-iso3.json').read_text())
M49 = json.loads((ROOT / 'country-data/country-m49.json').read_text())
# Dataset, app criterion, publication unit, zero and ten endpoints. None denotes context.
SCALES = {
    'VC.IHR.PSRC.P5': ('crime', 'per 100,000', 50, 0),
    'GOV_WGI_RL_SC': ('law', '/100', 0, 100),
    'GOV_WGI_PV_SC': ('stability', '/100', 0, 100),
    'GOV_WGI_CC_SC': ('corruption', '/100', 0, 100),
    'GOV_WGI_GE_SC': ('government', '/100', 0, 100),
    'NY.GNP.PCAP.PP.KD': ('salary', '2021 intl.$', 1000, 150000),
    'NY.GDP.PCAP.KD.ZG': ('prospects', '%', -10, 10),
    'SL.UEM.TOTL.NE.ZS': ('work', '%', 30, 0),
    'SL.UEM.TOTL.ZS': ('unemployment_modelled', '%', None, None),
    'FP.CPI.TOTL.ZG': ('inflation', '%', None, None),
    'SH_UHC_SCI': ('medicine', '/100', 0, 100),
    'SP.DYN.LE00.IN': ('life_expectancy', 'years', 40, 85),
    'SH.DYN.MORT': ('child_mortality', 'per 1,000 live births', 100, 0),
    'SH.STA.MMRT': ('maternal_mortality', 'per 100,000 live births', 1000, 0),
    'SH.IMM.IDPT': ('immunization', '%', 0, 100),
    'SH.XPD.OOPC.CH.ZS': ('health_costs', '%', 100, 0),
    'SE.PRM.CMPT.ZS': ('primary_completion', '%', 0, 100),
    'SE.SEC.CMPT.LO.ZS': ('education', '%', 0, 100),
    'SE.PRM.UNER.ZS': ('children_out_school', '%', 100, 0),
    'UNDP_MYS': ('mean_schooling', 'years', 0, 15),
    'UNDP_EYS': ('expected_schooling', 'years', 0, 18),
    'IT.NET.USER.ZS': ('internet', '%', 0, 100),
    'IT.NET.BBND.P2': ('broadband', 'per 100 people', 0, 50),
    'EG.ELC.ACCS.ZS': ('electricity', '%', 0, 100),
    'SH.H2O.BASW.ZS': ('water', '%', 0, 100),
    'SH.STA.BASS.ZS': ('sanitation', '%', 0, 100),
    'EG.CFT.ACCS.ZS': ('cooking', '%', 0, 100),
    'EN.ATM.PM25.MC.M3': ('ecology', 'µg/m³', 50, 0),
    'SN.ITK.DEFC.ZS': ('undernourishment', '%', 50, 2.5),
    'SH.STA.STNT.ME.ZS': ('child_nutrition', '%', 50, 0),
}
RULES = {c: (unit, low, high) for c, unit, low, high in SCALES.values()}

def normalized(criterion, raw):
    _, low, high = RULES[criterion]
    if low is None:
        return None
    if criterion == 'salary':
        return min(10, max(0, 10 * math.log(max(low, raw) / low) / math.log(high / low)))
    return min(10, max(0, 10 * (raw - low) / (high - low)))

SDG = {
    'VC_IHR_PSRC': ('crime', 'PER_100000_POP', {'Sex': 'BOTHSEX'}),
    'SL_TLF_UEM': ('work', 'PERCENT', {'Sex': 'BOTHSEX', 'Age': '15+'}),
    'NY_GDP_PCAP': ('prospects', 'PERCENT', {}),
    'SH_DYN_MORT': ('child_mortality', 'PER_1000_LIVE_BIRTHS', {'Sex': 'BOTHSEX', 'Age': '<5Y'}),
    'SH_STA_MORT': ('maternal_mortality', 'PER_100000_LIVE_BIRTHS', {'Sex': 'FEMALE'}),
    'SH_ACS_DTP3': ('immunization', 'PERCENT', {}),
    'SH_ACS_UNHC_25': ('medicine', 'INDEX', {}),
    'IT_USE_ii99': ('internet', 'PERCENT', {'Sex': 'BOTHSEX'}),
    'IT_NET_BBND': ('broadband', 'PER_100_POP', {'Type of speed': 'ANYS'}),
    'EG_ACS_ELEC': ('electricity', 'PERCENT', {'Location': 'ALLAREA'}),
    'SP_ACS_BSRVH2O': ('water', 'PERCENT', {'Location': 'ALLAREA'}),
    'SP_ACS_BSRVSAN': ('sanitation', 'PERCENT', {'Location': 'ALLAREA'}),
    'EG_EGY_CLEAN': ('cooking', 'PERCENT', {'Location': 'ALLAREA'}),
    'EN_ATM_PM25': ('ecology', 'mgr/m^3', {'Location': 'CITY'}),
    'SN_ITK_DEFC': ('undernourishment', 'PERCENT', {}),
    'SH_STA_STNT': ('child_nutrition', 'PER_POP_U5', {'Sex': 'BOTHSEX', 'Age': '<5Y'}),
}
PX = {
    'SDG_3_2_1.px': ('FO', 'child_mortality', 'hagstova:under-five-mortality', {'measure': 'MORT_YLT5', 'unit': 'NO'}),
    'SDG_3_1_1.px': ('FO', 'maternal_mortality', 'hagstova:maternal-mortality', {'measure': 'SH_STA_MORT', 'unit': 'PER_100000_LB'}),
    'SDG_16_1_1.px': ('FO', 'crime', 'hagstova:homicide', {'measure': 'CRIM', 'unit': 'VC_IHR_PSRC'}),
    'SDG_8_1_1.px': ('FO', 'prospects', 'hagstova:gdp-per-capita-growth', {'measure': 'NY_GDP_PCAP', 'unit': 'PCT'}),
    'SDG_8_5_2.px': ('FO', 'work', 'hagstova:unemployment', {'measure': 'SL_TLF_UEM', 'unit': 'PCT', 'sex': 'TOTAL', 'age': 'TOTAL'}),
    'BEXLTALL.px': ('GL', 'life_expectancy', 'statgl:life-expectancy', {'calcbase': 'A', 'nop': 'q1', 'pob': 'T', 'sex': 'T', 'age': '0', 'measure': 'ex'}),
    'KO007b.px': ('AX', 'inflation', 'asub:inflation', {'månad': 'Tot', 'variabel': 'procent'}),
    'tab19.px': ('XK', 'work', 'ask:unemployment', {'Variabla': '1', 'Grup mosha': '5', 'Gjinia': '2'}),
}
NUTS = {'FI20': 'AX', 'FRY1': 'GP', 'FRY2': 'MQ', 'FRY3': 'GF', 'FRY4': 'RE', 'FRY5': 'YT'}
UIS = {'AIR.1.GLAST': 'primary_completion', 'AIR.2.GPV.GLAST': 'education', 'ROFST.1.CP': 'children_out_school'}

@dataclass(frozen=True, slots=True)
class Row:
    dataset: str
    provider: str
    year: int
    value: float
    priority: int
    kind: str
    qualifier: str
    release: str

class DocumentText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.fragments = []

    def handle_data(self, data):
        self.fragments.append(data)

    def contents(self, html):
        self.feed(html)
        return ' '.join(' '.join(self.fragments).split())

class Reference:
    def __init__(self, directory, year, release_folders=()):
        self.year = year
        self.rows = defaultdict(list)
        self.manifest = {}
        self.pages = defaultdict(list)
        self.taiwan = {}
        self.ilo_files = {}
        raw_files = {p.stem:p for p in (directory / 'cached-releases').glob('*.json')}
        raw_files.update({p.stem:p for p in (directory / 'releases').glob('*.json')})
        for folder in release_folders:
            raw_files.update({p.stem:p for p in folder.glob('*.json')})
        for meta_path in sorted(raw_files.values()):
            meta = json.loads(meta_path.read_text(encoding='utf8'))
            raw = gzip.decompress(meta_path.with_suffix('.gz').read_bytes())
            assert hashlib.sha256(raw).hexdigest() == meta['sha256'], meta['url']
            self.release = meta_path.stem
            self.manifest[self.release] = {key: meta[key] for key in ('url', 'method', 'body', 'fetchedAt', 'sha256')}
            if meta_path.parent.name == 'cached-releases':
                self.manifest[self.release]['retainedDuringOutage'] = True
            self.read(meta, raw)
        for dataset, pages in self.pages.items():
            pages.sort()
            assert [n for n, _, _, _ in pages] == list(range(1, pages[0][1] + 1)), dataset
            assert len({(total, count) for _, total, count, _ in pages}) == 1, dataset
            assert sum(n for _, _, _, n in pages) == pages[0][2], dataset
        self.taiwan_derived()
        if self.ilo_files:
            self.ilostat()

    def add(self, code, metric, dataset, provider, year, value, priority=0, kind='canonical', qualifier=''):
        if not code or value is None or str(value).strip() == '':
            return
        value = float(value)
        if not math.isfinite(value) or int(year) != float(year) or not 1900 <= int(year) <= self.year:
            return
        unit = RULES[metric][0]
        if metric not in ('inflation', 'prospects') and value < 0:
            return
        if (unit == '/100' or unit == '%' and metric not in ('prospects', 'inflation', 'education', 'primary_completion')) and value > 100:
            return
        if metric == 'salary' and value == 0:
            return
        self.rows[code, metric].append(Row(dataset, provider, int(year), value, priority, kind, qualifier, self.release))

    def read(self, meta, raw):
        url = urlsplit(meta['url'])
        host, path, query = url.hostname, url.path, parse_qs(url.query)
        name = path.split('/')[-1]
        if host == 'api.worldbank.org' and '/indicator/' in path:
            head, records = json.loads(raw)
            self.pages[name].append((int(head['page']), int(head['pages']), int(head['total']), len(records)))
            for r in records:
                assert r['indicator']['id'] == name
                if r.get('obs_status') != 'F':
                    qualifier = '≤' if name == 'SN.ITK.DEFC.ZS' and r['value'] == 2.5 else ''
                    self.add(ISO.get(r['countryiso3code']), SCALES[name][0], name, 'worldbank', r['date'], r['value'], 1, qualifier=qualifier)
        elif host == 'hdr.undp.org' and name.lower().endswith('.csv'):
            try:
                content = raw.decode('utf-8-sig')
            except UnicodeDecodeError:
                content = raw.decode('cp1252')
            for r in csv.DictReader(io.StringIO(content)):
                for key, val in r.items():
                    if re.fullmatch(r'(mys|eys)_\d{4}', key) and re.fullmatch(r'\d+(?:\.\d+)?', val.strip()) and float(val) <= 40:
                        indicator, year = key.split('_')
                        dataset = 'UNDP_' + indicator.upper()
                        self.add(ISO.get(r['iso3']), SCALES[dataset][0], dataset, 'undp', year, val, 1)
        elif '/SDGAPI/' in path:
            dataset = query['seriesCode'][0]
            metric, unit, dims = SDG[dataset]
            body = json.loads(raw)
            self.pages[dataset].append((body['pageNumber'], body['totalPages'], body['totalElements'], len(body['data'])))
            for r in body['data']:
                attr = r['attributes']
                if r['series'] != dataset or r['dimensions'] != {**dims, 'Reporting Type': 'G'} or attr['Units'] != unit:
                    continue
                if attr.get('Nature') == 'N' or attr.get('Observation Status') == 'F':
                    continue
                value = str(r['value']).strip()
                if not re.fullmatch(r'<?\s*[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?', value):
                    continue
                context = dataset in ('EN_ATM_PM25', 'SH_ACS_UNHC_25') or attr.get('Observation Status') == 'U'
                self.add(M49.get(str(int(r['geoAreaCode']))), metric, 'UNSD:' + dataset, 'un-sdg', r['timePeriodStart'], value.lstrip('<'), kind='context' if context else 'canonical', qualifier='<' if value.startswith('<') else '')
        elif host == 'ghoapi.azureedge.net':
            for r in json.loads(raw)['value']:
                if (r['SpatialDimType'], r['Dim1'], r['TimeDimType']) == ('COUNTRY', 'SEX_BTSX', 'YEAR') and not (r['Dim2'] or r['Dim3']):
                    self.add(ISO.get(r['SpatialDim']), 'life_expectancy', 'WHO:WHOSIS_000001', 'who', r['TimeDim'], r['NumericValue'])
        elif host == 'population.un.org' and name == 'WPP2024_Demographic_Indicators_Medium.csv.gz':
            if raw[:2] == b'\x1f\x8b':
                raw = gzip.decompress(raw)
            for r in csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))):
                if r['LocTypeName'] != 'Country/Area' or r['Variant'] not in ('Estimates', 'Medium') or not 2000 <= int(r['Time']) <= min(2023, self.year):
                    continue
                code = ISO.get(r['ISO3_code'])
                assert code == r['ISO2_code'] == (M49.get(r['LocID']) or ('XK' if r['LocID'] == '412' else None))
                for field, metric in [('LEx', 'life_expectancy'), ('Q5', 'child_mortality')]:
                    self.add(code, metric, 'UN-WPP-2024:' + field, 'un-wpp', r['Time'], r[field], 10)
        elif host == 'data.unodc.org' and '/hom-victim/' in path:
            body = json.loads(raw)
            assert body['report']['id'] == 'hom-victim' and body['meta']['offset'] == 0 and body['meta']['next'] is None
            assert len(body['data']) == body['meta']['total'] == body['meta']['count']
            observations = defaultdict(set)
            for r in body['data']:
                if r['indicator'] != 'Victims of intentional homicide' or r['unitofmeasurement'] != 'Rate per 100,000 population':
                    continue
                if any(r[k] != 'Total' for k in ('dimension', 'category', 'age', 'sex')) or r['iso3_code'] not in ISO:
                    continue
                value = re.fullmatch(r'([<≤])\s*(\d+(?:[.,]\d+)?)', str(r.get('value_str') or '').strip())
                if value:
                    observations[ISO[r['iso3_code']], r['year']].add((float(value[2].replace(',', '.')), value[1]))
                elif isinstance(r['value'], (int, float)):
                    observations[ISO[r['iso3_code']], r['year']].add((r['value'], ''))
            for (code, year), values in observations.items():
                if len(values) == 1:
                    value, qualifier = next(iter(values))
                    self.add(code, 'crime', 'UNODC:hom-victim:ICCS0101', 'unodc', year, value, 10,
                             'context' if qualifier else 'canonical', qualifier)
        elif host == 'rplumber.ilo.org':
            key = query.get('var', ['observations' if path == '/data/indicator' else 'catalogue'])[0]
            self.ilo_files[key] = (self.release, gzip.decompress(raw) if raw[:2] == b'\x1f\x8b' else raw)
        elif host == 'www.abs.gov.au' and '/quickstats/2021/' in path:
            territory = {'90104': 'NF', '90102': 'CC', '90101': 'CX'}.get(name)
            if territory:
                plain = DocumentText().contents(raw.decode('utf-8-sig'))
                assert 'people aged 15 and over who reported being in the labour force' in plain
                match, = re.findall(r'\bUnemployed\s+[\d,]+\s+(\d+(?:\.\d+)?)', plain)
                self.add(territory, 'work', 'ABS:Census2021:QuickStats:' + name, 'abs', 2021, match, 10, 'context')
        elif host == 'api.uis.unesco.org' and name == 'indicators':
            assert query['geoUnitType'] == ['NATIONAL']
            for r in json.loads(raw)['records']:
                dataset, flag = r['indicatorId'], r.get('magnitude')
                assert dataset == query['indicator'][0]
                if flag not in ('SUPP', 'INCLUDED'):
                    kind = 'na' if flag == 'NA' else 'context' if flag in ('LOWREL', 'INCLUDES') else 'canonical'
                    self.add(ISO.get(r['geoUnit']), UIS[dataset], 'UIS:' + dataset, 'uis', r['year'], r['value'], kind=kind)
        elif name in PX and meta['method'] == 'POST':
            code, metric, dataset, expected = PX[name]
            body = json.loads(raw)
            if name == 'SDG_3_2_1.px':
                assert body['dimension']['unit']['category']['label']['NO'] == 'per 1,000 live births'
            for year, value in self.jsonstat(body, expected):
                self.add(code, metric, dataset, dataset.split(':')[0], year, value, 3)
        elif host == 'ec.europa.eu':
            region = query['geo'][0]
            for year, value in self.jsonstat(json.loads(raw), {'freq': 'A', 'unit': 'YR', 'sex': 'T', 'age': 'Y_LT1', 'geo': region}):
                self.add(NUTS[region], 'life_expectancy', 'EUROSTAT:demo_r_mlifexp:' + region, 'eurostat', year, value, 2)
        elif host == 'stats-nsi-stable.pacificdata.org' and '/rest/data/' in path:
            self.pacific(raw)
        elif host == 'nstatdb.dgbas.gov.tw':
            key = url.query.split('&')[0].split('/')
            body = json.loads(raw)['data']
            fields = [d['values'][0]['id'] for d in body['structure']['dimensions']['series']]
            assert all(len(d['values']) == 1 for d in body['structure']['dimensions']['series'])
            assert fields == key[2].split('.')[:len(fields)]
            times = body['structure']['dimensions']['observation'][0]['values']
            series, = body['dataSets'][0]['series'].values()
            values = {int(times[int(i)]['id']): v[0] for i, v in series['observations'].items() if v and isinstance(v[0], (float, int))}
            self.taiwan[key[1], fields[0]] = self.release, values
        elif host == 'stats.je':
            text = DocumentText().contents(raw.decode())
            section = text.split('GDP per head of population:')[-1]
            match = re.search(r'(increased|decreased) by ([0-9.]+)% in real terms', section, re.I)
            year = re.search(r'In (\d{4}), GDP per head of population:', text).group(1)
            self.add('JE', 'prospects', 'JERSEY:national-accounts-bulletin', 'jersey', year,
                     float(match[2]) * (-1 if match[1].lower() == 'decreased' else 1), 2)
        elif host == 'www.gov.je' and path.lower().endswith('.pdf'):
            from pypdf import PdfReader
            text = ' '.join(' '.join(page.extract_text().split()) for page in PdfReader(io.BytesIO(raw)).pages)
            match = re.search(r'average life expectancy at birth in Jersey for (\d{4})\s*[-–]\s*(\d{4}) was ([0-9.]+) years', text, re.I)
            assert match and int(match[2]) - int(match[1]) == 2
            self.add('JE', 'life_expectancy', 'JERSEY:public-health-life-table', 'jersey', match[2], match[3], 2, 'context')
        elif host == 'opendata.gov.je' and name == 'datastore_search':
            body = json.loads(raw)['result']
            assert body['total'] == len(body['records'])
            dataset = 'JERSEY:' + query['resource_id'][0]
            rows = body['records']
            if rows and 'All LE at birth' in rows[0]:
                for r in rows:
                    self.add('JE', 'life_expectancy', dataset, 'jersey', r['End Year'], r['All LE at birth'], 3, 'context')
            elif rows:
                values = {int(r['Year']): float(r['GDP per head of population']) for r in rows if r['GDP per head of population']}
                for year, value in values.items():
                    if year < self.year and values.get(year - 1, 0) > 0 and value > 0:
                        self.add('JE', 'prospects', dataset, 'jersey', year, (value / values[year - 1] - 1) * 100, 3)

    def ilostat(self):
        needed = {'observations', 'catalogue', 'source', 'note_source', 'note_indicator', 'note_classif'}
        if not needed <= self.ilo_files.keys():
            return
        def table(key):
            return csv.DictReader(io.StringIO(self.ilo_files[key][1].decode('utf-8-sig')))
        catalogue, = [r for r in table('catalogue') if r['id'] == 'UNE_DEAP_SEX_AGE_RT_A']
        assert (catalogue['freq'], catalogue['unit_measure'], catalogue['unit_mult']) == ('A', 'PT', '0')
        labels = {(r['ref_area'], r['source']) for r in table('source') if r['source.label'].startswith('LFS - ')}
        notes = {r[field] for field in ('note_source', 'note_indicator', 'note_classif') for r in table(field)}
        self.release = self.ilo_files['observations'][0]
        selected = defaultdict(dict)
        count = 0
        for r in table('observations'):
            count += 1
            assert r['indicator'] == 'UNE_DEAP_SEX_AGE_RT'
            code, source = ISO.get(r['ref_area']), r['source']
            if not code or not source.startswith('BA:') or (r['ref_area'], source) not in labels or r['sex'] != 'SEX_T':
                continue
            if not re.fullmatch(r'AGE_(AGGREGATE|5YRBANDS|10YRBANDS|YTHADULT)_YGE15', r['classif1']) or not 2000 <= int(r['time']) <= self.year:
                continue
            found = re.fullmatch(r'([<≤]?)\s*(\d+(?:[.,]\d+)?)', r['obs_value'])
            if not found or float(found[2].replace(',', '.')) > 100:
                continue
            qualifiers = set('_'.join(r[key] for key in ('note_source', 'note_indicator', 'note_classif')).split('_')) - {''}
            incompatible = (qualifiers - notes or any(re.match(r'(S[345]|T[235]|C6):', q) for q in qualifiers)
                            or found[1] or r['obs_status'] not in ('', 'B', 'R'))
            observations = selected[code, int(r['time'])]
            key = (source, float(found[2].replace(',', '.')), found[1])
            observations[key] = observations.get(key, True) and bool(incompatible)
        assert count == int(catalogue['n.records'])
        for (code, year), observations in selected.items():
            canonical = [key for key, context in observations.items() if not context]
            if len({key[1] for key in canonical}) > 1:
                canonical = []
                context = list(observations)
            else:
                context = [key for key, only_context in observations.items() if only_context]
            # Keep all independently valid input sources to verify the app's chosen display source.
            for keys, kind in [(canonical, 'canonical'), (context, 'context')]:
                for source, value, qualifier in keys:
                    self.add(code, 'work', 'ILOSTAT:UNE_DEAP_SEX_AGE_RT_A:' + source, 'ilostat', year, value, 10, kind, qualifier)

    @staticmethod
    def jsonstat(body, expected):
        dims = set(body['id'])
        time, = dims - expected.keys()
        assert dims == expected.keys() | {time}
        for dimension, key in expected.items():
            assert list(body['dimension'][dimension]['category']['index']) == [key]
        years = body['dimension'][time]['category']['index']
        for year, offset in (years.items() if isinstance(years, dict) else ((y, n) for n, y in enumerate(years))):
            flags = body.get('status', {})
            status = flags.get(str(offset), '') if isinstance(flags, dict) else flags[offset] or ''
            if not set('fu').intersection(str(status)) and re.fullmatch(r'\d{4}', year):
                values = body['value']
                yield year, values.get(str(offset)) if isinstance(values, dict) else values[offset]

    def pacific(self, raw):
        tree = ET.fromstring(raw)
        def attrs(node):
            return {v.get('id'): v.get('value') for v in node.findall('{*}Value')} if node is not None else {}
        for section in tree.iterfind('.//{*}Series'):
            key = attrs(section.find('{*}SeriesKey'))
            code, reporting, indicator = key['REF_AREA'], key['REPORTING_TYPE'], key['SERIES']
            if code not in 'AS CK GU MP NC NF NU PF PN TK WF'.split() or reporting not in ('N', 'G'):
                continue
            series = 'IT_USE_ii99' if indicator == 'IT_USE_II99' else indicator
            metric, unit, _ = SDG[series]
            filters = {'FREQ': 'A', 'AGE': 'Y0T4' if metric == 'child_mortality' else '_T', 'SEX': 'F' if metric == 'maternal_mortality' else '_T'}
            if any(v != filters.get(k, '_T') for k, v in key.items() if k not in ('REF_AREA','REPORTING_TYPE','SERIES')):
                continue
            if attrs(section.find('{*}Attributes')).get('UNIT_MEASURE') != ('PT' if unit == 'PERCENT' else unit):
                continue
            for obs in section.findall('{*}Obs'):
                attr = attrs(obs.find('{*}Attributes'))
                if attr.get('UNIT_MULT') != '0' or attr.get('OBS_STATUS') in ('F', 'N'):
                    continue
                period = obs.find('{*}ObsDimension').get('value')
                if re.fullmatch(r'\d{4}', period):
                    dataset = 'UNSD:' + series if reporting == 'G' else 'SPC:' + indicator + ':' + code
                    self.add(code, metric, dataset, 'spc', period, obs.find('{*}ObsValue').get('value'), 2 if reporting == 'G' else 3, 'context' if attr.get('OBS_STATUS') == 'U' else 'canonical')

    def taiwan_derived(self):
        for (table, field), (release, series) in self.taiwan.items():
            self.release = release
            if (table, field) == ('A018101010', '1'):
                continue
            for year, value in series.items():
                dataset = 'DGBAS:' + table
                if table == 'A018101010':
                    _, population = self.taiwan[table, '1']
                    if not population.get(year) or not population.get(year-1):
                        continue
                    value = 100 * ((1 + value / 100) * population[year-1] / population[year] - 1)
                    metric, dataset = 'prospects', dataset + ':real-per-capita'
                elif table == 'A030101015':
                    if not series.get(year-1) or value <= 0:
                        continue
                    metric, value = 'inflation', (value / series[year-1] - 1) * 100
                else:
                    metric = {'A040108010': 'work', 'A130215010': 'life_expectancy'}[table]
                self.add('TW', metric, dataset, 'dgbas', year, value, 3)
