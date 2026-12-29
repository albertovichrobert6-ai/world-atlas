import { createRoot } from 'react-dom/client'
import { setWorkerUrl } from 'maplibre-gl'
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import './styles.css'
import './atlas-control-motion.css'
import WorkspaceApp from './WorkspaceApp'

setWorkerUrl(mapWorkerUrl)
createRoot(document.getElementById('root')!).render(<WorkspaceApp />)
