import { availabilityLabels } from './comparisonAvailability'
import type { DataSource, InternetScore } from './comparisonModel'

type Props = {
  observation?: InternetScore
  sources: DataSource[]
  score: number | null
  language: 'ru' | 'en'
  formatValue: (source: DataSource) => string
  sourceName: (source: DataSource) => string
}

const observationKey = (source: DataSource) => `${source.datasetId || source.indicatorId}:${source.year}:${source.value}`

export function ComparisonObservationDetails({ observation, sources, score, language, formatValue, sourceName }: Props) {
  const text = (ru: string, en: string) => language === 'ru' ? ru : en
  const availability = observation?.availability
  const status = availability && availability !== 'available' ? availabilityLabels[availability][language] : undefined
  const latest = observation?.latestObservation
  const shown = new Set(sources.map(observationKey))
  const differentLatest = latest && !shown.has(observationKey(latest))
  if (differentLatest) shown.add(observationKey(latest))
  const context = (observation?.contextObservations || []).filter(source => !shown.has(observationKey(source)))
  if (!status && !differentLatest && !context.length && !sources.length) return null

  const reasons = {
    outdated: text(`Предельный возраст для этого раздела — ${observation?.maxAgeYears} лет. Опубликованное значение сохранено для справки.`, `This section accepts observations up to ${observation?.maxAgeYears} years old. The published value remains available for reference.`),
    incomparable: observation?.comparisonBasis === 'different-years'
      ? text('Разница годов превышает два года. Критерий исключён из общей базы.', 'Observation years differ by more than two years. This criterion is outside the shared basis.')
      : text('Определение или охват публикации отличаются от критерия.', 'The published definition or population coverage differs from this criterion.'),
    not_applicable: text('Показатель неприменим по данным издателя или отсутствует постоянное население.', 'The publisher marks this indicator not applicable, or the territory has no permanent resident population.'),
    temporarily_unavailable: text('Часть источников не удалось загрузить. Сохранённые публикации продолжают использоваться.', 'Some sources could not be loaded. Successful cached publications remain available.'),
    not_published: text('В проверенных выпусках источников подходящая публикация не найдена.', 'No compatible publication was found in the checked source releases.'),
  }
  const formatDate = (value: string) => Number.isFinite(Date.parse(value))
    ? new Intl.DateTimeFormat(language === 'ru' ? 'ru-RU' : 'en-US', { dateStyle: 'medium' }).format(new Date(value))
    : value
  const describe = (source: DataSource, label: string) => <p key={`${label}:${observationKey(source)}`}>
    <b>{label}</b> {formatValue(source)} · {source.year}<br/>
    <a href={source.url} target="_blank" rel="noreferrer">{sourceName(source)}</a>
    {source.observationType === 'modelled' && <em> · {text('официальная модельная оценка', 'official modelled estimate')}</em>}
    {source.definitionNote && <small>{source.definitionNote}</small>}
    {source.sourceUpdatedAt && <small>{text('Публикация', 'Release')} · {formatDate(source.sourceUpdatedAt)}</small>}
    {source.loadedAt && <small>{text('Загружено', 'Retrieved')} · {formatDate(source.loadedAt)}</small>}
    {source.license && <small>{source.license}</small>}
  </p>

  return <details className="compare-observation-details">
    <summary>{status || text('Данные и источник', 'Data and source')}</summary>
    {availability && availability !== 'available' && <p>{reasons[availability]}</p>}
    {sources.map(source => describe(source, score != null ? text('Использовано', 'Used observation') : text('Опубликовано', 'Published observation')))}
    {differentLatest && describe(latest, text('Последняя публикация', 'Latest publication'))}
    {context.map(source => describe(source, text('Справочно', 'Context')))}
    {Boolean(observation?.checkedSources?.length) && <ul>
      {observation!.checkedSources!.map((source, index) => <li key={`${source.url}:${index}`}>
        <a href={source.url} target="_blank" rel="noreferrer">{source.name}</a>
        {['unavailable', 'loading'].includes(source.status) && ` · ${text('недоступен', 'unavailable')}`}
      </li>)}
    </ul>}
  </details>
}
