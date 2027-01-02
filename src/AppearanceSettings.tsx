import type { CSSProperties } from 'react'
import { Paintbrush, Check } from 'lucide-react'
import { appearancePresets, colorFields, contrast, resolvePalette, type Appearance, type AppearancePreset, type Palette } from './appearance'
import type { Language } from './language'
import { translator } from './translate'
import './appearance.css'

type Props = {
  appearance?: Appearance
  dark: boolean
  draft: Palette | null
  onPreview: (palette: Palette | null) => void
  onSave: (appearance: Appearance) => void
  onClose: () => void
  language: Language
}

export default function AppearanceSettings({ appearance, dark, draft, onPreview, onSave, onClose, language }: Props) {
  const t = translator(language)
  const selected = appearance?.selected ?? (dark ? 'dark' : 'light')
  const presetNames = { dark: t('Тёмная', 'Dark'), light: t('Светлая', 'Light'), ocean: t('Океан', 'Ocean'), sand: t('Песок', 'Sand') }
  const labels = {
    background: t('Фон приложения', 'App background'),
    panel: t('Панели', 'Panels'),
    surface: t('Поля и кнопки', 'Fields and buttons'),
    text: t('Текст', 'Text'),
    accent: t('Акцент', 'Accent'),
    border: t('Границы', 'Borders'),
  }
  function choose(preset: AppearancePreset | 'custom') {
    onPreview(null)
    onSave({ selected: preset, custom: appearance?.custom })
  }
  const surfaces = draft ? [draft.background, draft.panel, draft.surface] : []
  const textContrast = (text: string) => Math.min(...surfaces.map(color => contrast(text, color)))
  const suggestedText = textContrast('#ffffff') > textContrast('#000000') ? '#ffffff' : '#000000'
  return <details className="appearance-settings" onToggle={event => {
    if (!event.currentTarget.open) onClose()
  }}>
    <summary><Paintbrush size={15} aria-hidden="true"/>{t('Оформление', 'Appearance')}</summary>
    <div className="appearance-presets" aria-label={t('Готовые темы', 'Preset themes')}>
      {(Object.keys(appearancePresets) as AppearancePreset[]).map(id => {
        const palette = appearancePresets[id]
        const active = !draft && selected === id
        return <button key={id} type="button" aria-pressed={active} onClick={() => choose(id)}>
          <span className="appearance-swatch" aria-hidden="true" style={{
            '--swatch-panel': palette.panel, '--swatch-surface': palette.surface, '--swatch-accent': palette.accent,
          } as CSSProperties}/>
          <span>{presetNames[id]}</span>{active && <Check size={14} aria-hidden="true"/>}
        </button>
      })}
    </div>
    <div className="appearance-custom">
      {appearance?.custom && <button type="button" aria-pressed={!draft && selected === 'custom'} onClick={() => choose('custom')}>
        {t('Моя тема', 'My theme')}
      </button>}
      {!draft && <button type="button" onClick={() => onPreview({ ...(resolvePalette(appearance) ?? appearancePresets[dark ? 'dark' : 'light']) })}>
        {t('Настроить цвета', 'Customize colors')}
      </button>}
    </div>
    {draft && <div className="appearance-editor">
      {colorFields.map(field => <label key={field}>
        <span>{labels[field]}</span>
        <span className="appearance-color">
          <code>{draft[field].toUpperCase()}</code>
          <input type="color" aria-label={labels[field]} value={draft[field]} onChange={event => onPreview({ ...draft, [field]: event.target.value })}/>
        </span>
      </label>)}
      {textContrast(draft.text) < 4.5 && <div className="appearance-warning" role="status">
        <p>{t('Текст может плохо читаться на выбранном фоне.', 'Text may be hard to read on the selected background.')}</p>
        {textContrast(suggestedText) > textContrast(draft.text) && <button type="button" onClick={() => onPreview({ ...draft, text: suggestedText })}>
          {t('Повысить контраст', 'Improve contrast')}
        </button>}
      </div>}
      <div className="appearance-editor-actions">
        <button type="button" className="appearance-save" onClick={() => { onSave({ selected: 'custom', custom: draft }); onPreview(null) }}>
          {t('Сохранить тему', 'Save theme')}
        </button>
        <button type="button" onClick={() => onPreview(null)}>{t('Отменить', 'Cancel')}</button>
        <button type="button" onClick={() => onPreview({ ...appearancePresets[selected === 'custom' ? (dark ? 'dark' : 'light') : selected] })}>
          {t('Сбросить цвета', 'Reset colors')}
        </button>
      </div>
    </div>}
  </details>
}
