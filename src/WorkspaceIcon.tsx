import type { SVGProps } from 'react'

const rings=[{radius:0,count:1,dot:1.45},{radius:3.5,count:8,dot:1.12},{radius:6.4,count:14,dot:.82},{radius:9,count:20,dot:.55},{radius:11,count:26,dot:.31}]
export function WorkspaceIcon({size=18,className='',...props}:SVGProps<SVGSVGElement>&{size?:number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={`atlas-workspace-icon ${className}`.trim()} {...props}>{rings.flatMap((ring,index)=>Array.from({length:ring.count},(_,point)=>{
    const angle=point*Math.PI*2/ring.count+index*.21
    return <circle key={`${index}-${point}`} cx={12+Math.cos(angle)*ring.radius} cy={12+Math.sin(angle)*ring.radius} r={ring.dot}/>
  }))}</svg>
}
