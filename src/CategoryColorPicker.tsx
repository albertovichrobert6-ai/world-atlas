import { useLayoutEffect, useRef } from 'react'

export function CategoryColorPicker({ color, label, onPreview, onCommit }: {
  color: string
  label: string
  onPreview: (color: string | null) => void
  onCommit: (color: string) => void
}) {
  const input = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    if (input.current) input.current.value = color
  }, [color])

  useLayoutEffect(() => {
    const element = input.current
    if (!element) return
    // The browser previews each input event and commits when the chooser closes.
    const commit = () => {
      if (element.value !== color.toLowerCase()) onCommit(element.value)
      onPreview(null)
    }
    element.addEventListener('change', commit)
    return () => element.removeEventListener('change', commit)
  }, [color, onCommit, onPreview])

  return <input ref={input} className="legend-color-picker" type="color" aria-label={label} defaultValue={color}
    onInput={event => {
      const next = event.currentTarget.value
      onPreview(next === color.toLowerCase() ? null : next)
    }}
    onBlur={() => onPreview(null)}/>
}
