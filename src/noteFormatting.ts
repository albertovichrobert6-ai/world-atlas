import DOMPurify from 'dompurify'
import MarkdownIt from 'markdown-it'
import { isRecordingId, recordingUrl } from './noteAudioStorage'
import { parseDrawingScene } from './noteDrawingModel'
import { safeNoteImage } from './noteImageSafety'
export { safeNoteImage } from './noteImageSafety'

const markdown=new MarkdownIt({html:false,linkify:true,breaks:true})
export function safeNoteLink(value:string):boolean {
  if(/^#[\w-]+$/.test(value))return true
  try {const url=new URL(value);return ['http:','https:','mailto:','tel:'].includes(url.protocol)&&!url.username&&!url.password}catch{return false}
}
export function cleanNoteHtml(input:string):string {
  const html=DOMPurify.sanitize(input,{
    ALLOWED_TAGS:['div','p','br','h1','h2','h3','h4','h5','h6','strong','b','em','i','s','strike','u','sub','sup','span','mark','code','pre','blockquote','ul','ol','li','hr','a','img','audio','table','thead','tbody','tr','th','td','colgroup','col','label','input'],
    ALLOWED_ATTR:['href','src','alt','title','target','rel','style','class','colspan','rowspan','colwidth','width','height','start','type','checked','disabled','data-type','data-checked','data-color','data-recording-id','data-duration','controls','preload','data-note-drawing'],
    ALLOW_DATA_ATTR:false,
  })
  const template=document.createElement('template');template.innerHTML=html
  for(const element of template.content.querySelectorAll<HTMLElement>('*')){
    if(element.hasAttribute('data-note-drawing')){
      const scene=parseDrawingScene(element.getAttribute('data-note-drawing'))
      if(element.tagName!=='DIV'||!scene){element.remove();continue}
      element.setAttribute('data-note-drawing',JSON.stringify(scene));element.textContent='[Drawing]'
    }
    if(element.hasAttribute('style')){
      const safe:Record<string,string>={}
      for(const property of ['color','background-color','text-align','font-size','font-family']){
        const value=element.style.getPropertyValue(property)
        if(value&&!/url\s*\(|expression\s*\(|[<>]/i.test(value))safe[property]=value
      }
      element.removeAttribute('style')
      for(const [property,value] of Object.entries(safe))element.style.setProperty(property,value)
    }
    if(element.tagName==='A'){
      if(!safeNoteLink(element.getAttribute('href')||''))element.removeAttribute('href')
      element.setAttribute('target','_blank');element.setAttribute('rel','noopener noreferrer')
    }
    if(element.tagName==='IMG'&&!safeNoteImage(element.getAttribute('src')||''))element.remove()
    if(element.tagName==='AUDIO'){
      const id=element.getAttribute('data-recording-id')
      if(!isRecordingId(id)){element.remove();continue}
      element.setAttribute('src',recordingUrl(id));element.setAttribute('controls','');element.setAttribute('preload','metadata')
      const duration=Number(element.getAttribute('data-duration'));element.setAttribute('data-duration',String(Number.isFinite(duration)?Math.max(0,Math.min(660,duration)):0))
    }
    if(element.tagName==='INPUT'&&element.getAttribute('type')!=='checkbox')element.remove()
    if(element.tagName==='INPUT')element.setAttribute('disabled','')
    if(element.hasAttribute('class')){
      const classes=[...element.classList].filter(name=>/^language-[\w+-]+$/.test(name))
      if(classes.length)element.className=classes.join(' ');else element.removeAttribute('class')
    }
  }
  return template.innerHTML
}
export const initialNoteHtml=(note:string,html?:string)=>cleanNoteHtml(typeof html==='string'&&html.trim()?html:markdown.render(typeof note==='string'?note:''))
