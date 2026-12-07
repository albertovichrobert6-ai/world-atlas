import type { CSSProperties } from 'react'
import { getRatingColor } from './comparisonRatingColor'
import type { CountryTotals, ratingCompletion, summarizeUserRatings } from './comparisonModel'
import { CountTooltip } from './CountTooltip'
import { languages, type Language } from './language'
import { translator } from './translate'

type Completion = ReturnType<typeof ratingCompletion>
type RatingSummary = ReturnType<typeof summarizeUserRatings>

const percentages = Object.fromEntries(languages.map(({ code, locale }) => [
  code, new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }),
]))

function percentage(completion: Completion, language: Language) {
  if (!completion.total) return '—'
  const { fraction } = completion
  const format = (value: number) => percentages[language].format(value)
  if (fraction > 0 && fraction < .001) return '<' + format(.001)
  if (fraction < 1 && fraction > .999) return '>' + format(.999)
  return format(fraction)
}

function CompletionSegments({ completion }: { completion: Completion }) {
  const segments = Math.max(1, Math.min(10, completion.total))
  return <span className="compare-completion-track" aria-hidden="true">
    {Array.from({ length: segments }, (_, index) => {
      const progress = Math.max(0, Math.min(1, completion.fraction * segments - index))
      return <span key={index}><i style={{ transform: `scaleX(${progress})` }}/></span>
    })}
  </span>
}

export function RatingCompletion({ completion, language }: {
  completion: Completion; language: Language
}) {
  const text = translator(language)
  const percent = percentage(completion, language)
  const status = completion.status === 'complete' ? text('Завершена', 'Complete')
    : completion.status === 'provisional' ? text('Предварительная', 'Provisional')
      : text('Не оценено', 'Not rated')
  const details = [
    text('Завершённость оценки', 'Rating completion'),
    text('Оценено {0} из {1} критериев', '{0} of {1} criteria rated', completion.rated, completion.total),
    text('Осталось {0}', '{0} remaining', completion.remaining),
    percent,
    status,
  ].join(' · ')

  return <CountTooltip text={details} className="compare-completion">
    <CompletionSegments completion={completion}/>
    <span className="compare-completion-count"><b>{completion.rated}/{completion.total}</b><span>{percent}</span></span>
  </CountTooltip>
}

export function DataCoverage({ completion, inScore, dataBasis, country, language, onOpenCoverage }: {
  completion: Completion; inScore: number; dataBasis: CountryTotals['dataBasis']; country: string; language: Language; onOpenCoverage: () => void
}) {
  const text = translator(language)
  const percent = percentage(completion, language)
  const currentLabel = text('Актуальные данные', 'Current data')
  const inScoreLabel = text('В расчёте', 'In score')
  const count = `${completion.rated}/${completion.total}`
  const basisLabel = dataBasis === 'shared' ? text('Общие критерии', 'Shared criteria')
    : dataBasis === 'available' ? text('Доступные критерии страны', 'Available criteria for this country') : ''
  const details = [currentLabel, count, percent, `${inScoreLabel} ${inScore}`, basisLabel].filter(Boolean).join(' · ')
  return <div className="compare-data-coverage">
    <CountTooltip text={details} className="compare-completion is-data">
      <CompletionSegments completion={completion}/>
      <span className="compare-completion-count"><b>{count}</b><span>{percent}</span></span>
    </CountTooltip>
    <button className="compare-data-in-score" type="button" onClick={onOpenCoverage}
      aria-label={`${inScoreLabel} ${inScore} · ${text('Покрытие данных ', 'Data coverage for ')}${country}`} title={basisLabel || undefined}>
      {inScoreLabel} <b>{inScore}</b>
    </button>
  </div>
}

export function CategoryAverage({ summary, formatted, country, language }: {
  summary: RatingSummary; formatted: string; country: string; language: Language
}) {
  const text = translator(language)
  const count = `${summary.rated}/${summary.total}`
  const label = `${country} · ${text('Средняя оценка раздела', 'Category average')} ${formatted} · ${text('Оценено {0} из {1} критериев', '{0} of {1} criteria rated', summary.rated, summary.total)}`
  const style = {
    '--rating-color': getRatingColor(summary.average),
    '--rating-progress': `${(summary.average ?? 0) * 10}%`,
  } as CSSProperties
  return <span className="compare-category-average" role="img" aria-label={label} title={label} style={style}>
    <b>{formatted}</b>
    <span className="compare-category-track"><i/></span>
    <small>{count}</small>
  </span>
}
