import { type Language } from './language'
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { lookupCountry, normalizeCountryCode } from './countryCatalog'
import type { RatingReset } from './comparisonEditing'
import { MAX_COMPARISON_COUNTRIES } from './comparisonLimits'
import { migrateComparisonCatalog } from './comparisonMigration'
import { COMPARISON_CATALOG_VERSION, CRITERION_GROUPS, type CompareCountry, type CriterionGroup, type UserScore } from './comparisonModel'
import type { WorkspaceStorage } from './workspaceModel'

export type SavedComparison = { countries: CompareCountry[]; users: Record<string,Record<string,UserScore|number|null>>; trust: number; openGroups: Record<string,boolean>; groups: CriterionGroup[]; catalogVersion:number; ratingResets?:RatingReset[] }
const STORAGE_KEY = 'world-atlas-comparison-v1'
const DEFAULT_OPEN_GROUPS = { institutions:true,economy:true,health:false,education_access:false,digital:false,basic_services:false,environment_food:false }

const PROFILES_KEY = 'world-atlas-comparison-profiles'
type ComparisonProfile = { id: string; name: string; data: SavedComparison }

function readTrustMode(value: number | undefined) {
  if (value === 1 || value === 0.7) return 1
  if (value === 0 || value === 0.3) return 0
  return 0.5
}

function readSavedComparison(storage:WorkspaceStorage): SavedComparison {
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) || 'null') as Partial<SavedComparison> | null
    if (saved && Array.isArray(saved.countries)) {
      if(saved.catalogVersion!==COMPARISON_CATALOG_VERSION&&!storage.getItem(`${STORAGE_KEY}-before-catalog-v2`))storage.setItem(`${STORAGE_KEY}-before-catalog-v2`,JSON.stringify(saved))
      const users: SavedComparison['users'] = {}
      for (const [storedCode, ratings] of Object.entries(saved.users || {})) {
        const code = normalizeCountryCode(storedCode) || storedCode
        users[code] = { ...users[code], ...Object.fromEntries(Object.entries(ratings || {}).filter(([,rating]) => typeof rating === 'number' ? Number.isFinite(rating) && rating >= 0 && rating <= 10 : typeof rating === 'object' && rating !== null)) }
      }
      return migrateComparisonCatalog({
        countries: saved.countries.reduce<CompareCountry[]>((selected,country)=>{
          const code=country&&typeof country.code==='string'?normalizeCountryCode(country.code):''
          if(code&&!selected.some(item=>item.code===code)&&selected.length<MAX_COMPARISON_COUNTRIES)selected.push({...country,code})
          return selected
        },[]),
        users,
        ratingResets:Array.isArray(saved.ratingResets)?saved.ratingResets:undefined,
        trust: readTrustMode(saved.trust==null?undefined:Number(saved.trust)),
        openGroups: { ...DEFAULT_OPEN_GROUPS, ...(saved.openGroups || {}) },
        groups: Array.isArray(saved.groups) ? saved.groups : CRITERION_GROUPS,
        catalogVersion:saved.catalogVersion||0,
      })
    }
  } catch { /* Keep a fresh comparison when local storage is unavailable. */ }
  return { countries:[], users:{}, trust:0.5, openGroups:DEFAULT_OPEN_GROUPS, groups:structuredClone(CRITERION_GROUPS), catalogVersion:COMPARISON_CATALOG_VERSION }
}


export function useWorkspaceComparison(storage: WorkspaceStorage, language: Language) {
  const [standard, setStandard] = useState(() => readSavedComparison(storage))
  const [profiles, setProfiles] = useState<ComparisonProfile[]>(() => {
    try {
      const bank = JSON.parse(storage.getItem(PROFILES_KEY) || 'null')
      if (Array.isArray(bank)) return bank.filter(profile => typeof profile?.id === 'string'
        && typeof profile.name === 'string' && Array.isArray(profile.data?.countries) && Array.isArray(profile.data?.groups))

      type LegacyRating = { value: string | number; note?: string }
      type LegacyProfile = {
        id: string
        name: string
        countries: string[]
        groups: { id: string; name: string; criteria: { id: string; name: string }[] }[]
        ratings: Record<string, LegacyRating>
      }
      const legacy: LegacyProfile[] = JSON.parse(storage.getItem('world-atlas-personal-comparisons') || '[]')
      return legacy.map(space => ({
        id: space.id,
        name: space.name,
        data: {
          countries: space.countries.map(code => ({
            code, name: lookupCountry(code)?.[language] || code, category: '', experience: 'never',
          })),
          groups: space.groups.map(group => ({
            id: group.id,
            title: group.name,
            titleEn: group.name,
            criteria: group.criteria.map(criterion => ({
              id: criterion.id, groupId: group.id, label: criterion.name, labelEn: criterion.name,
              source: 'Только ваша оценка', sourceEn: 'Your rating only', personalOnly: true,
            })),
          })),
          users: Object.fromEntries(space.countries.map(code => [
            code,
            Object.fromEntries(Object.entries(space.ratings)
              .filter(([key]) => key.startsWith(code + ':'))
              .map(([key, rating]) => [
                key.slice(code.length + 1),
                { value: rating.value === '' ? null : Number(rating.value), note: rating.note, updatedAt: '' },
              ])),
          ])),
          trust: 0,
          openGroups: Object.fromEntries(space.groups.map(group => [group.id, true])),
          catalogVersion: COMPARISON_CATALOG_VERSION,
        },
      }))
    } catch { return [] }
  })
  const standardAtLoad = useRef(standard)
  const profilesAtLoad = useRef(profiles)
  const [profileId, setProfileId] = useState('standard')
  const activeProfile = profiles.find(profile => profile.id === profileId)
  const activeProfileId = activeProfile?.id
  const saved = activeProfile?.data ?? standard
  const setSaved: Dispatch<SetStateAction<SavedComparison>> = useCallback(update => {
    if (!activeProfileId) {
      setStandard(update)
      return
    }
    setProfiles(current => current.map(profile => profile.id === activeProfileId
      ? { ...profile, data: typeof update === 'function' ? update(profile.data) : update }
      : profile))
  }, [activeProfileId])

  useEffect(() => {
    if (standard === standardAtLoad.current) return
    try { storage.setItem(STORAGE_KEY, JSON.stringify(standard)) } catch {}
  }, [storage, standard])
  useEffect(() => {
    if (profiles === profilesAtLoad.current) return
    try { storage.setItem(PROFILES_KEY, JSON.stringify(profiles)) } catch {}
  }, [storage, profiles])

  return useMemo(() => ({ saved, setSaved, profiles, setProfiles, profileId, setProfileId }), [saved, setSaved, profiles, profileId])
}

export type WorkspaceComparison = ReturnType<typeof useWorkspaceComparison>
