import type { Language } from './language'
import messages from './translations.json'

type AddedLanguage = Exclude<Language, 'ru' | 'en'>
const translations: Record<string, Partial<Record<AddedLanguage, string>>> = messages

export function translate(language: Language, ru: string, en: string, ...values: (number | string | undefined)[]) {
  const message = language === 'ru' ? ru : language === 'en' ? en : translations[en]?.[language] ?? en
  return values.length ? message.replace(/\{(\d+)\}/g, (token, index) => String(values[Number(index)] ?? token)) : message
}

export const translator = (language: Language) => (ru: string, en: string, ...values: (number | string | undefined)[]) =>
  translate(language, ru, en, ...values)
