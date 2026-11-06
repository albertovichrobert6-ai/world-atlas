import { createLucideIcon, type LucideProps } from 'lucide-react'

// One vector shape for the interface and country note badges.
const paths=[
  'M11 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7',
  'M19 2a2.12 2.12 0 0 1 3 3L11 16l-4 1 1-4Z',
  'M17 4 20 7',
]
const SymbolIcon=createLucideIcon('note-symbol',paths.map((d,index)=>['path',{d,key:String(index)}]))
export function NoteIcon({strokeWidth=2.25,...props}:LucideProps) {
  return <SymbolIcon strokeWidth={strokeWidth} {...props}/>
}

let canvasPath:Path2D|undefined
export function drawNoteIcon(context:CanvasRenderingContext2D,x:number,y:number,size:number,color:string) {
  canvasPath??=new Path2D(paths.join(' '))
  context.save()
  context.translate(x-size/2,y-size/2)
  context.scale(size/24,size/24)
  context.strokeStyle=color
  context.lineWidth=2.25
  context.lineCap='round'
  context.lineJoin='round'
  context.stroke(canvasPath)
  context.restore()
}
