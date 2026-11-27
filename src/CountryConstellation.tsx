import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Map as AtlasMap } from 'maplibre-gl'
import { forceLink, forceSimulation, select, zoom, zoomIdentity, type Simulation, type SimulationLinkDatum, type SimulationNodeDatum, type ZoomTransform } from 'd3'
import { Globe2, Settings2, Star, X } from 'lucide-react'
import type { Place } from './App'
import { drawNoteIcon } from './NoteIcon'
import { ChartsIcon } from './ChartsIcon'
import { GlobeGridIcon } from './GlobeGridIcon'
import { CountTooltip } from './CountTooltip'
import { useWorkspace } from './WorkspaceContext'
import { readWorkspaceJson, type WorkspaceStorage } from './workspaceModel'
import { hasPlaceNote, noteExcerpt, NOTE_COLOR } from './countryNotes'
import { flagCircleCrop, flagCircleFit, flagThumbnailLayout, loadFlagImage } from './flagAssets'
import { constellationArrival, constellationEntrance, constellationEntrancePlan, constellationEntrancePoint, CONSTELLATION_ARRIVAL_DURATION, CONSTELLATION_ENTRANCE_DURATION } from './constellationEntrance'
import { reconcileConstellation } from './constellationReconcile'
import { placeConstellationCaptions } from './constellationLabels'
import { boundConstellationPointer, constrainConstellationCamera, easeConstellationCamera } from './constellationCamera'
import { constellationCenters, constellationEdges, constellationForce, constellationStartPosition, graphPhase, resizeConstellation, type ConstellationFootprint } from './constellationPhysics'

type AtlasGraphNode = SimulationNodeDatum & { id:string; place:Place; radius:number; pulse?:number; out?:number; bornAt?:number; arrivalAt?:number; layoutCategory:string; entranceParentId?:string; entranceOrigin?:{x:number;y:number} }
type AtlasGraphLink = SimulationLinkDatum<AtlasGraphNode> & { category:string }
type RenderedNode = ReturnType<typeof constellationEntrance> & { x: number; y: number; r: number }
type Departure = { node: AtlasGraphNode; visual: RenderedNode; startedAt: number }
type RenderLink = { source: string; target: string; category: string }
type AtlasGraphSettings = { size:number; dist:number; gap:number; rep:number; cross:number; opening:boolean; motion:boolean }
const defaultAtlasGraphSettings:AtlasGraphSettings={size:7,dist:64,gap:14,rep:120,cross:900,opening:true,motion:true}
const DEFAULT_ATLAS_GRAPH_SCALE=.45
const MIN_ATLAS_GRAPH_SCALE=.05
const MIN_STAGE_HEIGHT = 26
const savedOrders = new WeakMap<Map<string, { x: number; y: number }>, Map<string, string[]>>()
function loadAtlasGraphSettings(storage:WorkspaceStorage):AtlasGraphSettings{
  try{
    const raw=JSON.parse(storage.getItem('world-atlas-graph-settings')||'{}')
    if(!raw||typeof raw!=='object')return defaultAtlasGraphSettings
    const value=(key:Exclude<keyof AtlasGraphSettings,'opening'|'motion'>,min:number,max:number)=>typeof raw[key]==='number'&&Number.isFinite(raw[key])?Math.max(min,Math.min(max,raw[key])):defaultAtlasGraphSettings[key]
    return {size:value('size',3,16),dist:value('dist',16,320),gap:value('gap',0,90),rep:value('rep',0,800),cross:value('cross',0,3000),
      opening:typeof raw.opening==='boolean'?raw.opening:defaultAtlasGraphSettings.opening,
      motion:typeof raw.motion==='boolean'?raw.motion:defaultAtlasGraphSettings.motion}
  }catch{return defaultAtlasGraphSettings}
}

export default function CountryConstellation({ places, categories, categoryCounts, categoryColors, layoutPositions, language, visitedCount, favoriteCount, avgScore, selectionMode, selectedIds, onSelectionChange, onSelect, onToggleFavorite, onOpenNote, map, colorForCategory, placeDisplayName, countryFlagCode }: { places: Place[]; categories:string[]; categoryCounts:Record<string,number>; categoryColors?:Record<string,string>; layoutPositions:Map<string,{x:number;y:number}>; language: 'ru' | 'en'; visitedCount:number; favoriteCount:number; avgScore:string; selectionMode:boolean; selectedIds:string[]; onSelectionChange:(ids:string[])=>void; onSelect: (place: Place) => void; onToggleFavorite:(id:string)=>void; onOpenNote:(place:Place)=>void; map:AtlasMap|null; colorForCategory:(category:string,colors?:Record<string,string>)=>string; placeDisplayName:(place:Place,language:'ru'|'en')=>string; countryFlagCode:(name:string)=>string }) {
  const {storage}=useWorkspace()
  const canvasRef=useRef<HTMLCanvasElement>(null)
  const stageRef=useRef<HTMLDivElement>(null)
  const railRef=useRef<HTMLDivElement>(null)
  const simulationRef=useRef<Simulation<AtlasGraphNode,AtlasGraphLink>|null>(null)
  const graphNodesRef=useRef<AtlasGraphNode[]>([])
  const lastGraphFrame = useRef<{ nodes: Map<AtlasGraphNode, RenderedNode>; links: RenderLink[] }>({ nodes: new Map(), links: [] })
  const departuresRef = useRef(new Map<string, Departure>())
  const departureLinksRef = useRef(new Map<string, RenderLink>())
  const [hasVisibleNodes, setHasVisibleNodes] = useState(places.length > 0)
  const ringOrdersRef=useRef(savedOrders.get(layoutPositions) ?? new Map<string,string[]>())
  const stageSizeRef=useRef<{width:number;height:number}|null>(null)
  const [initialCamera]=useState(()=>{
    const camera=readWorkspaceJson<{k:number;x:number;y:number}|null>(storage,'world-atlas-graph-camera',null)
    if(!camera||![camera.k,camera.x,camera.y].every(Number.isFinite)||camera.k<MIN_ATLAS_GRAPH_SCALE||camera.k>4)return zoomIdentity.scale(DEFAULT_ATLAS_GRAPH_SCALE)
    // A heavily zoomed-out saved view makes crowded captions overlap on reload.
    // Keep the user's current zoom when returning from another tab.
    if(!savedOrders.has(layoutPositions)&&places.length>64&&camera.k<DEFAULT_ATLAS_GRAPH_SCALE*.75)return zoomIdentity.scale(DEFAULT_ATLAS_GRAPH_SCALE)
    return zoomIdentity.translate(camera.x,camera.y).scale(camera.k)
  })
  const transformRef=useRef<ZoomTransform>(initialCamera)
  const hoveredRef=useRef<AtlasGraphNode|null>(null)
  const drawRef=useRef<()=>void>(()=>{})
  const mapMoveRef=useRef<()=>void>(()=>{})
  const lastMapMotionRef=useRef(-Infinity)
  const callbacksRef=useRef({onSelect,onToggleFavorite,onSelectionChange,onOpenNote})
  const flagImagesRef=useRef<Record<string,HTMLImageElement>>({})
  const clickTimerRef=useRef<number|null>(null)
  const draggedNodeRef=useRef<AtlasGraphNode|null>(null)
  const favoritePendingRef=useRef(new Set<string>())
  const pointerDragRef=useRef<{pointerId:number;nodeId:string;offsetX:number;offsetY:number;startX:number;startY:number;moved:boolean}|null>(null)
  const selectionModeRef=useRef(selectionMode)
  const selectedIdsRef=useRef(selectedIds)
  const graphSelectionRef=useRef<{pointerId:number;startX:number;startY:number;x:number;y:number;shift:boolean;moved:boolean}|null>(null)
  const languageRef=useRef(language)
  languageRef.current=language
  selectionModeRef.current=selectionMode
  selectedIdsRef.current=selectedIds
  const graphStructureKey=useMemo(() => JSON.stringify(places.map(place=>[place.id,place.name,place.country,place.category])), [places])
  const [settingsOpen,setSettingsOpen]=useState(false)
  const [graphSettings,setGraphSettings]=useState<AtlasGraphSettings>(()=>loadAtlasGraphSettings(storage))
  const categoryDisplayName=(category:string)=>language==='ru'?(category==='Свои'?'Свои места':category):({'Хочу переехать':'Move here','Рассматриваю':'Considering','Отпало':'Not interested','Был':'Visited','Свои':'Custom'} as Record<string,string>)[category]||category
  useEffect(()=>{try{storage.setItem('world-atlas-graph-settings',JSON.stringify(graphSettings))}catch{}},[graphSettings])
  const updateGraphSettings=(patch:Partial<AtlasGraphSettings>)=>setGraphSettings(current=>{const next={...current,...patch};try{storage.setItem('world-atlas-graph-settings',JSON.stringify(next))}catch{}return next})
  const stageTop=stageRef.current?.getBoundingClientRect().top??window.innerHeight
  const settingsTop=Math.max(12,Math.min(stageTop,window.innerHeight-220))
  const settingsMaxHeight=Math.max(120,Math.min(520,window.innerHeight-settingsTop-12))
  useEffect(()=>{callbacksRef.current={onSelect,onToggleFavorite,onSelectionChange,onOpenNote}},[onSelect,onToggleFavorite,onSelectionChange,onOpenNote])
  useEffect(() => {
    if (!map) return
    const onMove = (event: object) => {
      if ('atlasViewportResize' in event || stageRef.current?.closest('.dock-maximized')) return
      lastMapMotionRef.current = performance.now()
      mapMoveRef.current()
    }
    map.on('move', onMove)
    return () => { map.off('move', onMove) }
  }, [map])
  useEffect(()=>{drawRef.current()},[selectedIds,selectionMode,language])
  useEffect(()=>{if(canvasRef.current)canvasRef.current.style.cursor=selectionMode?'crosshair':'default'},[selectionMode])
  useEffect(()=>{
    const latestPlaces=new Map(places.map(place=>[place.id,place]))
    graphNodesRef.current.forEach(node=>{const place=latestPlaces.get(node.id);if(place)node.place=place})
    drawRef.current()
  },[places])

  useEffect(()=>{
    const canvas=canvasRef.current,stage=stageRef.current
    if(!canvas||!stage)return
    const context=canvas.getContext('2d')
    if(!context)return
    const lastSize=stageSizeRef.current
    let width=stage.clientWidth>=100?stage.clientWidth:lastSize?.width??100
    let height=stage.clientHeight>=MIN_STAGE_HEIGHT?stage.clientHeight:lastSize?.height??80
    let dpr=window.devicePixelRatio||1
    const previous=new Map(graphNodesRef.current.map(node=>[node.id,node]))
    simulationRef.current?.stop()
    const liveIds = new Set(places.map(place => place.id))
    const departures = departuresRef.current
    const departureLinks = departureLinksRef.current
    const changedAt = performance.now()
    const hadDepartures = departures.size > 0
    // Keep the last painted positions for the fade, outside the layout and hit testing.
    for (const [id, departure] of departures) {
      if (!graphSettings.opening || liveIds.has(id) || changedAt - departure.startedAt >= CONSTELLATION_ARRIVAL_DURATION) {
        departures.delete(id)
      }
    }
    if (graphSettings.opening) {
      for (const [node, visual] of lastGraphFrame.current.nodes) {
        if (!liveIds.has(node.id) && visual.opacity > 0) {
          departures.set(node.id, { node, visual, startedAt: Infinity })
        }
      }
      for (const link of lastGraphFrame.current.links) {
        if (departures.has(link.source) || departures.has(link.target)) {
          const key = JSON.stringify([link.source, link.target].sort())
          departureLinks.set(key, link)
        }
      }
    } else departureLinks.clear()
    setHasVisibleNodes(liveIds.size > 0 || departures.size > 0)
    if (hoveredRef.current && !liveIds.has(hoveredRef.current.id)) {
      hoveredRef.current = null
      canvas.title = ''
    }
    const groupSizes = new Map<string, number>()
    for (const place of places) groupSizes.set(place.category, (groupSizes.get(place.category) ?? 0) + 1)
    const activeCategories=[...groupSizes.keys()].sort()
    const restoredCamera=constrainConstellationCamera(transformRef.current,width,height,DEFAULT_ATLAS_GRAPH_SCALE)
    transformRef.current=zoomIdentity.translate(restoredCamera.x,restoredCamera.y).scale(restoredCamera.k)
    let targetCamera=transformRef.current
    let overlay:ConstellationFootprint|undefined
    const layoutView=(w=width,h=height)=>({width:w,height:h,k:DEFAULT_ATLAS_GRAPH_SCALE,x:0,y:0,overlay})
    const opening=!previous.size && !layoutPositions.size && !hadDepartures
    let categoryCenters=constellationCenters(activeCategories,width,height,groupSizes)
    const categoryIndexes=new Map<string,number>()
    const arrivals=new Set<string>()
    let nodes:AtlasGraphNode[]=places.map(place=>{
      const old=previous.get(place.id)
      const arriving=(previous.size>0||hadDepartures)&&(!old||old.layoutCategory!==place.category)
      if(arriving)arrivals.add(place.id)
      const saved=layoutPositions.get(place.id)
      const groupIndex=categoryIndexes.get(place.category)||0
      categoryIndexes.set(place.category,groupIndex+1)
      const groupCount=groupSizes.get(place.category)!
      const center=categoryCenters.get(place.category)??{x:width*.5,y:height*.5,width,height}
      const {x,y}=constellationStartPosition(place.id,groupIndex,groupCount,place.category,center,Math.max(40,graphSettings.dist*DEFAULT_ATLAS_GRAPH_SCALE))
      const seedX=(saved?saved.x*width:x)/DEFAULT_ATLAS_GRAPH_SCALE
      const seedY=(saved?saved.y*height:y)/DEFAULT_ATLAS_GRAPH_SCALE
      return {
        id:place.id,place,layoutCategory:place.category,radius:graphSettings.size,
        pulse:old?.pulse??0,out:old?.out??0,
        x:old?.x??seedX,
        y:old?.y??seedY,
        vx:arriving?0:old?.vx??0,vy:arriving?0:old?.vy??0,
        bornAt:arriving?-Infinity:old?.bornAt??(opening?Infinity:-Infinity),
        arrivalAt:arriving?Infinity:old?.arrivalAt,
        entranceParentId:arriving?undefined:old?.entranceParentId,
      }
    })
    const links:AtlasGraphLink[]=[]
    const ambientMotion=graphSettings.motion

    const density=()=>Math.max(.65,Math.min(1,Math.sqrt(Math.max(1,width*height)/Math.max(1,nodes.length*4300))))
    const flagCodes = new Map(nodes.map(node => [node.id, countryFlagCode(node.place.country || node.place.name)]))
    const pendingFlags = [...new Set(flagCodes.values())].filter(code => code && !flagImagesRef.current[code])
    let nextFlag = 0
    let pendingImages = 0
    type Caption = {key:string;lines:string[];width:number;font:number;lineHeight:number;texture?:HTMLCanvasElement;ratio?:number}
    const labels=new Map<string,Caption>()
    const labelInfo=(node:AtlasGraphNode):Caption=>{
      const font=11*density(),cachedLabel=labels.get(node.id)
      if(cachedLabel?.key===`${languageRef.current}:${font}`)return cachedLabel
      const label=placeDisplayName(node.place,languageRef.current)
      const key=`${languageRef.current}:${font}`,cached=labels.get(node.id)
      if(cached?.key===key)return cached
      context.font=`${font}px system-ui, sans-serif`
      const max=118*density(),lines:string[]=[]
      let line=''
      for(const word of label.split(/\s+/)){
        if(line&&context.measureText(`${line} ${word}`).width>max){lines.push(line);line=word}else line=line?`${line} ${word}`:word
      }
      if(line)lines.push(line)
      if(lines.length>2)lines.splice(1,lines.length-1,lines.slice(1).join(' '))
      for(let i=0;i<lines.length;i++){
        let value=lines[i]
        if(context.measureText(value).width>max){while(value.length&&context.measureText(value+'\u2026').width>max)value=value.slice(0,-1);lines[i]=value+'\u2026'}
      }
      const result={key,lines,width:Math.max(0,...lines.map(value=>context.measureText(value).width)),font,lineHeight:font*1.25}
      labels.set(node.id,result);return result
    }
    function captionTexture(label: Caption) {
      const ratio = Math.min(2, dpr)
      if (label.texture && label.ratio === ratio) return label.texture
      const texture = document.createElement('canvas')
      texture.width = Math.ceil((label.width+4)*ratio)
      texture.height = Math.ceil((label.lines.length*label.lineHeight+4)*ratio)
      const paint = texture.getContext('2d')!
      paint.scale(ratio,ratio)
      paint.font = `${label.font}px system-ui, sans-serif`
      paint.textAlign = 'center'
      paint.textBaseline = 'top'
      paint.lineWidth = 3
      paint.strokeStyle = '#10151be6'
      paint.fillStyle = '#edf1f3'
      const x = (label.width + 4) / 2
      label.lines.forEach((line,index)=>{
        const y = 2 + index*label.lineHeight
        paint.strokeText(line,x,y)
        paint.fillText(line,x,y)
      })
      label.texture = texture
      label.ratio = ratio
      return texture
    }
    const footprint=(node:AtlasGraphNode)=>{
      const r=node.radius*DEFAULT_ATLAS_GRAPH_SCALE,label=labelInfo(node)
      const half=Math.max(r+(hasPlaceNote(node.place)?12:2),label.width/2+2)
      const top=node.place.favorite?Math.max(r+2,r*.82+6):r+2
      return {left:-half,right:half,top:-top,bottom:r+5+(label.lines.length-1)*label.lineHeight+label.font+2}
    }
    if(previous.size&&lastSize&&(lastSize.width!==width||lastSize.height!==height)){
      resizeConstellation(nodes,layoutView(lastSize.width,lastSize.height),layoutView())
    }
    nodes=reconcileConstellation(nodes,ringOrdersRef.current,arrivals,layoutView(),footprint)
    links.push(...constellationEdges(nodes))
    graphNodesRef.current=nodes
    if(draggedNodeRef.current&&(!liveIds.has(draggedNodeRef.current.id)||arrivals.has(draggedNodeRef.current.id)))draggedNodeRef.current=null
    const physics=constellationForce<AtlasGraphNode,AtlasGraphLink>(nodes,graphSettings,layoutView,()=>draggedNodeRef.current,footprint,!ambientMotion)
    let graphFrame: number | null = null
    let mapTimer = 0
    let overGraph = stage.matches(':hover')
    let stageVisible = false
    let previousFrameAt = 0
    let accumulated = 0
    let renderMix = 1
    let simpleUntil = 0
    let releasedPull: { anchor: AtlasGraphNode; neighbours: readonly AtlasGraphNode[]; at: number } | undefined
    let warmupTicks = opening && nodes.length ? 15 : 0
    if (!warmupTicks) physics.settled()
    let animateUntil = performance.now() + (arrivals.size ? 620 : 380)
    const previousPositions = new Map<string, {x: number; y: number}>()
    const scheduleFrame = () => {
      if (!stageVisible || document.hidden || graphFrame !== null) return
      const waiting = 125 - (performance.now() - lastMapMotionRef.current)
      if (waiting > 0 && !departures.size && !overGraph && !draggedNodeRef.current && !panning && !graphSelectionRef.current) {
        if (!mapTimer) mapTimer = window.setTimeout(() => { mapTimer = 0; scheduleFrame() }, waiting)
        return
      }
      graphFrame = requestAnimationFrame(frame)
    }
    mapMoveRef.current = () => {
      if (overGraph || draggedNodeRef.current || panning || graphSelectionRef.current) return
      if (graphFrame !== null) cancelAnimationFrame(graphFrame)
      graphFrame = null
      previousFrameAt = 0
      accumulated = 0
      scheduleFrame()
    }
    const frame = (now: number) => {
      graphFrame = null
      if (!stageVisible || document.hidden) { previousFrameAt = 0; return }
      const current = transformRef.current
      const active = Boolean(draggedNodeRef.current)
      const interacting = active || panning || Math.abs(targetCamera.k - current.k) > .0001 ||
        Math.hypot(targetCamera.x - current.x, targetCamera.y - current.y) > .06
      const responsive = overGraph || interacting || departures.size > 0 || now < animateUntil
      if (!responsive && !warmupTicks && previousFrameAt && now - previousFrameAt < 29) {
        if (ambientMotion) scheduleFrame()
        return
      }
      const elapsed = previousFrameAt ? Math.min(66, now - previousFrameAt) : 1000 / 30
      previousFrameAt = now
      advanceCamera()
      const step = active ? 1000 / 40 : 1000 / 30
      if (warmupTicks) {
        const deadline = performance.now() + 4
        do { simulation.tick(); warmupTicks-- } while (warmupTicks && performance.now() < deadline)
        if (!warmupTicks) { physics.rebase(); physics.settled(); startPendingEntrance() }
      } else {
        accumulated += elapsed
        if (accumulated >= step) {
          previousPositions.clear()
          for (const node of nodes) previousPositions.set(node.id, {x: node.x ?? 0, y: node.y ?? 0})
          simulation.tick()
          if (physics.untangle(links)) linkForce.links(links)
          accumulated %= step
        }
        renderMix = responsive ? accumulated / step : 1
      }
      if (interacting) simpleUntil = now + 300
      const started = performance.now()
      draw()
      while (nextFlag < pendingFlags.length && pendingImages < 10) {
        const code = pendingFlags[nextFlag++]
        pendingImages++
        flagImagesRef.current[code] = loadFlagImage(code, () => {
          pendingImages--
          drawRef.current()
        })
      }
      if (performance.now() - started > 12) simpleUntil = now + 300
      if (departures.size || (nodes.length && (warmupTicks || interacting || now < animateUntil || ambientMotion))) scheduleFrame()
    }
    const requestDraw = () => scheduleFrame()
    const animateFavoriteChange = requestDraw
    const changeFavorite=(node:AtlasGraphNode,favorite:boolean)=>{
      if(Boolean(node.place.favorite)===favorite||favoritePendingRef.current.has(node.id))return
      favoritePendingRef.current.add(node.id)
      if(favorite)node.pulse=1;else node.out=1
      animateUntil = performance.now() + 650
      animateFavoriteChange()
      callbacksRef.current.onToggleFavorite(node.id)
      window.setTimeout(()=>favoritePendingRef.current.delete(node.id),350)
    }
    const toggleFavoriteManually=(node:AtlasGraphNode)=>{
      changeFavorite(node,!node.place.favorite)
    }
    const linkForce=forceLink<AtlasGraphNode,AtlasGraphLink>(links).id(node=>node.id).distance(link=>{
      const source=link.source as AtlasGraphNode,target=link.target as AtlasGraphNode
      const labelSpacing=Math.max(labelInfo(source).width,labelInfo(target).width)/DEFAULT_ATLAS_GRAPH_SCALE
      return Math.max(graphSettings.dist,(source.radius+target.radius)+graphSettings.gap,labelSpacing*.82)
    }).strength(.013)
    let cameraTickAt=performance.now(),panning=false
    const advanceCamera=()=>{
      const current=transformRef.current
      if(current===targetCamera){cameraTickAt=performance.now();return}
      const now=performance.now(),elapsed=now-cameraTickAt
      const camera=easeConstellationCamera(current,targetCamera,elapsed)
      cameraTickAt=now
      transformRef.current=camera.k===targetCamera.k&&camera.x===targetCamera.x&&camera.y===targetCamera.y
        ? targetCamera : zoomIdentity.translate(camera.x,camera.y).scale(camera.k)
    }
    const simulation=forceSimulation<AtlasGraphNode>(nodes)
      .force('link',linkForce)
      .force('layout',physics.force)
      .velocityDecay(.32)
      .alpha(previous.size>0 ? .14 : .45)
      .alphaTarget(.14)
      .alphaDecay(.035)
      .stop()
    // Settle a few ticks before revealing the graph while leaving room for map rendering.
    simulation.restart = () => { scheduleFrame(); return simulation }
    simulationRef.current=simulation
    const startPendingEntrance=()=>{
      if(!nodes.some(node=>node.bornAt===Infinity))return
      const openingAt=performance.now()
      const plan=constellationEntrancePlan(nodes.map(node=>node.id),links.map(link=>({source:(link.source as AtlasGraphNode).id,target:(link.target as AtlasGraphNode).id})))
      nodes.forEach(node=>{
        if(node.bornAt!==Infinity)return
        const step=plan.get(node.id)!
        node.bornAt=openingAt+step.delay
        node.entranceParentId=step.parentId
        if (graphSettings.opening) animateUntil=Math.max(animateUntil,node.bornAt+CONSTELLATION_ENTRANCE_DURATION)
      })
    }

    const nodesById=new Map(nodes.map(node=>[node.id,node]))
    let lastRendered = new Map<AtlasGraphNode, RenderedNode>()
    const renderedNode=(node:AtlasGraphNode,now:number,cache:Map<AtlasGraphNode, RenderedNode>):RenderedNode=>{
      const cached = cache.get(node)
      if (cached) return cached
      // The opening animation and the idle drift have independent controls.
      const entrance=constellationEntrance(now,node.bornAt??-Infinity,!graphSettings.opening)
      const previous = previousPositions.get(node.id)
      const mix = node.fx != null || !previous ? 1 : renderMix
      const target = {
        x: previous ? previous.x + ((node.x ?? 0) - previous.x) * mix : node.x ?? 0,
        y: previous ? previous.y + ((node.y ?? 0) - previous.y) * mix : node.y ?? 0,
      }
      let result: RenderedNode
      if(entrance.progress===1 || node.fx != null){
        // Start the local fade on its first visible frame.
        if(node.arrivalAt===Infinity&&stageVisible)node.arrivalAt=now
        const opacity=node.arrivalAt==null?1:constellationArrival(now,node.arrivalAt,!graphSettings.opening)
        result = {...entrance,opacity:entrance.opacity*opacity,labelOpacity:entrance.labelOpacity*opacity,...target,r:node.radius}
      } else {
        const parent=node.entranceParentId?nodesById.get(node.entranceParentId):undefined
        const center=categoryCenters.get(node.layoutCategory)
        const origin=parent&&parent.layoutCategory===node.layoutCategory?renderedNode(parent,now,cache)
          :{x:(center?.x??width/2)/DEFAULT_ATLAS_GRAPH_SCALE,y:(center?.y??height/2)/DEFAULT_ATLAS_GRAPH_SCALE}
        result = {...entrance,...constellationEntrancePoint(target,origin,entrance.spread),r:node.radius}
      }
      cache.set(node,result)
      return result
    }

    const hitAt=(screenX:number,screenY:number)=>{
      const transform=transformRef.current
      let nearest:{node:AtlasGraphNode;isNote:boolean;distance:number}|null=null
      for(const node of nodes){
        const p=lastRendered.get(node)
        if(!p || p.progress<.46 || p.opacity<.65)continue
        const x=transform.applyX(p.x),y=transform.applyY(p.y),radius=p.r*transform.k
        const circleDistance=Math.hypot(x-screenX,y-screenY)
        if(circleDistance<radius+6&&(!nearest||circleDistance<nearest.distance))nearest={node,isNote:false,distance:circleDistance}
        if(hasPlaceNote(node.place)){
          const badgeDistance=Math.hypot(x-radius*.85-4-screenX,y+radius*.7-screenY)
          if(badgeDistance<4&&(!nearest||badgeDistance<nearest.distance))nearest={node,isNote:true,distance:badgeDistance}
        }
      }
      return nearest
    }
    const nodeAt=(screenX:number,screenY:number)=>hitAt(screenX,screenY)?.node??null
    const sprites = new Map<string, HTMLCanvasElement>()
    const flagSprite = (code: string, decorated: boolean) => {
      const image = flagImagesRef.current[code]
      const loaded = !!image?.complete && image.naturalWidth > 0
      const key = `${code}:${decorated}:${loaded ? image.src : ''}`
      const cached = sprites.get(key)
      if (cached) return cached
      const sprite = document.createElement('canvas')
      sprite.width = sprite.height = 128
      const paint = sprite.getContext('2d')!
      paint.beginPath(); paint.arc(64,64,64,0,Math.PI*2); paint.clip()
      paint.fillStyle = '#25323a'; paint.fillRect(0,0,128,128)
      if (loaded && flagThumbnailLayout(code) === 'whole') {
        const fit = flagCircleFit(image.naturalWidth,image.naturalHeight,128)
        paint.drawImage(image,fit.x,fit.y,fit.width,fit.height)
      } else if (loaded) {
        const crop = flagCircleCrop(code,image.naturalWidth,image.naturalHeight)
        paint.drawImage(image,crop.x,crop.y,crop.width,crop.height,0,0,128,128)
      } else {
        paint.fillStyle='#edf1f3';paint.font='48px system-ui';paint.textAlign='center';paint.textBaseline='middle';paint.fillText(code,64,64)
      }
      if (decorated) {
        const shine=paint.createRadialGradient(42,38,0,64,64,93)
        shine.addColorStop(0,'rgba(255,255,255,.28)');shine.addColorStop(.65,'rgba(255,255,255,0)');shine.addColorStop(1,'rgba(0,0,0,.38)')
        paint.fillStyle=shine;paint.fillRect(0,0,128,128)
      }
      sprites.set(key,sprite)
      return sprite
    }
    const draw=()=>{
      if(!context)return
      context.setTransform(dpr,0,0,dpr,0,0)
      context.imageSmoothingEnabled=true;context.imageSmoothingQuality='high'
      context.clearRect(0,0,width,height)
      const transform=transformRef.current,hovered=hoveredRef.current,activeNode=draggedNodeRef.current??hovered,activeCategory=activeNode?.place.category
      const now=performance.now()
      const rendered=new Map<AtlasGraphNode, RenderedNode>()
      for (const node of nodes) renderedNode(node, now, rendered)
      lastRendered = departures.size ? new Map(rendered) : rendered
      const paintedNodes = departures.size ? [...nodes] : nodes
      const wasDeparting = departures.size > 0
      for (const [id, departure] of departures) {
        // Start on the first painted frame, as with a newly added bubble.
        if (departure.startedAt === Infinity) departure.startedAt = now
        const { node, visual, startedAt } = departure
        const fade = 1 - constellationArrival(now, startedAt)
        if (fade <= 0) {
          departures.delete(id)
          continue
        }
        rendered.set(node, { ...visual, opacity: visual.opacity * fade, labelOpacity: visual.labelOpacity * fade })
        paintedNodes.push(node)
      }
      if (wasDeparting && !departures.size) setHasVisibleNodes(nodes.length > 0)
      const captionPositions=placeConstellationCaptions(paintedNodes.flatMap(node=>{
        const p=rendered.get(node)!
        const x=transform.applyX(p.x),y=transform.applyY(p.y),radius=p.r*transform.k
        if(p.labelOpacity<=.01 || x+radius<0 || x-radius>width || y+radius<0 || y-radius>height)return []
        const label=labelInfo(node)
        return [{id:node.id,x,y,radius,width:label.width,height:label.lines.length*label.lineHeight}]
      }),width,height)
      context.save();context.translate(transform.x,transform.y);context.scale(transform.k,transform.k)
      const drawLink = (category: string, a: RenderedNode, b: RenderedNode) => {
        const active=Boolean(activeCategory&&category===activeCategory)
        const dragging = Boolean(draggedNodeRef.current)
        context.globalAlpha=(dragging ? active ? .42 : .17 : active ? .95 : activeCategory ? .25 : .62)*Math.min(a.opacity,b.opacity)
        if (context.globalAlpha < .015) return
        context.strokeStyle=colorForCategory(category,categoryColors)
        context.lineWidth=(active&&!dragging?1.45:.8)/transform.k
        context.beginPath();context.moveTo(a.x,a.y);context.lineTo(b.x,b.y);context.stroke()
      }
      for (const link of links) {
        drawLink(link.category, rendered.get(link.source as AtlasGraphNode)!, rendered.get(link.target as AtlasGraphNode)!)
      }
      for (const [key, link] of departureLinks) {
        const from = departures.get(link.source)
        const to = departures.get(link.target)
        const source = from?.node ?? nodesById.get(link.source)
        const target = to?.node ?? nodesById.get(link.target)
        if ((!from && !to) || !source || !target) {
          departureLinks.delete(key)
          continue
        }
        drawLink(link.category, rendered.get(source)!, rendered.get(target)!)
      }
      const pulled = draggedNodeRef.current
      if (releasedPull && now - releasedPull.at > 230) releasedPull = undefined
      const grabbed = pulled ?? releasedPull?.anchor
      if (grabbed) {
        const start = rendered.get(grabbed)
        if (start) {
          context.strokeStyle = colorForCategory(grabbed.place.category, categoryColors)
          context.lineWidth = 1.3 / transform.k
          const neighbours = pulled ? physics.pullSpokes() : releasedPull?.neighbours ?? []
          const opacity = pulled || !releasedPull ? 1 : (1 - (now - releasedPull.at) / 230) ** 2
          for (const [index, neighbour] of neighbours.entries()) {
            const end = rendered.get(neighbour)
            if (!end) continue
            context.globalAlpha = opacity * (.94 - index * .036) * end.opacity
            context.beginPath()
            context.moveTo(start.x, start.y)
            context.lineTo(end.x, end.y)
            context.stroke()
          }
        }
      }
      for(const node of paintedNodes){
        const {x,y,r,opacity}=rendered.get(node)!
        if(!departures.has(node.id)&&(node.pulse??0)>0){context.globalAlpha=node.pulse??0;context.strokeStyle=colorForCategory(node.place.category,categoryColors);context.lineWidth=2/transform.k;context.beginPath();context.arc(x,y,r+(1-(node.pulse??0))*14,0,Math.PI*2);context.stroke();node.pulse=Math.max(0,(node.pulse??0)-.03);context.globalAlpha=1}
        if(!departures.has(node.id)&&(node.out??0)>0){context.globalAlpha=node.out??0;context.strokeStyle='#ff6b6b';context.lineWidth=2/transform.k;context.beginPath();context.arc(x,y,r+(node.out??0)*14,0,Math.PI*2);context.stroke();context.font=`${11/transform.k}px system-ui`;context.textAlign='center';context.textBaseline='middle';context.fillStyle=colorForCategory(node.place.category,categoryColors);context.fillText('★',x+r*.85+(1-(node.out??0))*12,y-r*.85-(1-(node.out??0))*16);node.out=Math.max(0,(node.out??0)-.03);context.globalAlpha=1}
        context.globalAlpha=(activeCategory&&node.place.category!==activeCategory ? .56 : 1)*opacity
        context.drawImage(flagSprite(flagCodes.get(node.id) ?? countryFlagCode(node.place.country || node.place.name),now>=simpleUntil),x-r,y-r,r*2,r*2)
        context.globalAlpha=(activeCategory&&node.place.category!==activeCategory ? .56 : 1)*opacity
        const isSelected=selectedIdsRef.current.includes(node.id)
        context.strokeStyle=isSelected?'#ffffff':node===activeNode||node.place.favorite?colorForCategory(node.place.category,categoryColors):'rgba(229,238,242,.72)'
        context.lineWidth=(isSelected?2.8:node===activeNode?2:1.2)/transform.k;context.beginPath();context.arc(x,y,r+(isSelected?2:0),0,Math.PI*2);context.stroke()
        if (node === pulled) {
          context.lineWidth = 1 / transform.k
          context.beginPath()
          context.arc(x, y, r + 3 / transform.k, 0, Math.PI * 2)
          context.stroke()
        }
        if(node.place.favorite){
          const sx=x+r*.82,sy=y-r*.82,size=11
          context.globalAlpha=opacity;context.font=`${size/transform.k}px system-ui`;context.textAlign='center';context.textBaseline='middle';context.lineWidth=3/transform.k;context.strokeStyle='#11151b';context.strokeText('★',sx,sy);context.fillStyle=colorForCategory(node.place.category,categoryColors);context.fillText('★',sx,sy)
        }
        if(hasPlaceNote(node.place)){
          const bx=x-r*.85-4/transform.k,by=y+r*.7,size=8/transform.k
          context.globalAlpha=opacity
          context.fillStyle='#17242c';context.beginPath();context.arc(bx,by,size*.7,0,Math.PI*2);context.fill()
          drawNoteIcon(context,bx,by,size,NOTE_COLOR)
        }
      }
      // Paint captions last: neither another bubble nor its badge can cover a name.
      for(const node of paintedNodes){
        const p=rendered.get(node)!,rect=captionPositions.get(node.id)
        if(!rect)continue
        const label=labelInfo(node)
        const texture=captionTexture(label)
        const ratio=label.ratio!*transform.k
        context.globalAlpha=(activeCategory&&node.place.category!==activeCategory ? .86 : 1)*p.labelOpacity
        const labelX=(rect.x+(rect.width-label.width)/2-2-transform.x)/transform.k
        const labelY=(rect.y-2-transform.y)/transform.k
        context.drawImage(texture,labelX,labelY,texture.width/ratio,texture.height/ratio)
      }
      context.restore();context.globalAlpha=1
      const selectionBox=graphSelectionRef.current
      if(selectionBox?.moved){const left=Math.min(selectionBox.startX,selectionBox.x),top=Math.min(selectionBox.startY,selectionBox.y),boxWidth=Math.abs(selectionBox.x-selectionBox.startX),boxHeight=Math.abs(selectionBox.y-selectionBox.startY);context.fillStyle='rgba(101,217,172,.14)';context.strokeStyle='#65d9ac';context.lineWidth=1;context.fillRect(left,top,boxWidth,boxHeight);context.strokeRect(left,top,boxWidth,boxHeight)}
    }
    drawRef.current=requestDraw
    const resize=()=>{
      const nextWidth=stage.clientWidth,nextHeight=stage.clientHeight,nextDpr=window.devicePixelRatio||1
      if(nextWidth<100||nextHeight<MIN_STAGE_HEIGHT||document.hidden){
        stageVisible=false;simulation.stop();previousFrameAt=0;accumulated=0;previousPositions.clear()
        if(graphFrame!==null)cancelAnimationFrame(graphFrame)
        graphFrame=null
        nodes.forEach(node=>{node.fx=null;node.fy=null})
        draggedNodeRef.current=null
        physics.endPull()
        const pointer=pointerDragRef.current
        if(pointer&&canvas.hasPointerCapture(pointer.pointerId))canvas.releasePointerCapture(pointer.pointerId)
        pointerDragRef.current=null
        return
      }
      const becameVisible=!stageVisible,resized=nextWidth!==width||nextHeight!==height
      stageVisible=true
      overGraph=stage.matches(':hover')
      if (!warmupTicks) startPendingEntrance()
      const {k,x,y}=transformRef.current
      const camera=constrainConstellationCamera({k,x:x*nextWidth/width,y:y*nextHeight/height},nextWidth,nextHeight,DEFAULT_ATLAS_GRAPH_SCALE)
      if(resized){
        resizeConstellation(nodes,layoutView(),layoutView(nextWidth,nextHeight))
        physics.rebase()
      }
      width=nextWidth;height=nextHeight;dpr=nextDpr
      const stageBounds=stage.getBoundingClientRect(), rail=railRef.current?.getBoundingClientRect()
      if(rail && rail.bottom>stageBounds.top)overlay={
        left:rail.left-stageBounds.left,
        right:rail.right-stageBounds.left,
        top:Math.max(0,rail.top-stageBounds.top),
        bottom:rail.bottom-stageBounds.top,
      }
      else overlay=undefined
      stageSizeRef.current={width,height}
      const backingWidth=Math.round(width*dpr),backingHeight=Math.round(height*dpr)
      if(canvas.width!==backingWidth||canvas.height!==backingHeight){canvas.width=backingWidth;canvas.height=backingHeight}
      canvas.style.width=`${width}px`;canvas.style.height=`${height}px`
      previousPositions.clear()
      categoryCenters=constellationCenters(activeCategories,width,height,groupSizes)
      if(resized||becameVisible){
        animateUntil=Math.max(animateUntil,performance.now()+520)
        transformRef.current=zoomIdentity.translate(camera.x,camera.y).scale(camera.k)
        targetCamera=transformRef.current
        cameraTickAt=performance.now()
        // D3 also reads this property when the next wheel/pan gesture starts.
        select(canvas).property('__zoom',transformRef.current)
      }
      linkForce.distance(linkForce.distance())
      if(resized||becameVisible){
        const wakeAlpha=resized||!previous.size ? .3 : .14
        simulation.alpha(Math.max(simulation.alpha(),wakeAlpha)).alphaTarget(.14).restart()
      }
      requestDraw()
    }
    const observer=new ResizeObserver(resize);observer.observe(stage);resize()
    document.addEventListener('visibilitychange',resize)
    const selection=select<HTMLCanvasElement,AtlasGraphNode>(canvas)
    const zoomBehavior=zoom<HTMLCanvasElement,AtlasGraphNode>()
      .scaleExtent([MIN_ATLAS_GRAPH_SCALE,4])
      .wheelDelta(event=>-event.deltaY*(event.deltaMode===1?.05:event.deltaMode?1:.002)*(event.ctrlKey?10:1))
      .constrain(transform=>{
        const camera=constrainConstellationCamera(transform,width,height,DEFAULT_ATLAS_GRAPH_SCALE)
        return zoomIdentity.translate(camera.x,camera.y).scale(camera.k)
      })
      .filter(event=>event.type==='wheel'?!draggedNodeRef.current:(!selectionModeRef.current&&!event.button&&!nodeAt(event.offsetX,event.offsetY)))
      .on('start',event=>{if(event.sourceEvent?.type==='mousedown'){panning=true;canvas.style.cursor='grabbing'}})
      .on('zoom',event=>{
        targetCamera=event.transform
        requestDraw()
      })
      .on('end',()=>{
        if(panning){panning=false;canvas.style.cursor=selectionModeRef.current?'crosshair':'default'}
        const {k,x,y}=targetCamera
        try{storage.setItem('world-atlas-graph-camera',JSON.stringify({k,x,y}))}catch{}
      })
    selection.call(zoomBehavior).on('dblclick.zoom',null)
    selection.call(zoomBehavior.transform,transformRef.current)
    if(pointerDragRef.current&&(!liveIds.has(pointerDragRef.current.nodeId)||arrivals.has(pointerDragRef.current.nodeId))){
      const pointerId=pointerDragRef.current.pointerId
      pointerDragRef.current=null
      if(canvas.hasPointerCapture(pointerId))canvas.releasePointerCapture(pointerId)
    }
    const savedDrag=pointerDragRef.current
    let activePointerId:number|null=savedDrag?.pointerId??null,activeNode:AtlasGraphNode|null=savedDrag?nodes.find(node=>node.id===savedDrag.nodeId)??null:null,dragOffsetX=savedDrag?.offsetX??0,dragOffsetY=savedDrag?.offsetY??0,pointerStartX=savedDrag?.startX??0,pointerStartY=savedDrag?.startY??0,dragMoved=savedDrag?.moved??false,skipPointerClick=false
    if(savedDrag&&!activeNode){pointerDragRef.current=null;activePointerId=null}
    if(activeNode&&dragMoved){draggedNodeRef.current=activeNode;physics.beginPull(activeNode)}
    const pointerPosition=(event:PointerEvent):[number,number]=>{const rect=canvas.getBoundingClientRect();return [(event.clientX-rect.left)*width/rect.width,(event.clientY-rect.top)*height/rect.height]}
    const finishPointerDrag=(event?:PointerEvent)=>{
      if(activePointerId===null||!activeNode||(event&&event.pointerId!==activePointerId))return
      const node=activeNode
      if(dragMoved){skipPointerClick=true;window.setTimeout(()=>{skipPointerClick=false},0)}
      if(dragMoved){
        releasedPull = { anchor: node, neighbours: physics.pullSpokes(), at: performance.now() }
        node.fx=null;node.fy=null;draggedNodeRef.current=null;physics.endPull();simulation.alphaTarget(.14)
        animateUntil=performance.now()+850
        requestDraw()
      }
      activePointerId=null;activeNode=null;pointerDragRef.current=null;canvas.style.cursor='default'
    }
    const onPointerDown=(event:PointerEvent)=>{
      if(event.pointerType==='mouse'&&event.button!==0)return
      if(selectionModeRef.current){
        event.preventDefault();event.stopPropagation()
        const [screenX,screenY]=pointerPosition(event)
        graphSelectionRef.current={pointerId:event.pointerId,startX:screenX,startY:screenY,x:screenX,y:screenY,shift:event.shiftKey,moved:false}
        if(canvas.setPointerCapture)canvas.setPointerCapture(event.pointerId)
        requestDraw();return
      }
      const [screenX,screenY]=pointerPosition(event),node=nodeAt(screenX,screenY)
      if(!node)return
      event.preventDefault();event.stopPropagation()
      targetCamera=transformRef.current
      select(canvas).property('__zoom',targetCamera)
      activePointerId=event.pointerId;activeNode=node;pointerStartX=screenX;pointerStartY=screenY;dragMoved=false
      const [worldX,worldY]=transformRef.current.invert([screenX,screenY])
      const drawn=lastRendered.get(node)
      dragOffsetX=(drawn?.x??node.x!)-worldX;dragOffsetY=(drawn?.y??node.y!)-worldY
      pointerDragRef.current={pointerId:event.pointerId,nodeId:node.id,offsetX:dragOffsetX,offsetY:dragOffsetY,startX:pointerStartX,startY:pointerStartY,moved:false}
      if(canvas.setPointerCapture)canvas.setPointerCapture(event.pointerId)
    }
    const onPointerMove=(event:PointerEvent)=>{
      const selecting=graphSelectionRef.current
      if(selecting&&selecting.pointerId===event.pointerId){
        event.preventDefault()
        const [screenX,screenY]=pointerPosition(event)
        selecting.x=screenX;selecting.y=screenY;selecting.moved=selecting.moved||Math.hypot(screenX-selecting.startX,screenY-selecting.startY)>3
        requestDraw();return
      }
      if(activePointerId!==event.pointerId||!activeNode)return
      event.preventDefault()
      const [screenX,screenY]=pointerPosition(event)
      if(!dragMoved){
        if(Math.hypot(screenX-pointerStartX,screenY-pointerStartY)<=3)return
        dragMoved=true;draggedNodeRef.current=activeNode
        releasedPull=undefined
        physics.beginPull(activeNode)
        simulation.alphaTarget(.14).restart();canvas.style.cursor='grabbing'
      }
      if(pointerDragRef.current)pointerDragRef.current.moved=true
      const node=activeNode,transform=transformRef.current
      const [x,y]=boundConstellationPointer(screenX+dragOffsetX*transform.k,screenY+dragOffsetY*transform.k,width,height,Math.max(4,node.radius*transform.k))
      const [nextX,nextY]=transform.invert([x,y])
      node.fx=nextX;node.fy=nextY;node.x=nextX;node.y=nextY
      requestDraw()
    }
    const onPointerUp=(event:PointerEvent)=>{
      const selecting=graphSelectionRef.current
      if(selecting&&selecting.pointerId===event.pointerId){
        event.preventDefault()
        const [screenX,screenY]=pointerPosition(event),left=Math.min(selecting.startX,screenX),right=Math.max(selecting.startX,screenX),top=Math.min(selecting.startY,screenY),bottom=Math.max(selecting.startY,screenY)
        const found=selecting.moved&&right-left>5&&bottom-top>5?nodes.filter(node=>{
          const p=lastRendered.get(node)
          if(!p || p.progress<.46)return false
          const [x,y]=transformRef.current.apply([p.x,p.y])
          return x>=left&&x<=right&&y>=top&&y<=bottom
        }).map(node=>node.id):(()=>{const node=nodeAt(screenX,screenY);return node?[node.id]:[]})()
        callbacksRef.current.onSelectionChange([...new Set([...(selecting.shift?selectedIdsRef.current:[]),...found])])
        graphSelectionRef.current=null;requestDraw();return
      }
      finishPointerDrag(event)
    }
    const onPointerCancel=(event:PointerEvent)=>{if(graphSelectionRef.current?.pointerId===event.pointerId){graphSelectionRef.current=null;requestDraw();return}finishPointerDrag(event)}
    const enterGraph = () => { overGraph = true; requestDraw() }
    const leaveGraph = () => { overGraph = false; hoveredRef.current = null; canvas.title = ''; requestDraw() }
    stage.addEventListener('pointerenter',enterGraph)
    stage.addEventListener('pointerleave',leaveGraph)
    canvas.addEventListener('pointerdown',onPointerDown);canvas.addEventListener('pointermove',onPointerMove);canvas.addEventListener('pointerup',onPointerUp);canvas.addEventListener('pointercancel',onPointerCancel);canvas.addEventListener('lostpointercapture',onPointerCancel)
    selection
      .on('mousemove.atlas', event => {
        overGraph = true
        if (draggedNodeRef.current || panning) return
        const hit = hitAt(event.offsetX, event.offsetY)
        hoveredRef.current = hit?.node ?? null
        // The caption is already visible. Only the note badge needs supplementary text.
        canvas.title = hit?.isNote ? noteExcerpt(hit.node.place.note, 80) : ''
        requestDraw()
      })
      .on('click.atlas',event=>{if(selectionModeRef.current)return;const hit=hitAt(event.offsetX,event.offsetY),node=hit?.node;if(!node)return;if(skipPointerClick){skipPointerClick=false;return}if(clickTimerRef.current!==null)window.clearTimeout(clickTimerRef.current);const isNote=Boolean(hit?.isNote);clickTimerRef.current=window.setTimeout(()=>{if(isNote)callbacksRef.current.onOpenNote(node.place);else callbacksRef.current.onSelect(node.place)},220)})
      .on('dblclick.favorite',event=>{if(selectionModeRef.current)return;const hit=hitAt(event.offsetX,event.offsetY),node=hit?.node;if(!node)return;if(skipPointerClick){skipPointerClick=false;return}if(clickTimerRef.current!==null){window.clearTimeout(clickTimerRef.current);clickTimerRef.current=null}if(hit?.isNote)callbacksRef.current.onOpenNote(node.place);else toggleFavoriteManually(node)})
    canvas.style.cursor=selectionModeRef.current?'crosshair':(panning||draggedNodeRef.current)?'grabbing':'default'
    requestDraw()
    return () => {
      stageVisible = false
      drawRef.current = () => {}
      mapMoveRef.current = () => {}
      lastGraphFrame.current = {
        nodes: lastRendered,
        links: links.map(link => ({
          source: (link.source as AtlasGraphNode).id, target: (link.target as AtlasGraphNode).id, category: link.category,
        })),
      }
      ringOrdersRef.current = physics.orders()
      savedOrders.set(layoutPositions, ringOrdersRef.current)
      observer.disconnect()
      document.removeEventListener('visibilitychange', resize)
      if (graphFrame !== null) cancelAnimationFrame(graphFrame)
      window.clearTimeout(mapTimer)
      if (lastRendered.size || !nodes.length) {
        layoutPositions.clear()
        for (const node of nodes) layoutPositions.set(node.id, {
          x: (node.x ?? 0) * DEFAULT_ATLAS_GRAPH_SCALE / width,
          y: (node.y ?? 0) * DEFAULT_ATLAS_GRAPH_SCALE / height,
        })
      }
      try {
        const { k, x, y } = targetCamera
        storage.setItem('world-atlas-graph-camera', JSON.stringify({ k, x, y }))
      } catch {}
      simulation.stop()
      stage.removeEventListener('pointerenter', enterGraph)
      stage.removeEventListener('pointerleave', leaveGraph)
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerCancel)
      canvas.removeEventListener('lostpointercapture', onPointerCancel)
      selection.on('.zoom', null).on('.atlas', null).on('.favorite', null)
      if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current)
      simulationRef.current = null
    }
  },[graphStructureKey,graphSettings,categoryColors,layoutPositions])

  return <section className="atlas-constellation" aria-label={language==='ru'?'Сохранённые места на карте связей':'Saved places constellation'}>
    <div className="constellation-heading"><div className="constellation-legend" aria-label={language==='ru'?'Цвета категорий':'Category colors'}>{categories.map(category=><span className="constellation-legend-item" key={category} title={categoryDisplayName(category)}><i style={{background:colorForCategory(category,categoryColors)}}/><span className="constellation-legend-copy"><b>{categoryDisplayName(category)}</b><small>{categoryCounts[category]??0} {language==='ru'?'мест':'places'}</small></span></span>)}</div><small className="constellation-note">{language==='ru'?'Показаны отметки стран и территорий. Города и другие места не отображаются.':'Shows saved country and territory entries. Cities and other places are not shown.'}</small></div>
    <div className="constellation-stat-rail" ref={railRef}>
      <button type="button" className="constellation-settings-toggle" onClick={()=>setSettingsOpen(value=>!value)} aria-expanded={settingsOpen} aria-label={language==='ru'?'Настройки графа':'Graph settings'} title={language==='ru'?'Настройки графа':'Graph settings'}><Settings2 size={15}/></button>
      <div><CountTooltip text={language==='ru'?'Число сохранённых отметок стран и территорий. Города и другие места не учитываются.':'Saved country and territory entries; cities and other places are excluded.'}><GlobeGridIcon size={15}/><b>{String(visitedCount).padStart(2,'0')}</b></CountTooltip></div>
      <div className="favorite-stat" title={language==='ru'?'Избранное':'Favorites'}><Star size={15} fill="currentColor"/><b>{String(favoriteCount).padStart(2,'0')}</b></div>
      <div title={language==='ru'?'Средняя оценка':'Average rating'}><ChartsIcon size={15}/><b>{avgScore}<em>/10</em></b></div>
    </div>
    <div className="constellation-stage" ref={stageRef}>
      <canvas className="constellation-canvas" ref={canvasRef} aria-label={language==='ru'?'Интерактивный граф сохранённых мест':'Interactive saved places graph'}/>
      {places.length===0&&!hasVisibleNodes&&<div className="constellation-empty"><Globe2 size={22}/><b>{language==='ru'?'Выбранные страны появятся здесь':'Your selected countries will appear here'}</b><small>{language==='ru'?'Добавьте страну в атлас, чтобы создать первый узел.':'Add a country to the atlas to create the first node.'}</small></div>}
      {settingsOpen&&createPortal(<div className="graph-settings" style={{top:settingsTop,maxHeight:settingsMaxHeight}} onPointerDown={event=>event.stopPropagation()}>
        <div className="graph-settings-title"><b>{language==='ru'?'Настройки графа':'Graph settings'}</b><button type="button" onClick={()=>setSettingsOpen(false)} aria-label={language==='ru'?'Закрыть':'Close'}><X size={13}/></button></div>
        <label><span>{language==='ru'?'Размер шариков':'Node size'}<b>{graphSettings.size}</b></span><input type="range" min="3" max="16" step="1" value={graphSettings.size} onChange={event=>updateGraphSettings({size:Number(event.target.value)})}/></label>
        <label><span>{language==='ru'?'Длина связей':'Link length'}<b>{graphSettings.dist}</b></span><input type="range" min="16" max="320" step="2" value={graphSettings.dist} onChange={event=>updateGraphSettings({dist:Number(event.target.value)})}/></label>
        <label><span>{language==='ru'?'Расстояние между шариками':'Node spacing'}<b>{graphSettings.gap}</b></span><input type="range" min="0" max="90" step="1" value={graphSettings.gap} onChange={event=>updateGraphSettings({gap:Number(event.target.value)})}/></label>
        <label><span>{language==='ru'?'Отталкивание внутри группы':'Within-group repulsion'}<b>{graphSettings.rep}</b></span><input type="range" min="0" max="800" step="10" value={graphSettings.rep} onChange={event=>updateGraphSettings({rep:Number(event.target.value)})}/></label>
        <label><span>{language==='ru'?'Отталкивание групп':'Between-group repulsion'}<b>{graphSettings.cross}</b></span><input type="range" min="0" max="3000" step="25" value={graphSettings.cross} onChange={event=>updateGraphSettings({cross:Number(event.target.value)})}/></label>
        <label className="graph-animation-setting"><span>{language==='ru'?'Появление при запуске':'Startup animation'}<input type="checkbox" checked={graphSettings.opening} onChange={event=>updateGraphSettings({opening:event.target.checked})}/></span></label>
        <label className="graph-animation-setting"><span>{language==='ru'?'Движение в покое':'Idle motion'}<input type="checkbox" checked={graphSettings.motion} onChange={event=>updateGraphSettings({motion:event.target.checked})}/></span></label>
        <button type="button" className="graph-settings-reset" onClick={()=>{setGraphSettings(defaultAtlasGraphSettings);try{storage.setItem('world-atlas-graph-settings',JSON.stringify(defaultAtlasGraphSettings))}catch{}}}>{language==='ru'?'Сбросить настройки':'Reset settings'}</button>
      </div>,document.body)}
    </div>
  </section>
}
