import type { DrawingScene, DrawingShape } from './noteDrawingModel'

export function DrawingObject({shape}:{shape:DrawingShape}){
  const {width:w,height:h,color,strokeWidth,fill}=shape
  let object
  if(shape.type==='rect')object=<rect width={w} height={h} rx={2} fill={fill} stroke={color} strokeWidth={strokeWidth}/>
  if(shape.type==='ellipse')object=<ellipse cx={w/2} cy={h/2} rx={w/2} ry={h/2} fill={fill} stroke={color} strokeWidth={strokeWidth}/>
  if(shape.type==='pen')object=shape.points?.length===1?<circle cx={0} cy={0} r={strokeWidth/2} fill={color}/>:<path d={shape.points?.map(([x,y],index)=>`${index?'L':'M'}${x*w} ${y*h}`).join(' ')} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"/>
  if(shape.type==='diamond')object=<polygon points={`${w/2},0 ${w},${h/2} ${w/2},${h} 0,${h/2}`} fill={fill} stroke={color} strokeLinejoin="round" strokeWidth={strokeWidth}/>
  if(shape.type==='line')object=<line x1={shape.flipX?w:0} y1={shape.flipY?h:0} x2={shape.flipX?0:w} y2={shape.flipY?0:h} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round"/>
  if(shape.type==='arrow'){
    const x1=shape.flipX?w:0,y1=shape.flipY?h:0,x2=shape.flipX?0:w,y2=shape.flipY?0:h,angle=Math.atan2(y2-y1,x2-x1),length=Math.min(22,Math.max(10,strokeWidth*4))
    object=<path d={`M${x1} ${y1} L${x2} ${y2} M${x2-length*Math.cos(angle-.45)} ${y2-length*Math.sin(angle-.45)} L${x2} ${y2} L${x2-length*Math.cos(angle+.45)} ${y2-length*Math.sin(angle+.45)}`} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round"/>
  }
  if(shape.type==='text')object=<>{fill!=='none'&&<rect x={-8} y={-6} width={w+16} height={h+12} rx={8} fill={fill}/>}<text fill={color} fontSize={shape.fontSize} fontFamily="Arial, sans-serif" fontWeight={shape.bold?700:400} dominantBaseline="text-before-edge" xmlSpace="preserve">{(shape.text||'').split('\n').map((line,index)=><tspan key={index} x={0} dy={index?'1.3em':0}>{line||' '}</tspan>)}</text></>
  return <g transform={`translate(${shape.x} ${shape.y})`} data-drawing-shape={shape.id}>{object}</g>
}
export default function DrawingSceneView({scene}:{scene:DrawingScene}){
  return <><rect width={scene.width} height={scene.height} fill={scene.background}/>{scene.image&&<image href={scene.image} width={scene.width} height={scene.height} preserveAspectRatio="none"/>}{scene.shapes.map(shape=><DrawingObject key={shape.id} shape={shape}/>)}</>
}
