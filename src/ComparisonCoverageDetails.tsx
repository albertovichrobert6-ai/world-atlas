import { translator } from './translate'
import { type Language } from './language'
import { availabilityLabel } from './comparisonAvailability'
import { groupAverages, type CompareCountry, type CompareScore, type CountryTotals, type CriterionGroup } from './comparisonModel'

export function ComparisonCoverageDetails({ country, groupId, groups, scores, total, commonIds, language }: {
  country: CompareCountry; groupId?: string; groups: CriterionGroup[]; scores: CompareScore[]; total: CountryTotals; commonIds: ReadonlySet<string>; language: Language
}) {
  const text = translator(language)
  const lookup = new Map(scores.filter(row => row.countryCode === country.code).map(row => [row.criterionId, row.data]))
  return <section className="compare-coverage-details" aria-label={text('Покрытие данных ', 'Data coverage for ') + country.name}>
    <h3>{country.name}</h3>
    <p>{text("Актуальных критериев {0} из {1}. Достаточно заполненных разделов {2} из {3}.", "Current criteria {0} of {1}. Sufficiently covered sections {2} of {3}.", total.scoredCount, total.eligibleCount, total.coveredGroups, total.groupCount)}</p>
    <p>{total.dataBasis === 'shared'
      ? text("В итог включено {0} общих критериев.", "{0} shared criteria contribute to the total.", total.indexCount)
      : total.dataBasis === 'available'
        ? text('Предварительная оценка использует доступные актуальные критерии этой страны. Для официального места требуется минимум 60% расчётных критериев и 75% разделов с заполнением хотя бы наполовину. Общая база участников должна проходить тот же порог.', 'The preliminary score uses this country’s available current criteria. An official place requires at least 60% of scoring criteria and 75% of sections covered at least halfway. Participants’ shared basis must meet the same threshold.')
        : total.userTotal != null ? text('Показан результат ваших личных оценок.', 'The result shows your personal ratings.') : text('Пригодных актуальных показателей для числового итога пока нет.', 'There are currently no usable current indicators for a numerical total.')}</p>
    {groups.filter(group => !groupId || group.id === groupId).map(group => {
      const summary = groupAverages(country, group, scores, {}, total.rankEligible ? commonIds : undefined)
      const missing = group.criteria.filter(criterion => !criterion.personalOnly && criterion.indexEligible !== false && lookup.get(criterion.id)?.value == null)
      const excluded = group.criteria.filter(criterion => !criterion.personalOnly && criterion.indexEligible !== false && lookup.get(criterion.id)?.value != null && total.rankEligible && !commonIds.has(criterion.id))
      return <div key={group.id}>
        <h4>{text(group.title, group.titleEn)}</h4>
        <p>{text("Доступно {0}/{1}. В оценке категории учтено {2}/{3}.", "Available {0}/{1}. Section score uses {2}/{3}.", summary.availableCount, summary.eligibleCount, summary.dataCount, summary.eligibleCount)}</p>
        {(missing.length > 0 || excluded.length > 0) && <ul>
          {missing.map(criterion => { const data = lookup.get(criterion.id); return <li key={criterion.id}>{text(criterion.label, criterion.labelEn)} — {availabilityLabel(data?.availability || 'temporarily_unavailable', language)}</li> })}
          {excluded.map(criterion => <li key={criterion.id}>{text(criterion.label, criterion.labelEn)} — {text('исключён из общей базы по покрытию или годам наблюдений', 'excluded from the shared basis because of coverage or observation years')}</li>)}
        </ul>}
      </div>
    })}
  </section>
}
