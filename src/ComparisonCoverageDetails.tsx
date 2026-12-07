import { translator } from './translate'
import { type Language } from './language'
import { availabilityLabel } from './comparisonAvailability'
import { groupAverages, minimumRankingCriteria, minimumRankingSections, type CompareCountry, type CompareScore, type ComparisonBasis, type CountryTotals, type CriterionGroup } from './comparisonModel'

export function ComparisonCoverageDetails({ country, groups, scores, total, basis, language }: {
  country: CompareCountry; groups: CriterionGroup[]; scores: CompareScore[]; total: CountryTotals; basis: ComparisonBasis; language: Language
}) {
  const text = translator(language)
  const lookup = new Map(scores.filter(row => row.countryCode === country.code).map(row => [row.criterionId, row.data]))
  const shared = total.dataBasis === 'shared'
  const minimumCriteria = minimumRankingCriteria(total.eligibleCount)
  const minimumSections = minimumRankingSections(total.groupCount)
  return <section className="compare-coverage-details" tabIndex={-1} aria-label={text('Покрытие данных ', 'Data coverage for ') + country.name}>
    <h3>{country.name}</h3>
    <p>{text("Актуальных критериев {0} из {1}. Достаточно заполненных разделов {2} из {3}.", "Current criteria {0} of {1}. Sufficiently covered sections {2} of {3}.", total.scoredCount, total.eligibleCount, total.coveredGroups, total.groupCount)}</p>
    <p>{shared
      ? text('В балле по данным учтено {0} общих критериев.', 'The data score uses {0} shared criteria.', total.indexCount)
      : total.dataBasis === 'available'
        ? text('Предварительный балл рассчитан по доступным данным страны.', 'The provisional score uses the available data for this country.')
        : text('Пригодных актуальных показателей для числового итога пока нет.', 'There are currently no usable current indicators for a numerical total.')}</p>
    {total.warning === 'low-data' && <p>
      {text('Место предварительное из-за покрытия страны.', 'The place is provisional because of country coverage.')}
      {total.scoredCount < minimumCriteria && <> {text('Для официального места нужно не менее {0} актуальных критериев.', 'An official place requires at least {0} current criteria.', minimumCriteria)}</>}
      {total.coveredGroups < minimumSections && <> {text('Нужно не менее {0} разделов, заполненных хотя бы наполовину.', 'At least {0} sections must be at least half covered.', minimumSections)}</>}
    </p>}
    {total.warning === 'low-shared-data' && <p>{text(
      'Место предварительное. В общей базе {0} критериев и {1} разделов. Для официального места нужно не менее {2} критериев и {3} разделов.',
      'The place is provisional. The shared basis has {0} criteria and {1} sections. An official place requires at least {2} criteria and {3} sections.',
      basis.indexCriterionIds.size, basis.coveredGroups, minimumCriteria, minimumSections,
    )}</p>}
    {groups.map(group => {
      const summary = groupAverages(country, group, scores, {})
      if (!summary.eligibleCount) return null
      const missing = group.criteria.filter(criterion => !criterion.personalOnly && criterion.indexEligible !== false && lookup.get(criterion.id)?.value == null)
      const excluded = shared ? group.criteria.filter(criterion => !criterion.personalOnly && criterion.indexEligible !== false && lookup.get(criterion.id)?.value != null && !basis.indexCriterionIds.has(criterion.id)) : []
      return <div key={group.id}>
        <h4>{text(group.title, group.titleEn)}</h4>
        <p>{text('Доступно {0}/{1}. В балле по данным учтено {2}/{1}.', 'Available {0}/{1}. The data score uses {2}/{1}.',
          summary.availableCount, summary.eligibleCount, summary.availableCount - excluded.length)}</p>
        {(missing.length > 0 || excluded.length > 0) && <ul>
          {missing.map(criterion => { const data = lookup.get(criterion.id); return <li key={criterion.id}>{text(criterion.label, criterion.labelEn)} — {availabilityLabel(data?.availability || 'temporarily_unavailable', language)}</li> })}
          {excluded.map(criterion => <li key={criterion.id}>{text(criterion.label, criterion.labelEn)} — {text('исключён из общей базы по покрытию или годам наблюдений', 'excluded from the shared basis because of coverage or observation years')}</li>)}
        </ul>}
      </div>
    })}
  </section>
}
