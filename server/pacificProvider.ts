import { CRITERION_SOURCES, INDICATORS } from './comparisonIndicators.ts'
import type { OfficialObservation, OfficialProvider } from './officialObservation.ts'

const areas = ['AS', 'CK', 'GU', 'MP', 'NC', 'NF', 'NU', 'PF', 'PN', 'TK', 'WF']
const series: Record<string, { criterion: string; unit: string; age?: string; sex?: string }> = {
  SP_ACS_BSRVH2O: { criterion: 'water', unit: 'PT' }, SP_ACS_BSRVSAN: { criterion: 'sanitation', unit: 'PT' },
  IT_USE_II99: { criterion: 'internet', unit: 'PT' }, IT_NET_BBND: { criterion: 'broadband', unit: 'PER_100_POP' },
  SH_DYN_MORT: { criterion: 'child_mortality', unit: 'PER_1000_LIVE_BIRTHS', age: 'Y0T4' },
  SH_STA_MORT: { criterion: 'maternal_mortality', unit: 'PER_100000_LIVE_BIRTHS', sex: 'F' },
  SH_ACS_DTP3: { criterion: 'immunization', unit: 'PT' }, VC_IHR_PSRC: { criterion: 'crime', unit: 'PER_100000_POP' },
  EG_ACS_ELEC: { criterion: 'electricity', unit: 'PT' }, EG_EGY_CLEAN: { criterion: 'cooking', unit: 'PT' },
}
const decodeXml = (text: string) => text.replace(/&(amp|quot|apos|lt|gt);/g, (_, entity: string) => ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' }[entity]!))
const attributes = (xml: string) => Object.fromEntries([...xml.matchAll(/<generic:Value\s+id="([^"]+)"\s+value="([^"]*)"\s*\/>/g)].map(match => [match[1], decodeXml(match[2])]))

export function parsePacificObservations(xml: string, currentYear: number): OfficialObservation[] {
  if (!xml.includes('<message:GenericData ') || /<!DOCTYPE|<!ENTITY/i.test(xml) || !xml.includes('</message:GenericData>')) throw new Error('SPC: invalid or incomplete SDMX response')
  const observations: OfficialObservation[] = []
  for (const match of xml.matchAll(/<generic:Series>([\s\S]*?)<\/generic:Series>/g)) {
    const key = attributes(match[1].match(/<generic:SeriesKey>(.*?)<\/generic:SeriesKey>/s)?.[1] || '')
    const definition = series[key.SERIES]
    if (!definition || !areas.includes(key.REF_AREA) || key.FREQ !== 'A' || !['N', 'G'].includes(key.REPORTING_TYPE)) continue
    const expected = { SEX: definition.sex || '_T', AGE: definition.age || '_T', URBANISATION: '_T' }
    if (Object.entries(expected).some(([id, value]) => key[id] !== value)) continue
    if (Object.entries(key).some(([id, value]) => !['FREQ', 'REPORTING_TYPE', 'SERIES', 'REF_AREA', ...Object.keys(expected)].includes(id) && value !== '_T')) continue
    const meta = attributes(match[1].split('<generic:Obs>')[0].match(/<generic:Attributes>(.*?)<\/generic:Attributes>/s)?.[1] || '')
    if (meta.UNIT_MEASURE !== definition.unit) continue
    const config = INDICATORS[CRITERION_SOURCES[definition.criterion].keys[0]]
    for (const observation of match[1].matchAll(/<generic:Obs>([\s\S]*?)<\/generic:Obs>/g)) {
      const period = observation[1].match(/<generic:ObsDimension\s+id="TIME_PERIOD"\s+value="([^"]+)"/)?.[1] || ''
      const raw = observation[1].match(/<generic:ObsValue\s+value="([^"]+)"/)?.[1]
      const details = attributes(observation[1])
      if (!/^\d{4}$/.test(period) || Number(period) > currentYear || !raw || !Number.isFinite(Number(raw)) || details.UNIT_MULT !== '0' || ['F', 'N'].includes(details.OBS_STATUS)) continue
      observations.push({
        countryCode: key.REF_AREA, criterionId: definition.criterion, year: Number(period), value: Number(raw),
        name: `${details.SOURCE_DETAIL || 'Pacific Community'} · ${key.SERIES}`, url: 'https://stats.pacificdata.org/', unit: config.unit,
        provider: 'spc', datasetId: key.REPORTING_TYPE === 'G' ? `UNSD:${key.SERIES === 'IT_USE_II99' ? 'IT_USE_ii99' : key.SERIES}` : `SPC:${key.SERIES}:${key.REF_AREA}`,
        indicatorId: key.SERIES, license: 'https://pacificdata.org/terms-use', sourceUpdatedAt: meta.DATA_LAST_UPDATE,
        priority: key.REPORTING_TYPE === 'G' ? 2 : 3, observationType: ['E', 'M', 'CA'].includes(details.NATURE) ? 'modelled' : 'reported',
        compatibility: details.OBS_STATUS === 'U' ? 'context' : 'canonical', definitionNote: details.OBS_COMMENT || undefined,
      })
    }
  }
  return observations
}

export const pacificProvider: OfficialProvider = {
  id: 'spc:pacific-sdg', name: 'Pacific Community · SDG data', countries: areas, criteria: Object.values(series).map(item => item.criterion),
  url: 'https://docs.pacificdata.org/dotstat/api/interface', license: 'https://pacificdata.org/terms-use',
  async fetch(fetcher, currentYear) {
    const flowResponse = await fetcher('https://stats-nsi-stable.pacificdata.org/rest/dataflow/SPC/DF_SDG/latest?references=none', { signal: AbortSignal.timeout(45000) })
    if (!flowResponse.ok) throw new Error(`SPC dataflow metadata: HTTP ${flowResponse.status}`)
    const flow = await flowResponse.text()
    const version = flow.match(/<structure:Dataflow\b[^>]*id="DF_SDG"[^>]*version="([\d.]+)"/)?.[1]
    if (!version) throw new Error('SPC: current SDG dataflow version was not found')
    const key = ['A', '', Object.keys(series).join('+'), areas.join('+'), ...Array(11).fill('')].join('.')
    const response = await fetcher(`https://stats-nsi-stable.pacificdata.org/rest/data/SPC,DF_SDG,${version}/${key}?startPeriod=2000&endPeriod=${currentYear}`, { signal: AbortSignal.timeout(45000), headers: { Accept: 'application/vnd.sdmx.genericdata+xml;version=2.1' } })
    if (!response.ok) throw new Error(`SPC SDMX: HTTP ${response.status}`)
    const xml = await response.text()
    if (xml.length > 20_000_000) throw new Error('SPC SDMX response exceeds limit')
    return parsePacificObservations(xml, currentYear)
  },
}
