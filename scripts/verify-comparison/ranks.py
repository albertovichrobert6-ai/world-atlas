"""Recalculate the shared basis, section means and ranks from verified annual values."""
from math import ceil, isclose
from statistics import mean

def check_groups(groups, snapshots, catalog):
    sections = [{r['id'] for r in g['criteria'] if r['indexEligible']} for g in catalog]
    eligible = set.union(*sections)
    def covered(metrics):
        return [s & metrics for s in sections if len(s & metrics) >= ceil(len(s)/2)]
    def enough(metrics):
        return len(metrics) >= ceil(.6*len(eligible)) and len(covered(metrics)) >= ceil(.75*len(sections))
    for group in groups:
        countries = group['selected']
        years = {code:{k:{v['year']:v['value'] for v in snapshots[code,k]['yearCandidates']} for k in eligible} for code in countries}
        latest = {code:{k:max(y) for k,y in metrics.items() if y} for code,metrics in years.items()}
        participants = [code for code in countries if enough(set(latest[code]))]
        common = set()
        for k in eligible:
            if not participants or not all(k in latest[c] for c in participants):
                continue
            newest = max(latest[c][k] for c in participants)
            shared = set.intersection(*(set(years[c][k]) for c in participants))
            if shared and max(shared) >= newest-3:
                for c in participants:
                    latest[c][k] = max(shared)
            dates = [latest[c][k] for c in participants]
            if max(dates)-min(dates) <= 2:
                common.add(k)
        accepted = set().union(*covered(common))
        if 'indexCriteria' in group:
            assert set(group['participants']) == set(participants), (countries,'participants')
            assert set(group['indexCriteria']) == accepted, (countries,'shared criteria')
            assert group['coveredGroups'] == len(covered(common)), (countries,'section coverage')
            assert group['sufficient'] == enough(accepted), (countries,'shared basis')
        ranked, limited_shared, limited, totals = {}, {}, {}, {}
        for c in countries:
            official = c in participants and enough(accepted)
            metrics = accepted if official else set(latest[c])
            means = [mean(years[c][k][latest[c][k]] for k in s & metrics) for s in sections if s & metrics]
            totals[c] = mean(means) if means else None
            if official:
                ranked[c] = totals[c]
            elif means:
                pool = limited_shared if c in participants else limited
                pool[c] = totals[c]
        def place(pool, code):
            return 1+sum(v > pool[code] for v in pool.values()) if code in pool else None
        numeric = {c:v for c,v in totals.items() if v is not None}
        for row in group['data']:
            c = row['code']
            assert (totals[c] is None and row['dataTotal'] is None) or isclose(totals[c],row['dataTotal'],abs_tol=1e-10), (countries,c,'total')
            assert row['rank'] == place(ranked,c) and row['inclusiveRank'] == place(numeric,c), (countries,c,'rank')
            expected = None
            if c in limited_shared:
                expected = len(ranked)+place(limited_shared,c)
            elif c in limited:
                expected = len(ranked)+len(limited_shared)+place(limited,c)
            assert row['provisionalRank'] == expected, (countries,c,'provisional rank')
            if 'inScore' in row:
                used = len(accepted) if c in ranked else len(latest[c])
                assert row['inScore'] == used, (countries,c,'in-score count')
