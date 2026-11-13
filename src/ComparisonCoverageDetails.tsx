import { availabilityLabels } from './comparisonAvailability'
import { groupAverages, type CompareCountry, type CompareScore, type CountryTotals, type CriterionGroup } from './comparisonModel'

export function ComparisonCoverageDetails({ country, groupId, groups, scores, total, commonIds, language }: {
  country: CompareCountry; groupId?: string; groups: CriterionGroup[]; scores: CompareScore[]; total: CountryTotals; commonIds: ReadonlySet<string>; language: 'ru' | 'en'
}) {
  const text = (ru: string, en: string) => language === 'ru' ? ru : en
  const lookup = new Map(scores.filter(row => row.countryCode === country.code).map(row => [row.criterionId, row.data]))
  return <section className="compare-coverage-details" aria-label={text('Покрытие данных ', 'Data coverage for ') + country.name}>
    <h3>{country.name}</h3>
    <p>{text(`Актуальных критериев ${total.scoredCount} из ${total.eligibleCount}. Достаточно заполненных разделов ${total.coveredGroups} из ${total.groupCount}.`, `Current criteria ${total.scoredCount} of ${total.eligibleCount}. Sufficiently covered sections ${total.coveredGroups} of ${total.groupCount}.`)}</p>
    <p>{total.dataBasis === 'shared'
      ? text(`В итог включено ${total.indexCount} общих критериев.`, `${total.indexCount} shared criteria contribute to the total.`)
      : total.dataBasis === 'available'
        ? text('Предварительная оценка использует доступные актуальные критерии этой страны. Для места требуется минимум 60% расчётных критериев и 75% разделов с заполнением хотя бы наполовину. Общая база участников должна проходить тот же порог.', 'The preliminary score uses this country’s available current criteria. A place requires at least 60% of scoring criteria and 75% of sections covered at least halfway. Participants’ shared basis must meet the same threshold.')
        : total.userTotal != null ? text('Показан результат ваших личных оценок.', 'The result shows your personal ratings.') : text('Пригодных актуальных показателей для числового итога пока нет.', 'There are currently no usable current indicators for a numerical total.')}</p>
    {groups.filter(group => !groupId || group.id === groupId).map(group => {
      const summary = groupAverages(country, group, scores, {}, total.rankEligible ? commonIds : undefined)
      const missing = group.criteria.filter(criterion => !criterion.personalOnly && criterion.indexEligible !== false && lookup.get(criterion.id)?.value == null)
      const excluded = group.criteria.filter(criterion => !criterion.personalOnly && criterion.indexEligible !== false && lookup.get(criterion.id)?.value != null && total.rankEligible && !commonIds.has(criterion.id))
      return <div key={group.id}>
        <h4>{language === 'ru' ? group.title : group.titleEn}</h4>
        <p>{text(`Доступно ${summary.availableCount}/${summary.eligibleCount}. В оценке категории учтено ${summary.dataCount}/${summary.eligibleCount}.`, `Available ${summary.availableCount}/${summary.eligibleCount}. Section score uses ${summary.dataCount}/${summary.eligibleCount}.`)}</p>
        {(missing.length > 0 || excluded.length > 0) && <ul>
          {missing.map(criterion => { const data = lookup.get(criterion.id); return <li key={criterion.id}>{language === 'ru' ? criterion.label : criterion.labelEn} — {availabilityLabels[data?.availability || 'temporarily_unavailable'][language]}</li> })}
          {excluded.map(criterion => <li key={criterion.id}>{language === 'ru' ? criterion.label : criterion.labelEn} — {text('исключён из общей базы по покрытию или годам наблюдений', 'excluded from the shared basis because of coverage or observation years')}</li>)}
        </ul>}
      </div>
    })}
  </section>
}
