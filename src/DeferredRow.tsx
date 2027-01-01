import { useLayoutEffect, useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'

const pending = new WeakMap<Element, () => void>()
let observer: IntersectionObserver | undefined

// Keep the row and its accessible label in the document. Mount expensive controls
// once, ahead of scrolling, and retain their focus and edits when scrolled away.
type Props = Omit<ComponentPropsWithoutRef<'div'>, 'children'> & {
  eager: boolean
  children: (ready: boolean) => ReactNode
}

export function DeferredRow({eager, children, ...props}: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(eager || typeof IntersectionObserver === 'undefined')
  useLayoutEffect(() => {
    if (seen) return
    if (eager) { setSeen(true); return }
    const row = ref.current!
    observer ??= new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) pending.get(entry.target)?.()
      }
    }, {scrollMargin: '320px 0px'})
    pending.set(row, () => setSeen(true))
    observer.observe(row)
    return () => {
      observer?.unobserve(row)
      pending.delete(row)
    }
  }, [seen, eager])
  const reveal = seen ? undefined : () => setSeen(true)
  return <div {...props} ref={ref} onFocusCapture={reveal} onPointerEnter={reveal}>
    {children(seen || eager)}
  </div>
}
