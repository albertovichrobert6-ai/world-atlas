import { useEffect, useRef, useState, type RefObject } from 'react'
import { Check, ChevronDown, ChevronUp, Crosshair, ExternalLink, Plus, Star, Trash2, X } from 'lucide-react'
import type { CountryProfile } from './countryProfile'
import './country-sheet.css'

export type CountryMark = { id?: string; category: string; score: number; note: string; noteHtml?:string; noteTitle?:string; favorite?: boolean }
export default function CountrySheet({ code, name, language, saved, defaultCategory, categories, categoryLabel, sheetRef, onClose, onFocus, onCommit, onFavorite, onRemove, onCompare, renderRating }: {
  code: string; name: string; language: 'ru' | 'en'; saved?: CountryMark; defaultCategory: string; categories: string[]; categoryLabel: (value: string) => string
  sheetRef: RefObject<HTMLElement | null>; onClose: () => void; onFocus: () => void; onCommit: (value: CountryMark) => void; onFavorite: () => void; onRemove: () => void; onCompare: () => void
  renderRating: (score: number, onChange: (value: number) => void) => React.ReactNode
}) {
  const text = (ru: string, en: string) => language === 'ru' ? ru : en
  const [mark, setMark] = useState<CountryMark>(() => saved || { category: defaultCategory, score: 5, note: '', favorite: false })
  const [profile, setProfile] = useState<CountryProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [retry, setRetry] = useState(0)
  const [collapsed, setCollapsed] = useState(false)
  const [sourceOpen, setSourceOpen] = useState(false)
  const lastSavedId = useRef(saved?.id)
  useEffect(() => {
    if (saved) setMark(saved)
    else if (lastSavedId.current) setMark({ category: defaultCategory, score: 5, note: '', favorite: false })
    lastSavedId.current = saved?.id
  }, [saved, defaultCategory])
  useEffect(() => {
    const controller = new AbortController()
    setLoading(true); setProfile(null)
    fetch(`/api/country/${code}?lang=${language}`, { signal: controller.signal }).then(response => {
      if (!response.ok) throw new Error('Profile unavailable')
      return response.json()
    }).then(value => { if (!controller.signal.aborted && value.code === code) setProfile(value) }).catch(() => {}).finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [code, language, retry])
  const update = (patch: Partial<CountryMark>) => {
    const next = { ...mark, ...('note' in patch&&patch.note!==mark.note?{noteHtml:''}:{}), ...patch }
    setMark(next)
    if (saved) onCommit(next)
  }
  const number = (value: number) => value.toLocaleString(language === 'ru' ? 'ru-RU' : 'en-US', { maximumFractionDigits: 1 })
  return <aside ref={sheetRef} className={`country-sheet${collapsed ? ' is-collapsed' : ''}`} aria-label={text('Карточка страны', 'Country details')}>
    <header className="country-sheet-head">
      <img src={`/flags/${code.toLowerCase()}.png`} alt="" width="48" height="32"/>
      <div><small>{text('СТРАНА', 'COUNTRY')}</small><h2>{name}</h2></div>
      <button onClick={() => setCollapsed(value => !value)} aria-expanded={!collapsed} aria-label={collapsed ? text('Развернуть карточку', 'Expand country details') : text('Свернуть карточку', 'Collapse country details')}>{collapsed ? <ChevronUp size={17}/> : <ChevronDown size={17}/>}</button>
      <button onClick={onClose} aria-label={text('Закрыть карточку страны', 'Close country details')}><X size={18}/></button>
    </header>
    {!collapsed && <div className="country-sheet-scroll">
      <div className="country-sheet-actions">
        <button onClick={onFocus}><Crosshair size={14}/>{text('На карте', 'Show country')}</button>
        <button onClick={onCompare}><Plus size={14}/>{text('Сравнить', 'Compare')}</button>
        <button className={mark.favorite ? 'is-favorite' : ''} aria-pressed={Boolean(mark.favorite)} aria-label={text('Избранное', 'Favorite')} onClick={() => saved ? onFavorite() : update({ favorite: !mark.favorite })}><Star size={16} fill={mark.favorite ? 'currentColor' : 'none'}/></button>
      </div>
      <section className="country-sheet-about" aria-busy={loading}>
        {loading ? <div className="country-profile-loading" role="status">{text('Загружаю справку…', 'Loading country facts…')}<i/><i/><i/></div> : <>
          {profile?.summary && <p lang={profile.article?.language}>{profile.summary}</p>}
          <dl className="country-facts">
            {profile?.capitals.length ? <div><dt>{text('Столица', 'Capital')}</dt><dd>{profile.capitals.join(', ')}</dd></div> : null}
            {profile?.population && <div><dt>{text('Население', 'Population')} <small>{profile.population.year}</small></dt><dd>{number(profile.population.value)}</dd></div>}
            {profile?.areaKm2 != null && <div><dt>{text('Площадь', 'Area')}</dt><dd>{number(profile.areaKm2)} {text('км²', 'km²')}</dd></div>}
            {profile?.languages.length ? <div><dt>{text('Офиц. языки', 'Official languages')}</dt><dd>{profile.languages.join(', ')}</dd></div> : null}
            {profile?.currencies.length ? <div><dt>{text('Валюта', 'Currency')}</dt><dd>{profile.currencies.join(', ')}</dd></div> : null}
          </dl>
          {(!profile || profile.partial) && <small className="country-facts-unavailable">{text('Часть справочных данных недоступна.', 'Some country facts are unavailable.')} <button onClick={() => setRetry(value => value + 1)}>{text('Повторить', 'Retry')}</button></small>}
          {(profile?.article || profile?.entityUrl || profile?.population) && <div className="country-sources"><button aria-expanded={sourceOpen} onClick={() => setSourceOpen(value => !value)}>{text('Источники и лицензии', 'Sources and licenses')} <ChevronDown size={11}/></button>{sourceOpen && <div>
            {profile.article && <><a href={profile.article.url} target="_blank" rel="noreferrer">Wikipedia · {profile.article.title} <ExternalLink size={10}/></a><a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0 · {text('сокращённый текст', 'abridged text')}</a></>}
            {profile.entityUrl && <a href={profile.entityUrl} target="_blank" rel="noreferrer">Wikidata · CC0 <ExternalLink size={10}/></a>}
            {profile.population && <a href={profile.population.url} target="_blank" rel="noreferrer">World Bank · {profile.population.year} <ExternalLink size={10}/></a>}
          </div>}</div>}
        </>}
      </section>
      <section className="country-sheet-personal">
        <div className="country-personal-title"><h3>{text('В моём атласе', 'My atlas')}</h3>{saved && <span><Check size={12}/>{text('Сохранено', 'Saved')}</span>}</div>
        <label>{text('Категория', 'Category')}<select value={mark.category} onChange={event => update({ category: event.target.value })}>{categories.map(category => <option key={category} value={category}>{categoryLabel(category)}</option>)}</select></label>
        <div className="country-personal-rating"><span>{text('Моя оценка', 'My rating')}</span>{renderRating(mark.score, score => update({ score }))}</div>
        <label>{text('Заметка', 'Note')}<textarea value={mark.note} placeholder={text('Что для вас важно в этой стране?', 'What matters to you about this country?')} maxLength={5000} onChange={event => update({ note: event.target.value })}/></label>
        {saved ? <button className="country-remove" onClick={onRemove}><Trash2 size={13}/>{text('Убрать из атласа', 'Remove from atlas')}</button> : <button className="country-save" onClick={() => onCommit(mark)}><Plus size={15}/>{text('Добавить в атлас', 'Add to atlas')}</button>}
      </section>
    </div>}
  </aside>
}
