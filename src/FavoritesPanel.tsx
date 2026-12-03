import { translator } from './translate'
import { type Language } from './language'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { Flag, Search, Star, X } from 'lucide-react'
import type { Place } from './App'
import { CompareIcon } from './CompareIcon'
import { favoriteDate, savedPlaceRating } from './favoritePlaces'
import { FlagImage } from './FlagImage'
import './favorites.css'

type Props = {
  places: Place[]
  categories: string[]
  language: Language
  getLabel: (place: Place) => string
  getCountryCode: (place: Place) => string
  getCategoryLabel: (category: string) => string
  getCategoryColor: (category: string) => string
  comparedCodes: ReadonlySet<string>
  onToggleCompare: (place: Place, code: string) => void
  onChangeCategory: (id: string, category: string) => boolean
  onRemove: (id: string) => boolean
}

type Sort = 'recent' | 'oldest' | 'name' | 'rating' | 'lowest-rating' | 'atlas'
type FavoriteItem = { place: Place; code: string; name: string; rating: number | null; date: number }
const accent = (color: string) => ({ '--favorite-accent': color } as CSSProperties)

function FavoriteFlag({ code }: { code: string }) {
  return code
    ? <FlagImage className="favorites-flag" code={code} alt="" loading="lazy" hideTooltip/>
    : <span className="flag-thumbnail favorites-flag favorites-flag-fallback"><Flag size={16} aria-hidden="true"/></span>
}

export function FavoritesPanel({
  places, categories, language, getLabel, getCountryCode, getCategoryLabel, getCategoryColor,
  comparedCodes, onToggleCompare, onChangeCategory, onRemove,
}: Props) {
  const [filter, setFilter] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [sort, setSort] = useState<Sort>('recent')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const selectionButton = useRef<HTMLButtonElement>(null)
  const detail = useRef<HTMLElement>(null)
  const detailId = useId()
  const text = translator(language)
  const ratingFormat = new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 2 })
  const categoryColor = (value: string) => value ? getCategoryColor(value) : 'var(--muted)'

  const activeCategory = filter !== null && categories.includes(filter) ? filter : null
  const query = search.trim().toLocaleLowerCase(language)
  const counts = new Map<string, number>()
  const visible: FavoriteItem[] = []
  for (const place of places) {
    const code = getCountryCode(place)
    counts.set(place.category, (counts.get(place.category) ?? 0) + 1)
    if (activeCategory !== null && place.category !== activeCategory) continue
    const name = getLabel(place)
    if (query && !name.toLocaleLowerCase(language).includes(query)) continue
    visible.push({ place, code, name, rating: savedPlaceRating(place), date: favoriteDate(place) })
  }
  const byName = (a: FavoriteItem, b: FavoriteItem) => a.name.localeCompare(b.name, language)
  visible.sort((a,b) => {
    if (sort === 'rating') return (b.rating ?? -1) - (a.rating ?? -1) || byName(a,b)
    if (sort === 'lowest-rating') return (a.rating ?? Infinity) - (b.rating ?? Infinity) || byName(a,b)
    if (sort === 'recent') return b.date - a.date || byName(a,b)
    if (sort === 'oldest') {
      const oldestFirst = (item: FavoriteItem) => Number.isFinite(item.date) ? item.date : Infinity
      return oldestFirst(a) - oldestFirst(b) || byName(a,b)
    }
    return sort === 'name' ? byName(a,b) : 0
  })
  const selected = visible.find(item => item.place.id === selectedId)
  const shownSelection = selected?.place.id
  const inCompare = Boolean(selected?.code && comparedCodes.has(selected.code))
  useEffect(() => {
    if (shownSelection) detail.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [shownSelection])

  function chooseFilter(value: string | null) {
    setFilter(value)
    setSelectedId(null)
  }

  function closeDetails(restoreFocus = true) {
    if (restoreFocus) selectionButton.current?.focus()
    setSelectedId(null)
  }

  const filters = [
    { category: null, label: text('Всё избранное','All favorites'), count: places.length, color: 'var(--favorites-mint)' },
    ...categories.map(category => ({ category, label: getCategoryLabel(category), count: counts.get(category) ?? 0, color: categoryColor(category) })),
  ]

  return <section className="favorites-panel" aria-label={text('Избранное','Favorites')} onKeyDown={event=>{
    if (event.key === 'Escape' && selected && event.target !== searchInput.current) {
      event.stopPropagation()
      closeDetails()
    }
  }}>
    <header className="favorites-toolbar">
      <div className="favorites-filters" role="group" aria-label={text('Фильтр по категории','Filter by category')}>
        {filters.map(({ category, label, count, color })=><button key={category ?? ''} className="favorites-filter" type="button" style={accent(color)}
          aria-pressed={activeCategory === category} onClick={()=>chooseFilter(category)}>
          {category!==null&&<Star size={13} fill="currentColor" aria-hidden="true"/>}<span>{label}</span><small>{count}</small>
        </button>)}
      </div>
      <div className="favorites-toolbar-controls">
        <label className="favorites-search">
          <Search size={15} aria-hidden="true"/>
          <input ref={searchInput} type="search" value={search} placeholder={text('Найти страну…','Find a country…')} aria-label={text('Поиск в избранном','Search favorites')}
            onChange={event=>{setSearch(event.target.value);setSelectedId(null)}}/>
        </label>
        <select value={activeCategory===null ? sort : `category:${activeCategory}`} aria-label={text('Сортировка и категория','Sort and category')} onChange={event=>{
          const value = event.target.value
          if (value.startsWith('category:')) {
            chooseFilter(value.slice('category:'.length))
          } else {
            setSort(value as Sort)
            if (activeCategory!==null) chooseFilter(null)
          }
        }}>
          <optgroup label={text('Сортировка','Sort')}>
            <option value="recent">{text('Недавно добавленные','Recently added')}</option>
            <option value="oldest">{text('Сначала старые','Oldest first')}</option>
            <option value="name">{text('По алфавиту','Name A–Z')}</option>
            <option value="rating">{text('Сначала высокие оценки','Highest rating')}</option>
            <option value="lowest-rating">{text('Сначала низкие оценки','Lowest rating')}</option>
            <option value="atlas">{text('Порядок атласа','Atlas order')}</option>
          </optgroup>
          {categories.length>0&&<optgroup label={text('Категории','Categories')}>
            {categories.map(category=><option key={category} value={`category:${category}`}>{getCategoryLabel(category)}</option>)}
          </optgroup>}
        </select>
      </div>
    </header>
    <div className="favorites-collection">
      {visible.map(({ place, code, name, rating })=>{
        const expanded = place.id === shownSelection
        return <button key={place.id} ref={expanded ? selectionButton : undefined} type="button" className="favorites-country"
          aria-expanded={expanded} aria-controls={expanded ? detailId : undefined} style={accent(categoryColor(place.category))}
          onClick={()=>setSelectedId(expanded ? null : place.id)}>
          <FavoriteFlag code={code}/>
          <span className="favorites-name">{name}</span>
          <span className="favorites-rating" title={getCategoryLabel(place.category)}>
            <Star size={11} fill="currentColor" aria-hidden="true"/>
            {rating === null ? <span aria-label={text('Без оценки','Not rated')}>—</span> : <span>{ratingFormat.format(rating)}</span>}
          </span>
        </button>
      })}
      {!visible.length&&<div className="favorites-empty" role="status">
        <Star size={26} aria-hidden="true"/>
        <span>{query ? text('Совпадений нет','No matching favorites') : text('Здесь пока нет избранных стран','No favorites here yet')}</span>
      </div>}
    </div>
    {selected&&<section className="favorites-detail" id={detailId} key={shownSelection} ref={detail} aria-label={selected.name}>
      <FavoriteFlag code={selected.code}/>
      <div className="favorites-detail-info">
        <div className="favorites-detail-name">{selected.name} · {selected.rating === null
          ? <span aria-label={text('Без оценки','Not rated')}>—</span>
          : `${ratingFormat.format(selected.rating)}/10`}</div>
        <div className="favorites-detail-category" style={accent(categoryColor(selected.place.category))}>
          <Star size={10} fill="currentColor" aria-hidden="true"/>{getCategoryLabel(selected.place.category)}
        </div>
      </div>
      <div className="favorites-actions">
        <button type="button" className="favorites-action" aria-pressed={inCompare} disabled={!selected.code}
          title={selected.code ? undefined : text('Страна не определена','Country not identified')} onClick={()=>onToggleCompare(selected.place,selected.code)}>
          <CompareIcon size={15}/>{text('Сравнить','Compare')}
        </button>
        <button type="button" className="favorites-action favorites-remove" onClick={()=>{
          if (onRemove(selected.place.id)) {
            closeDetails(false)
            searchInput.current?.focus()
          }
        }}><Star size={15} aria-hidden="true"/>{text('Убрать','Remove')}</button>
        <button type="button" className="favorites-close" aria-label={text('Закрыть панель страны','Close country actions')}
          onClick={()=>closeDetails()}><X size={17} aria-hidden="true"/></button>
      </div>
      <div className="favorites-palette" role="group" aria-label={text('Перенести в категорию','Move to category')}>
        <span>{text('Перенести в','Move to')}</span>
        {categories.map(category=>{
          const label = getCategoryLabel(category)
          return <button key={category} type="button" title={label} aria-label={label} aria-pressed={selected.place.category===category}
            style={accent(categoryColor(category))} onClick={()=>{
              if (selected.place.category !== category && onChangeCategory(selected.place.id,category) && activeCategory !== null) setFilter(category)
            }}><Star size={17} fill="currentColor" aria-hidden="true"/></button>
        })}
      </div>
    </section>}
  </section>
}
