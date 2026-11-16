import { useState, useRef, useId } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import './count-tooltip.css'
export function CountTooltip({text,children,className=''}:{text:string;children:ReactNode;className?:string}){
 const [visible,setVisible]=useState(false),[position,setPosition]=useState({left:0,top:0})
 const anchor=useRef<HTMLSpanElement>(null), id=useId()
 const show=()=>{const rect=anchor.current?.getBoundingClientRect();if(!rect)return;setPosition({left:Math.max(8,Math.min(window.innerWidth-248,rect.left+rect.width/2-120)),top:rect.top});setVisible(true)}
 return <><span ref={anchor} className={`count-tooltip-anchor ${className}`} tabIndex={0} aria-describedby={visible?id:undefined} onMouseEnter={show} onMouseLeave={()=>setVisible(false)} onFocus={show} onBlur={()=>setVisible(false)}>{children}</span>{visible&&createPortal(<span className="count-tooltip" role="tooltip" id={id} style={{left:position.left,top:position.top}}>{text}</span>,document.querySelector('.app')||document.body)}</>
}
