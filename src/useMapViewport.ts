import { useLayoutEffect, type RefObject } from 'react'
import type { Map as AtlasMap, PaddingOptions } from 'maplibre-gl'

// Observe actual animated geometry rather than the dock's target height.
export function useMapViewport(map: AtlasMap | null, mapNode: RefObject<HTMLDivElement | null>, dock: RefObject<HTMLDivElement | null>, sheet: RefObject<HTMLElement | null>, sheetOpen: boolean) {
  useLayoutEffect(() => {
    const node = mapNode.current, dockNode = dock.current
    if (!node || !dockNode) return
    let frame = 0, width = 0, height = 0, lastPadding = ''
    const update = () => {
      frame = 0
      const dockHeight = dockNode.getBoundingClientRect().height
      node.parentElement?.style.setProperty('--map-dock-height', `${dockHeight}px`)
      if (!map) return
      const bounds = node.getBoundingClientRect()
      // A maximized dock temporarily leaves no map viewport. Keep the camera
      // and canvas intact until a visible map area is available again.
      if (bounds.width <= 0 || bounds.height <= 0) return
      if (width !== bounds.width || height !== bounds.height) { width = bounds.width; height = bounds.height; map.resize({ atlasViewportResize: true }) }
      const padding: PaddingOptions = { top: Math.min(84, height * .22), right: 24, bottom: 24, left: Math.min(80, width * .18) }
      const panel = sheet.current?.getBoundingClientRect()
      if (sheetOpen && panel) {
        // The card can float anywhere on the map. Its x position must not be
        // treated as a left sidebar width, or resizing it far to the right
        // unexpectedly shifts the map by hundreds of pixels.
        if (width > 700) padding.left = Math.min(panel.width + 36, width * .58)
        else padding.bottom = Math.min(bounds.bottom - panel.top + 12, height * .62)
      }
      const key = JSON.stringify(padding)
      if (key !== lastPadding) { lastPadding = key; map.jumpTo({ padding }, { atlasViewportResize: true }) }
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    const observer = new ResizeObserver(schedule)
    observer.observe(node); observer.observe(dockNode)
    if (sheet.current) observer.observe(sheet.current)
    window.addEventListener('resize', schedule)
    schedule()
    return () => { observer.disconnect(); window.removeEventListener('resize', schedule); cancelAnimationFrame(frame) }
  }, [map, mapNode, dock, sheet, sheetOpen])
}
