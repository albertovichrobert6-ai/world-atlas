import type { Language } from './language'
import { translate } from './translate'

export type DataAvailability = 'available' | 'outdated' | 'not_published' | 'not_applicable' | 'temporarily_unavailable' | 'incomparable'

export const availabilityLabels: Record<DataAvailability, { ru: string; en: string }> = {
  available: { ru: 'Доступно', en: 'Available' },
  outdated: { ru: 'Устаревшее наблюдение', en: 'Outdated observation' },
  not_published: { ru: 'Публикация не найдена', en: 'No publication found' },
  not_applicable: { ru: 'Неприменимо', en: 'Not applicable' },
  temporarily_unavailable: { ru: 'Источник временно недоступен', en: 'Source temporarily unavailable' },
  incomparable: { ru: 'Несопоставимые данные', en: 'Incomparable data' },
}

export function availabilityLabel(status: DataAvailability, language: Language) {
  const { ru, en } = availabilityLabels[status]
  return translate(language, ru, en)
}

export function criterionMaxAge(groupId: string) {
  if (['institutions', 'economy', 'digital'].includes(groupId)) return 3
  if (['health', 'basic_services'].includes(groupId)) return 5
  return 8
}
