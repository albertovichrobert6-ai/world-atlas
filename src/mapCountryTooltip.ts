import { translate } from './translate'
import { type Language } from './language'
import type { Point } from 'maplibre-gl'
import { countryArea, countryAreaLabel, formatCountryArea } from './countryArea'
import { lookupCountry } from './countryCatalog'
import './map-country-tooltip.css'

export function createMapCountryTooltip(container: HTMLElement, getLanguage: () => Language) {
  const node = document.createElement('div')
  node.className = 'map-country-tooltip'
  node.role = 'tooltip'
  node.hidden = true
  const name = document.createElement('strong')
  const areaText = document.createElement('span')
  node.append(name, areaText)
  container.append(node)
  let currentCode = ''
  let timer: number | undefined
  let point: Point | undefined
  let width = 0, height = 0

  function position() {
    if (!point || node.hidden) return
    const left = Math.max(4, Math.min(point.x + 13, container.clientWidth - width - 6))
    const top = Math.max(4, point.y + height + 19 > container.clientHeight ? point.y - height - 10 : point.y + 16)
    node.style.transform = `translate(${left}px, ${top}px)`
  }

  function clear() {
    window.clearTimeout(timer)
    currentCode = ''
    point = undefined
    node.hidden = true
  }

  function showAfterHover(code: string, nextPoint: Point) {
    if (code === currentCode) {
      point = nextPoint
      position()
      return
    }
    clear()
    if (!code) return
    currentCode = code
    point = nextPoint
    timer = window.setTimeout(() => {
      const language = getLanguage()
      const country = lookupCountry(code)
      if (!country) return
      const area = countryArea(code)
      name.textContent = country[language]
      const value = formatCountryArea(area, language)
      areaText.textContent = area ? `${countryAreaLabel(area, language)} · ${value}` : value
      node.dataset.countryCode = code
      node.hidden = false
      width = node.offsetWidth
      height = node.offsetHeight
      position()
    }, 300)
  }

  return {
    clear,
    showAfterHover,
    remove() { clear(); node.remove() },
  }
}
