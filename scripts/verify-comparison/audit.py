"""Compare the HTTP matrix with publisher files. Exits nonzero on any discrepancy."""
import argparse
import gzip
import json
import math
from collections import Counter
from pathlib import Path

from reference import Reference, RULES, ROOT, normalized
from ranks import check_groups

parser = argparse.ArgumentParser()
parser.add_argument('directory', type=Path)
parser.add_argument('--report', type=Path, help='Directory for the cell matrix and publisher manifest')
parser.add_argument('--expansion-baseline', type=Path, help='Frozen baseline directory used by expansion.mts')
args = parser.parse_args()
directory = args.directory
assert not (args.report and args.expansion_baseline), 'The expansion produces its own before/after report.'
status = json.loads((directory / 'source-status.json').read_text(encoding='utf8'))
catalog = json.loads((directory / 'catalog.json').read_text(encoding='utf8'))
if args.expansion_baseline:
    expansion = json.loads((directory / 'expansion-results.json').read_text(encoding='utf8'))
    checked = expansion['cutoff']
    ref = Reference(args.expansion_baseline, int(checked[:4]), [directory / 'releases'])
    for phase in expansion['stages']:
        observations = json.loads(gzip.decompress((directory / (phase['stage'] + '.json.gz')).read_bytes()))
        rows = observations['rows']
        groups = observations['comparisons']
        matrix = {(r['countryCode'], r['criterionId']):r['data'] for r in rows}
        assert len(matrix) == expansion['countryCount'] * expansion['matrixCriteria']
        assert sum(bool(data.get('latestObservation')) for data in matrix.values()) == phase['published']
        assert sum(data['value'] is not None for data in matrix.values()) == phase['scoreable']
        assert len(groups) == expansion['auditGroupCount'] + len(expansion['sourceChecks'])
        check_groups(groups, matrix, catalog)
    print(len(expansion['stages']), 'phases and', len(groups), 'groups independently checked')
    cache = json.loads((args.expansion_baseline / 'after.json').read_bytes())
    before_rows = json.loads(gzip.decompress((args.expansion_baseline / 'actual.json.gz').read_bytes()))
else:
    checked = max(date for date in (status['checkedAt'],status['lastAttemptAt']) if date)
    ref = Reference(directory, int(checked[:4]))
    rows = json.loads(gzip.decompress((directory / 'actual.json.gz').read_bytes()))
    cache = json.loads((directory / 'before.json').read_bytes())
    baseline_path = directory / 'before-rows.json.gz'
    before_rows = json.loads(gzip.decompress(baseline_path.read_bytes())) if baseline_path.is_file() else []
year = int(checked[:4])
criteria = {c['id']: (group['id'], c['indexEligible'], c['labelEn']) for group in catalog for c in group['criteria']}
codes = json.loads((ROOT / 'country-data/country-codes.json').read_text())
assert set(criteria) == set(RULES)
before = {(r['countryCode'], r['criterionId']): r['data'] for r in before_rows}
assert {(r['countryCode'], r['criterionId']) for r in rows} == {(code,c) for code in codes for c in criteria}
assert len(rows) == len(codes) * len(criteria)
assert not before or len(before) == len(rows)
issues = []
verified = 0

def check(condition, message):
    if not condition:
        issues.append([code, metric, message])

def same(a, b):
    return a is None and b is None or isinstance(a, (float,int)) and isinstance(b, (float,int)) and math.isclose(a, b, abs_tol=1e-7, rel_tol=1e-11)

def same_score(actual, raw):
    expected = normalized(metric, raw)
    return actual is None if expected is None else actual is not None and abs(actual - expected) <= .000000501

def supported(actual, pool):
    if actual is None:
        return None
    hits = [r for r in pool if r.dataset == actual.get('datasetId') and r.provider == actual.get('provider') and r.year == actual.get('year') and same(r.value, actual.get('value')) and r.qualifier == actual.get('qualifier', '')]
    return hits[0] if hits else None

def fingerprint(source):
    if not source:
        return None
    return {k: source[k] for k in ('datasetId', 'year', 'value', 'unit', 'qualifier') if k in source}

def source_record(actual, pool):
    if not actual:
        return None
    found = supported(actual, pool)
    data = fingerprint(actual)
    data.update(provider=actual['provider'], type=actual.get('observationType'), url=actual.get('url'))
    if found:
        data.update(kind=found.kind, release=found.release)
    return data

ages = {'institutions':3, 'economy':3, 'digital':3, 'health':5, 'basic_services':5, 'education_access':8, 'environment_food':8}
cells = {c: {} for c in codes}
changes = []
warnings = Counter()
for row in rows:
    code, metric, data = row['countryCode'], row['criterionId'], row['data']
    group, index_eligible, _ = criteria[metric]
    pool = ref.rows.get((code, metric), [])
    measured = [r for r in pool if r.kind != 'na']
    canonical = [r for r in measured if r.kind == 'canonical']
    invalid_as_of = max((r.year for r in pool if r.kind == 'na'), default=0)
    fresh = [r for r in canonical if r.year >= max(year - ages[group], invalid_as_of)]
    source = data.get('latestObservation')
    used = next(iter(data['sources']), None)
    context = data.get('contextObservations', [])
    check(bool(measured) == bool(source), 'published observation missing or spurious')
    check(data['maxAgeYears'] == ages[group], 'incorrect freshness window')
    check(not source or source['year'] == max((r.year for r in measured), default=0), 'latest publication year differs')
    samples = ([source] if source else []) + data['sources'] + context
    for c in data['yearCandidates']:
        samples.extend(c['sources'])
    for actual in samples:
        match = supported(actual, measured)
        if not match:
            check(False, 'unconfirmed publication ' + str(fingerprint(actual)))
        else:
            verified += 1
            check(actual['unit'] == RULES[metric][0], 'unit differs from definition')
            check(actual.get('observationType') in ('reported', 'modelled'), 'forecast or missing observation type')
    check(all(supported(v, [r for r in measured if r.kind == 'context']) is not None for v in context), 'context definition')
    expected_years = {r.year for r in fresh} if index_eligible else set()
    check({c['year'] for c in data['yearCandidates']} == expected_years, 'missing or spurious eligible comparison years')
    for c in data['yearCandidates']:
        available = [r for r in fresh if r.year == c['year']]
        priority = min((r.priority for r in available), default=None)
        check(bool(supported(c['sources'][0], [r for r in available if r.priority == priority])), 'year candidate source priority')
        check(same_score(c['value'], c['sources'][0]['value']), 'candidate normalization differs')
    check((data['value'] is not None) == bool(fresh and index_eligible), 'eligible score missing or spurious')
    if fresh:
        newest = max(r.year for r in fresh)
        best_priority = min(r.priority for r in fresh if r.year == newest)
        check(bool(used and supported(used, [r for r in fresh if r.year == newest and r.priority == best_priority])), 'selected latest eligible year or publisher differs')
        if used:
            check(same_score(data['value'], used['value']), 'display score differs')
    else:
        check(data['value'] is None, 'no acceptable statistical observation')
    if not measured:
        check(not used and not context and data['year'] == 0 and data.get('exclusionReason'), 'blank must have explicit reason and no numeric value')
    if source and source.get('qualifier') in ('<','≤'):
        warnings['censoredLatest'] += 1
    if source and source['value'] == 0:
        warnings['zeroLatest'] += 1
    sources_checked = []
    for entry in data['checkedSources']:
        sources_checked.append(next((s['id'] for s in status['sources'] if s['name'] == entry['name'] and s['url'] == entry['url']), entry['url']))
    after = {'availability': data['availability'], 'published': source_record(source, measured),
             'score': data['value'], 'checkedSources': sources_checked}
    if used and (fingerprint(source) != fingerprint(used) or data['value'] is not None):
        after['scoreSource'] = source_record(used, measured)
    if context:
        after['context'] = [source_record(s, measured) for s in context]
    if not index_eligible:
        after['indexRule'] = 'reference_only'
    if data.get('exclusionReason'):
        after['reason'] = data['exclusionReason']
    cells[code][metric] = after
    old = before.get((code, metric))
    if old:
        previous = fingerprint(old.get('latestObservation'))
        if previous != fingerprint(source) or old['value'] != data['value'] or old['availability'] != data['availability'] or [fingerprint(o) for o in old.get('contextObservations', [])] != [fingerprint(o) for o in context]:
            changes.append({'country':code, 'criterion':metric, 'before':previous, 'after':fingerprint(source),
                            'beforeStatus':old['availability'], 'afterStatus':data['availability'],
                            'beforeScore':old['value'], 'afterScore':data['value'],
                            'beforeContext':[fingerprint(o) for o in old.get('contextObservations', [])],
                            'afterContext':[fingerprint(o) for o in context]})

def counts(items):
    return {'published':sum(v['published'] is not None for v in items), 'scoreable':sum(v['score'] is not None for v in items),
            'status':dict(Counter(v['availability'] for v in items))}

all_cells = [v for country in cells.values() for v in country.values()]
summary = counts(all_cells)
summary.update(countries=len(codes), sections=len(catalog), criteria=len(criteria), cells=len(rows), publisherFiles=len(ref.manifest),
               series=len(status['sources']), ready=sum(s['status'] == 'ready' for s in status['sources']),
               rawObservations=sum(map(len, ref.rows.values())), sourceReferencesChecked=verified, mismatches=len(issues),
               missing=len(rows)-summary['published'], latestSignals=dict(warnings),
               empty=[code for code in codes if all(not cell['published'] for cell in cells[code].values())])
if before:
    summary['before'] = {'published':sum(bool(v.get('latestObservation')) for v in before.values()), 'scoreable':sum(v['value'] is not None for v in before.values())}
print(json.dumps(summary, ensure_ascii=True))
(directory / 'discrepancies.json').write_text(json.dumps(issues, ensure_ascii=False, indent=2), encoding='utf8')
if issues:
    for issue in issues[:15]:
        print(ascii(issue))
    raise SystemExit('Investigate all discrepancies before issuing a verified report.')
if args.report:
    out = args.report
    out.mkdir(parents=True, exist_ok=True)
    def save(filename, payload):
        (out / filename).write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf8')
    groups = json.loads((directory/'groups.json').read_text(encoding='utf8'))
    check_groups(groups, {(r['countryCode'],r['criterionId']):r['data'] for r in rows},catalog)
    external = json.loads((directory/'external.json').read_bytes())
    leads = [r for r in external['candidates'] if not cells[r['country']][r['criterion']]['published']]
    save('external.json', {'sources':external['sources'], 'matchedM49':len(external['m49']), 'additionalCatalogCodes':['TW','XK'], 'publishedOutsideConnectedSources':leads})
    for r in leads:
        cells[r['country']][r['criterion']]['externalCandidate'] = r
    names = {code:row['name'] for code,row in external['m49'].items()} | {'TW':'Taiwan','XK':'Kosovo'}
    lines = ['# Покрытие по странам и территориям', '',
             'В каждой колонке указано количество критериев с опубликованным числом. В последней колонке указано количество индивидуальных статистических баллов до подбора общих лет.', '',
             '| Территория | ISO | ' + ' | '.join(g['title'] for g in catalog) + ' | Индивидуальных баллов |',
             '| --- | --- | ' + ' | '.join(['---:']*(len(catalog)+1)) + ' |']
    for code in sorted(codes, key=names.get):
        country = cells[code]
        coverage = [str(sum(bool(country[c['id']]['published']) for c in g['criteria']))+'/'+str(len(g['criteria'])) for g in catalog]
        lines.append('| '+' | '.join([names[code],code,*coverage,str(sum(v['score'] is not None for v in country.values()))+'/28'])+' |')
    (out/'countries.md').write_text('\n'.join(lines)+'\n',encoding='utf8')
    save('summary.json', {'checkedAt':checked, 'beforeCheckedAt':cache.get('checkedAt'), 'summary':summary, 'changes':changes,
                         'criteria':{k:dict(group=v[0], indexEligible=v[1], name=v[2], unit=RULES[k][0]) for k,v in criteria.items()},
                         'bySection':{g['id']:counts([v for c in cells.values() for k,v in c.items() if criteria[k][0] == g['id']]) for g in catalog},
                         'byCountry':{code:counts(list(cells[code].values())) for code in codes}, 'comparisons':groups})
    save('releases.json', {'checkedAt':checked, 'series':status['sources'], 'files':ref.manifest})
    # One line per country and criterion so a text editor can search the whole matrix.
    with (out/'cells.jsonl').open('w', encoding='utf8', newline='\n') as f:
        for code, country in cells.items():
            for metric, value in country.items():
                f.write(json.dumps({'country':code, 'criterion':metric, **value}, ensure_ascii=False, separators=(',', ':')) + '\n')
