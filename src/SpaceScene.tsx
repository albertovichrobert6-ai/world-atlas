import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { ArrowLeft, Minus, Pause, Play, Plus, RotateCcw } from 'lucide-react'

type Language = 'ru' | 'en'
type Planet = { id:string; ru:string; en:string; color:string; a:number; e:number; i:number; L:number; Ldot:number; peri:number; peridot:number; node:number; nodedot:number; b?:number; c?:number; s?:number; f?:number; period:number; radius:number; descriptionRu:string; descriptionEn:string }

// JPL fitted Keplerian elements at J2000 with their per-century rates (1800–2050).
const planets: Planet[] = [
  {id:'mercury',ru:'Меркурий',en:'Mercury',color:'#c5a98e',a:.38709927,e:.20563593,i:7.00497902,L:252.2503235,Ldot:149472.67411175,peri:77.45779628,peridot:.16047689,node:48.33076593,nodedot:-.12534081,period:87.969,radius:2439.7,descriptionRu:'Каменистая поверхность, кратеры и длинные уступы',descriptionEn:'A rocky, cratered surface with long scarps'},
  {id:'venus',ru:'Венера',en:'Venus',color:'#edbd7e',a:.72333566,e:.00677672,i:3.39467605,L:181.9790995,Ldot:58517.81538729,peri:131.60246718,peridot:.00268329,node:76.67984255,nodedot:-.27769418,period:224.701,radius:6051.8,descriptionRu:'Плотная золотистая облачная оболочка',descriptionEn:'A dense golden cloud deck'},
  {id:'earth',ru:'Земля',en:'Earth',color:'#56a8d5',a:1.00000261,e:.01671123,i:-.00001531,L:100.46457166,Ldot:35999.37244981,peri:102.93768193,peridot:.32327364,node:0,nodedot:0,period:365.256,radius:6378.1,descriptionRu:'Океаны, континенты и рельеф Земли',descriptionEn:'Earth’s oceans, continents and terrain'},
  {id:'mars',ru:'Марс',en:'Mars',color:'#df765a',a:1.52371034,e:.0933941,i:1.84969142,L:-4.55343205,Ldot:19140.30268499,peri:-23.94362959,peridot:.44441088,node:49.55953891,nodedot:-.29257343,period:686.98,radius:3396.2,descriptionRu:'Красные пустыни, кратеры и вулканические нагорья',descriptionEn:'Red deserts, craters and volcanic highlands'},
  {id:'jupiter',ru:'Юпитер',en:'Jupiter',color:'#d6ab83',a:5.202887,e:.04838624,i:1.30439695,L:34.39644051,Ldot:3034.74612775,peri:14.72847983,peridot:.21252668,node:100.47390909,nodedot:.20469106,b:-.00012452,c:.0606406,s:-.35635438,f:38.35125,period:4332.59,radius:69911,descriptionRu:'Полосы облаков и Большое красное пятно',descriptionEn:'Cloud bands and the Great Red Spot'},
  {id:'saturn',ru:'Сатурн',en:'Saturn',color:'#dfc49a',a:9.53667594,e:.05386179,i:2.48599187,L:49.95424423,Ldot:1222.49362201,peri:92.59887831,peridot:-.41897216,node:113.66242448,nodedot:-.28867794,b:.00025899,c:-.13434469,s:.87320147,f:38.35125,period:10759.22,radius:58232,descriptionRu:'Газовый гигант с широкой системой ледяных колец',descriptionEn:'A gas giant surrounded by broad icy rings'},
  {id:'uranus',ru:'Уран',en:'Uranus',color:'#8bd5dd',a:19.18916464,e:.04725744,i:.77263783,L:313.23810451,Ldot:428.48202785,peri:170.9542763,peridot:.40805281,node:74.01692503,nodedot:.04240589,b:.00058331,c:-.97731848,s:.17689245,f:7.67025,period:30688.5,radius:25362,descriptionRu:'Ледяной гигант с голубой атмосферой и наклонной осью',descriptionEn:'An ice giant with a blue atmosphere and tilted axis'},
  {id:'neptune',ru:'Нептун',en:'Neptune',color:'#6688ed',a:30.06992276,e:.00859048,i:1.77004347,L:-55.12002969,Ldot:218.45945325,peri:44.96476227,peridot:-.32241464,node:131.78422574,nodedot:-.00508664,b:-.00041348,c:.68346318,s:-.10162547,f:7.67025,period:60182,radius:24622,descriptionRu:'Тёмно-синие облака и быстрые штормовые ветры',descriptionEn:'Deep blue clouds and fast storm winds'},
]
const AU_LOG = Math.log1p(30.2)
const DEG = Math.PI / 180
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v))
const fract=(v:number)=>v-Math.floor(v)
function hash(x:number,y:number,seed:number){return fract(Math.sin(x*127.1+y*311.7+seed*74.7)*43758.5453123)}
function smoothNoise(x:number,y:number,seed:number){const ix=Math.floor(x),iy=Math.floor(y),fx=x-ix,fy=y-iy,sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);const a=hash(ix,iy,seed),b=hash(ix+1,iy,seed),c=hash(ix,iy+1,seed),d=hash(ix+1,iy+1,seed);return (a+(b-a)*sx)+((c+(d-c)*sx)-(a+(b-a)*sx))*sy}
function fbm(x:number,y:number,seed:number){let sum=0,weight=.55,scale=1;for(let i=0;i<5;i++){sum+=smoothNoise(x*scale,y*scale,seed+i*17)*weight;weight*=.5;scale*=2.07}return sum/1.0328125}
type Texture={w:number;h:number;rgba:Uint8ClampedArray;height:Float32Array}
const textures=new Map<string,Texture>()
const textureFiles:Record<string,string>={earth:'/planet-textures/earth.jpg',venus:'/planet-textures/venus.jpg',mars:'/planet-textures/mars.jpg',jupiter:'/planet-textures/jupiter.jpg',neptune:'/planet-textures/neptune.jpg'}
let textureLoad:Promise<void>|null=null
function loadJplTextures(){
  if(textureLoad)return textureLoad
  for(const planet of planets)makeTexture(planet)
  textureLoad=Promise.all(Object.entries(textureFiles).map(async([id,url])=>{
    const image=new Image();image.src=url;await image.decode()
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;const context=canvas.getContext('2d',{willReadFrequently:true});if(!context)return
    context.drawImage(image,0,0,canvas.width,canvas.height);const pixels=context.getImageData(0,0,canvas.width,canvas.height).data,existing=textures.get(id);if(!existing)return
    const reliefMix=id==='earth'?.68:id==='mars'?.46:id==='venus'?.32:.12
    for(let i=0;i<existing.height.length;i++){const k=i*4,luma=(pixels[k]*.2126+pixels[k+1]*.7152+pixels[k+2]*.0722)/255;existing.height[i]=existing.height[i]*(1-reliefMix)+luma*reliefMix}
    textures.set(id,{...existing,rgba:new Uint8ClampedArray(pixels)})
  })).then(()=>{}).catch(error=>{console.warn('[World Atlas] planetary texture load failed',error);textureLoad=null})
  return textureLoad
}
function makeTexture(p:Planet):Texture{
  const old=textures.get(p.id);if(old)return old
  const w=512,h=256,rgba=new Uint8ClampedArray(w*h*4),height=new Float32Array(w*h),seed=planets.indexOf(p)+1
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=x/w*2*Math.PI-Math.PI,v=(.5-y/h)*Math.PI,lat=Math.abs(v),periodic=(cycles:number,vertical:number,key:number)=>fbm(Math.cos(u)*cycles,Math.sin(u)*cycles+v/Math.PI*vertical,key),n=periodic(11,6,seed),fine=periodic(53,25,seed+81),warp=periodic(4,3,seed+26)
    let r=0,g=0,b=0,z=0
    if(p.id==='earth'){
      const continents=periodic(4,3,seed+4)+warp*.12,land=continents>.49
      const ridge=Math.max(0,periodic(16,9,seed+32)-.54)
      if(land){const t=clamp((n-.43)*2.6+fine*.22,0,1);r=42+85*t+ridge*72;g=92+78*t+ridge*43;b=54+47*t+ridge*32;z=.25+t*.38+ridge*.9}
      else{const depth=clamp((n-.25)*1.6,0,1);r=9+13*depth;g=38+28*depth;b=87+52*depth;z=.08+depth*.2}
      if(lat>1.31){const ice=clamp((lat-1.31)*5,0,1);r=r*(1-ice)+202*ice;g=g*(1-ice)+224*ice;b=b*(1-ice)+230*ice;z+=ice*.16}
      const cloud=periodic(30,17,seed+98);if(cloud>.66){const c=(cloud-.66)*.35;r=r*(1-c)+220*c;g=g*(1-c)+229*c;b=b*(1-c)+233*c}
    }else if(p.id==='mercury'){
      const crater=Math.sin((n*83+fine*14)*Math.PI)*.12;z=.3+n*.37+Math.max(0,crater);const t=clamp(n*.72+fine*.28,0,1);r=78+99*t;g=72+86*t;b=69+79*t
    }else if(p.id==='mars'){
      const dust=periodic(22,12,seed+6),crater=Math.max(0,Math.sin((n*74+fine*19)*Math.PI))*.12;z=.22+n*.45+crater;r=112+96*dust+crater*55;g=42+62*dust+crater*23;b=29+47*dust+crater*15
      const cap=clamp((lat-1.34)*6,0,1);r=r*(1-cap)+210*cap;g=g*(1-cap)+204*cap;b=b*(1-cap)+192*cap
    }else if(p.id==='venus'){
      const clouds=periodic(8,15,seed+8);const bands=Math.sin(v*47+warp*8+Math.sin(u*4)*.65)*.07;z=.17+clouds*.27;r=177+clouds*65+bands*110;g=108+clouds*67+bands*95;b=61+clouds*38+bands*57
    }else{
      const bands=Math.sin(v*(p.id==='jupiter'?65:p.id==='saturn'?49:31)+warp*5+Math.sin(u*3)*.5),storms=periodic(10,13,seed+12);z=.18+Math.abs(bands)*.23+storms*.12
      if(p.id==='jupiter'){const t=(bands+1)/2;r=160+70*t+storms*31;g=102+73*t+storms*20;b=69+59*t+storms*16;const dx=(u+1.12)*Math.cos(v*1.7),dy=v+.18;if(dx*dx+dy*dy<.075){r=190+storms*30;g=89+storms*22;b=58+storms*15}}
      else if(p.id==='saturn'){const t=(bands+1)/2;r=164+75*t+storms*18;g=132+69*t+storms*20;b=87+55*t+storms*19}
      else if(p.id==='uranus'){const t=(bands+1)/2;r=70+91*t+storms*20;g=161+76*t+storms*20;b=177+75*t+storms*25}
      else{const t=(bands+1)/2;r=31+43*t+storms*20;g=59+78*t+storms*24;b=145+98*t+storms*24}
    }
    const k=(y*w+x)*4;rgba[k]=clamp(r,0,255);rgba[k+1]=clamp(g,0,255);rgba[k+2]=clamp(b,0,255);rgba[k+3]=255;height[y*w+x]=z
  }
  const texture={w,h,rgba,height};textures.set(p.id,texture);return texture
}
function orbitalPosition(p:Planet,jd:number){
  const T=(jd-2451545)/36525,a=p.a+p.a*0+(p.id==='mercury'?.00000037:p.id==='venus'?.0000039:p.id==='earth'?.00000562:p.id==='mars'?.00001847:p.id==='jupiter'?-.00011607:p.id==='saturn'?-.0012506:p.id==='uranus'?-.00196176:.00026291)*T,e=p.e+(p.id==='mercury'?.00001906:p.id==='venus'?-.00004107:p.id==='earth'?-.00004392:p.id==='mars'?.00007882:p.id==='jupiter'?-.00013253:p.id==='saturn'?-.00050991:p.id==='uranus'?-.00004397:.00005105)*T,inc=(p.i+(p.id==='mercury'?-.00594749:p.id==='venus'?-.0007889:p.id==='earth'?-.01294668:p.id==='mars'?-.00813131:p.id==='jupiter'?-.00183714:p.id==='saturn'?.00193609:p.id==='uranus'?-.00242939:.00035372)*T)*DEG
  const L=p.L+p.Ldot*T,peri=p.peri+p.peridot*T,node=p.node+p.nodedot*T
  let M=(L-peri+(p.b||0)*T*T+(p.c||0)*Math.cos((p.f||0)*T*DEG)+(p.s||0)*Math.sin((p.f||0)*T*DEG))*DEG;M=((M+Math.PI*3)%(Math.PI*2))-Math.PI
  let E=M;for(let j=0;j<8;j++)E-=(E-e*Math.sin(E)-M)/(1-e*Math.cos(E))
  const xOrb=a*(Math.cos(E)-e),yOrb=a*Math.sqrt(1-e*e)*Math.sin(E),arg=(peri-node)*DEG,N=node*DEG
  return {x:(Math.cos(N)*Math.cos(arg)-Math.sin(N)*Math.sin(arg)*Math.cos(inc))*xOrb+(-Math.cos(N)*Math.sin(arg)-Math.sin(N)*Math.cos(arg)*Math.cos(inc))*yOrb,y:(Math.sin(N)*Math.cos(arg)+Math.cos(N)*Math.sin(arg)*Math.cos(inc))*xOrb+(-Math.sin(N)*Math.sin(arg)+Math.cos(N)*Math.cos(arg)*Math.cos(inc))*yOrb,z:Math.sin(arg)*Math.sin(inc)*xOrb+Math.cos(arg)*Math.sin(inc)*yOrb,r:Math.hypot(xOrb,yOrb) }
}
function julianDay(ms:number){return ms/86400000+2440587.5}
function sample(tex:Texture,u:number,v:number){const x=((u%1+1)%1)*tex.w,y=clamp((.5-v/Math.PI)*tex.h,0,tex.h-1.001),x0=Math.floor(x),x1=(x0+1)%tex.w,y0=Math.floor(y),y1=Math.min(tex.h-1,y0+1),fx=x-x0,fy=y-y0,k00=(y0*tex.w+x0)*4,k10=(y0*tex.w+x1)*4,k01=(y1*tex.w+x0)*4,k11=(y1*tex.w+x1)*4;const mix=(a:number,b:number,t:number)=>a+(b-a)*t;const channel=(c:number)=>mix(mix(tex.rgba[k00+c],tex.rgba[k10+c],fx),mix(tex.rgba[k01+c],tex.rgba[k11+c],fx),fy);return [channel(0),channel(1),channel(2),mix(mix(tex.height[y0*tex.w+x0],tex.height[y0*tex.w+x1],fx),mix(tex.height[y1*tex.w+x0],tex.height[y1*tex.w+x1],fx),fy)] as const}
function sampleHeight(tex:Texture,u:number,v:number){const x=((u%1+1)%1)*tex.w,y=clamp((.5-v/Math.PI)*tex.h,0,tex.h-1.001),x0=Math.floor(x),x1=(x0+1)%tex.w,y0=Math.floor(y),y1=Math.min(tex.h-1,y0+1),fx=x-x0,fy=y-y0,mix=(a:number,b:number,t:number)=>a+(b-a)*t;return mix(mix(tex.height[y0*tex.w+x0],tex.height[y0*tex.w+x1],fx),mix(tex.height[y1*tex.w+x0],tex.height[y1*tex.w+x1],fx),fy)}

export default function SpaceScene({active,language,onOpenAtlas}:{active:boolean;language:Language;onOpenAtlas:()=>void}){
  const canvasRef=useRef<HTMLCanvasElement>(null),selectedRef=useRef<string|null>(null),speedRef=useRef(10),playingRef=useRef(true),zoomRef=useRef(1),dragRef=useRef<{x:number;y:number;lon:number;lat:number}|null>(null),viewRef=useRef({lon:0,lat:0}),hitsRef=useRef<{planet:Planet;x:number;y:number;r:number;radius:number}[]>([]),simulatedDayRef=useRef(julianDay(Date.now())),lastTickRef=useRef(performance.now()),focusTransitionRef=useRef<{id:string;x:number;y:number;r:number;started:number}|null>(null),wasActiveRef=useRef(false)
  const [selected,setSelected]=useState<string|null>(null),[speed,setSpeed]=useState(10),[zoom,setZoom]=useState(1),[playing,setPlaying]=useState(true),[simulationDate,setSimulationDate]=useState(()=>new Date())
  selectedRef.current=selected;speedRef.current=speed;playingRef.current=playing;zoomRef.current=zoom
  const selectedPlanet=planets.find(p=>p.id===selected)
  const name=(p:Planet)=>language==='ru'?p.ru:p.en
  const openAtlas=()=>{setSelected(null);onOpenAtlas()}
  useEffect(()=>{if(!active)return;const timer=window.setInterval(()=>setSimulationDate(new Date((simulatedDayRef.current-2440587.5)*86400000)),1000);return()=>window.clearInterval(timer)},[active])
  useEffect(()=>{if(active)void loadJplTextures()},[active])
  useEffect(()=>{
    const canvas=canvasRef.current;if(!canvas)return
    if(!active){wasActiveRef.current=false;return}
    if(!wasActiveRef.current&&playingRef.current)simulatedDayRef.current=Math.max(simulatedDayRef.current,julianDay(Date.now()))
    wasActiveRef.current=true
    lastTickRef.current=performance.now()
    let frame=0,lastPaint=0,alive=true
    const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)return
    const starSeed=Array.from({length:420},(_,i)=>({x:hash(i,3,44),y:hash(i,8,91),r:.25+hash(i,1,13)*1.2,phase:hash(i,5,2)*Math.PI*2,tint:hash(i,9,1)}))
    const sprites=new Map<string,{canvas:HTMLCanvasElement;spin:number;tilt:number;size:number}>()
    const renderSphere=(p:Planet,cx:number,cy:number,radius:number,spin:number,tilt=0)=>{
      const tex=makeTexture(p),resolution=Math.min(radius,220),size=Math.max(4,Math.ceil(resolution*2)),prev=sprites.get(p.id),delta=prev?Math.abs(Math.atan2(Math.sin(spin-prev.spin),Math.cos(spin-prev.spin))):Infinity
      let off=prev?.canvas
      if(!off||prev?.size!==size||delta>.09||Math.abs((prev?.tilt||0)-tilt)>.06){
      off=document.createElement('canvas');off.width=size;off.height=size;const oc=off.getContext('2d',{willReadFrequently:true});if(!oc)return
      const image=oc.createImageData(size,size),lightX=-.43,lightY=.31,lightZ=.847,step=.008,cosTilt=Math.cos(tilt),sinTilt=Math.sin(tilt)
      for(let py=0;py<size;py++)for(let px=0;px<size;px++){
        const nx=(px+.5-size/2)/resolution,ny=(size/2-py-.5)/resolution,d=nx*nx+ny*ny;if(d>=1)continue
        const nz=Math.sqrt(1-d),surfaceY=ny*cosTilt-nz*sinTilt,surfaceZ=ny*sinTilt+nz*cosTilt,u=Math.atan2(nx,surfaceZ)/(2*Math.PI)+.5+spin/(2*Math.PI),v=Math.asin(clamp(surfaceY,-1,1))
        const [rr,gg,bb,h]=sample(tex,u,v),hx=sampleHeight(tex,u+step,v),hy=sampleHeight(tex,u,v+step),bump=clamp(1-(hx-h)*5.5-(hy-h)*4, .66,1.22),lambert=Math.max(0,nx*lightX+ny*lightY+nz*lightZ),light=.16+.94*lambert,limb=clamp((1-d)*10,0,1),glint=Math.pow(Math.max(0,nx*lightX+ny*lightY+nz*lightZ),28)*36,k=(py*size+px)*4
        image.data[k]=clamp((rr*light*bump+glint)*limb,0,255);image.data[k+1]=clamp((gg*light*bump+glint)*limb,0,255);image.data[k+2]=clamp((bb*light*bump+glint)*limb,0,255);image.data[k+3]=255
      }
      oc.putImageData(image,0,0);sprites.set(p.id,{canvas:off,spin,tilt,size})
      }
      const glow=ctx.createRadialGradient(cx-radius*.7,cy-radius*.65,radius*.35,cx,cy,radius*1.2);glow.addColorStop(0,p.color+'44');glow.addColorStop(.75,p.color+'20');glow.addColorStop(1,p.color+'00');ctx.fillStyle=glow;ctx.beginPath();ctx.arc(cx,cy,radius*1.2,0,Math.PI*2);ctx.fill()
      ctx.drawImage(off!,cx-radius,cy-radius,radius*2,radius*2)
      if(p.id==='saturn'){
        ctx.save();ctx.translate(cx,cy);ctx.rotate(-.28+viewRef.current.lat*.15);ctx.scale(1,.28);ctx.strokeStyle='#d8bd91';ctx.lineWidth=Math.max(2,radius*.14);ctx.globalAlpha=.8;ctx.beginPath();ctx.ellipse(0,0,radius*1.65,radius*1.65,0,Math.PI*.05,Math.PI*1.05);ctx.stroke();ctx.strokeStyle='#95816b';ctx.lineWidth=Math.max(1,radius*.05);ctx.globalAlpha=.9;ctx.beginPath();ctx.ellipse(0,0,radius*1.34,radius*1.34,0,Math.PI*1.02,Math.PI*1.98);ctx.stroke();ctx.restore()
      }
    }
    const paint=(now:number)=>{
      if(!alive)return;frame=requestAnimationFrame(paint);if(now-lastPaint<30)return;lastPaint=now
      const dpr=Math.min(window.devicePixelRatio||1,1.35),rect=canvas.getBoundingClientRect(),w=Math.max(1,rect.width),h=Math.max(1,rect.height),pw=Math.round(w*dpr),ph=Math.round(h*dpr)
      if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph}
      ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#050711';ctx.fillRect(0,0,w,h)
      const bg=ctx.createRadialGradient(w*.46,h*.46,0,w*.48,h*.5,Math.max(w,h)*.76);bg.addColorStop(0,'#13182a');bg.addColorStop(.42,'#0b1020');bg.addColorStop(1,'#04060d');ctx.fillStyle=bg;ctx.fillRect(0,0,w,h)
      const deltaSeconds=Math.max(0,(now-lastTickRef.current)/1000);lastTickRef.current=now
      if(playingRef.current)simulatedDayRef.current+=deltaSeconds*speedRef.current
      const jd=simulatedDayRef.current,elapsedDays=jd-2451545
      for(const s of starSeed){const tw=.45+.55*Math.sin(now*.0012+s.phase)**2;ctx.globalAlpha=tw*(.38+s.tint*.62);ctx.fillStyle=s.tint>.86?'#c7dcff':'#e4e9ff';ctx.beginPath();ctx.arc(s.x*w,s.y*h,s.r,0,Math.PI*2);ctx.fill()}ctx.globalAlpha=1
      const focus=selectedRef.current
      if(focus){
        const p=planets.find(x=>x.id===focus);if(p){const cx=w*.5,cy=h*.49,r=Math.min(w*.37,h*.36)*zoomRef.current,tr=focusTransitionRef.current,progress=tr?.id===focus?clamp((now-tr.started)/780,0,1):1,ease=1-(1-progress)**3,drawX=tr?.id===focus?tr.x+(cx-tr.x)*ease:cx,drawY=tr?.id===focus?tr.y+(cy-tr.y)*ease:cy,drawR=tr?.id===focus?tr.r+(r-tr.r)*ease:r;renderSphere(p,drawX,drawY,drawR,viewRef.current.lon+elapsedDays/p.period*Math.PI*2,viewRef.current.lat);ctx.strokeStyle=p.id==='earth'?'rgba(105,191,255,.2)':p.color+'35';ctx.lineWidth=2;ctx.beginPath();ctx.arc(drawX,drawY,drawR+4,0,Math.PI*2);ctx.stroke();hitsRef.current=[]}
      }else{
        const cx=w*.5,cy=h*.49,maxR=Math.min(w*.44,h*.36),dist=(au:number)=>maxR*Math.log1p(au)/AU_LOG
        hitsRef.current=[]
        // Asteroid belt glimmers between Mars and Jupiter.
        for(let i=0;i<530;i++){const theta=i*2.399963+now*.000002*(i%2?1:-1),au=2.08+(hash(i,6,8)-.5)*.48,rr=dist(au),px=cx+Math.cos(theta)*rr,py=cy+Math.sin(theta)*rr*.58;if(i%3===0){ctx.fillStyle=`rgba(190,177,157,${.12+hash(i,4,2)*.28})`;ctx.fillRect(px,py,1,1)}}
        for(const p of planets){
          ctx.beginPath();for(let n=0;n<=220;n++){const E=n/220*Math.PI*2,xOrb=p.a*(Math.cos(E)-p.e),yOrb=p.a*Math.sqrt(1-p.e*p.e)*Math.sin(E),peri=p.peri*DEG,node=p.node*DEG,inc=p.i*DEG,arg=peri-node,x=(Math.cos(node)*Math.cos(arg)-Math.sin(node)*Math.sin(arg)*Math.cos(inc))*xOrb+(-Math.cos(node)*Math.sin(arg)-Math.sin(node)*Math.cos(arg)*Math.cos(inc))*yOrb,y=(Math.sin(node)*Math.cos(arg)+Math.cos(node)*Math.sin(arg)*Math.cos(inc))*xOrb+(-Math.sin(node)*Math.sin(arg)+Math.cos(node)*Math.cos(arg)*Math.cos(inc))*yOrb,z=Math.sin(arg)*Math.sin(inc)*xOrb+Math.cos(arg)*Math.sin(inc)*yOrb,r=dist(Math.hypot(xOrb,yOrb)),px=cx+x/Math.max(p.a,1e-5)*r,py=cy+(y*.52-z*.8)/Math.max(p.a,1e-5)*r;if(n===0)ctx.moveTo(px,py);else ctx.lineTo(px,py)}ctx.closePath();ctx.strokeStyle='rgba(151,170,221,.16)';ctx.lineWidth=1;ctx.stroke()
        }
        const sunR=clamp(Math.min(w,h)*.041,23,43),pulse=1+Math.sin(now*.0015)*.035,sun=ctx.createRadialGradient(cx,cy,sunR*.18,cx,cy,sunR*2.8);sun.addColorStop(0,'rgba(255,238,157,.54)');sun.addColorStop(.25,'rgba(255,172,68,.24)');sun.addColorStop(1,'rgba(255,115,33,0)');ctx.fillStyle=sun;ctx.beginPath();ctx.arc(cx,cy,sunR*2.8,0,Math.PI*2);ctx.fill();const disc=ctx.createRadialGradient(cx-sunR*.34,cy-sunR*.4,1,cx,cy,sunR*pulse);disc.addColorStop(0,'#fff9d9');disc.addColorStop(.38,'#ffdf85');disc.addColorStop(.78,'#ff962f');disc.addColorStop(1,'#df541f');ctx.fillStyle=disc;ctx.beginPath();ctx.arc(cx,cy,sunR*pulse,0,Math.PI*2);ctx.fill();ctx.save();ctx.beginPath();ctx.arc(cx,cy,sunR*pulse*.94,0,Math.PI*2);ctx.clip();for(let i=0;i<52;i++){const a=hash(i,1,5)*Math.PI*2+now*.00008,dist=sunR*Math.sqrt(hash(i,3,8))*.78,px=cx+Math.cos(a)*dist,py=cy+Math.sin(a)*dist,blob=1+hash(i,4,4)*3;ctx.globalAlpha=.12+hash(i,5,3)*.22;ctx.fillStyle=i%3?'#ffb33e':'#fff0a3';ctx.beginPath();ctx.ellipse(px,py,blob*1.8,blob,a,0,Math.PI*2);ctx.fill()}ctx.globalAlpha=1;ctx.restore();ctx.strokeStyle='rgba(255,183,91,.25)';ctx.lineWidth=1.4;ctx.beginPath();ctx.ellipse(cx,cy,sunR*1.2,sunR*.72,now*.00012,Math.PI*.08,Math.PI*.94);ctx.stroke()
        const sorted=planets.map(p=>({p,pos:orbitalPosition(p,jd)})).sort((a,b)=>a.pos.z-b.pos.z)
        for(const {p,pos} of sorted){const rr=dist(pos.r),px=cx+pos.x/pos.r*rr,py=cy+(pos.y*.52-pos.z*.8)/pos.r*rr,rad=clamp(4+Math.log1p(p.radius/2439.7)*3.3,4,15);renderSphere(p,px,py,rad,elapsedDays/p.period*Math.PI*2);ctx.fillStyle='#e1e8ff';ctx.font='11px "DM Sans",sans-serif';ctx.textAlign='center';ctx.textBaseline='top';ctx.shadowColor='#02040b';ctx.shadowBlur=6;ctx.fillText(language==='ru'?p.ru:p.en,px,py+rad+5);ctx.shadowBlur=0;hitsRef.current.push({planet:p,x:px,y:py,r:Math.max(14,rad+8),radius:rad})}
      }
      if(focus){ctx.fillStyle='rgba(5,7,16,.25)';ctx.fillRect(0,h-58,w,58)}
    }
    frame=requestAnimationFrame(paint)
    return()=>{alive=false;cancelAnimationFrame(frame)}
  },[active,language])
  const onPointerDown=(e:ReactPointerEvent<HTMLCanvasElement>)=>{e.currentTarget.setPointerCapture(e.pointerId);dragRef.current={x:e.clientX,y:e.clientY,lon:viewRef.current.lon,lat:viewRef.current.lat}}
  const onPointerMove=(e:ReactPointerEvent<HTMLCanvasElement>)=>{const drag=dragRef.current;if(!drag)return;const selectedNow=selectedRef.current;if(selectedNow){viewRef.current.lon=drag.lon+(e.clientX-drag.x)*.009;viewRef.current.lat=clamp(drag.lat+(e.clientY-drag.y)*.009,-1.35,1.35)}}
  const onPointerUp=(e:ReactPointerEvent<HTMLCanvasElement>)=>{const drag=dragRef.current;dragRef.current=null;if(!drag||Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>8)return;if(!selectedRef.current){const rect=e.currentTarget.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top,target=[...hitsRef.current].reverse().find(h=>Math.hypot(h.x-x,h.y-y)<h.r);if(target){focusTransitionRef.current={id:target.planet.id,x:target.x,y:target.y,r:target.radius,started:performance.now()};viewRef.current={lon:0,lat:0};zoomRef.current=1;setZoom(1);setSelected(target.planet.id)}}}
  const onWheel=(e:ReactWheelEvent<HTMLCanvasElement>)=>{if(!selectedRef.current)return;e.preventDefault();const next=clamp(zoomRef.current*(e.deltaY<0?1.15:.87),.72,2.5);zoomRef.current=next;setZoom(next)}
  const cycleSpeed=()=>{const next=speed===1?10:speed===10?100:1;setSpeed(next)}
  return <section className={`space-scene ${active?'scene-visible':'scene-hidden'}`} aria-label={language==='ru'?'Солнечная система':'Solar system'}>
    <canvas ref={canvasRef} className="space-canvas" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={()=>{dragRef.current=null}} onWheel={onWheel}/>
    {selectedPlanet?<div className="space-panel"><button className="space-back" onClick={()=>setSelected(null)}><ArrowLeft size={15}/>{language==='ru'?'Солнечная система':'Solar system'}</button><div className="space-title"><i style={{background:selectedPlanet.color}}/><span>{name(selectedPlanet)}</span></div><p>{language==='ru'?selectedPlanet.descriptionRu:selectedPlanet.descriptionEn}</p><small>{language==='ru'?`Радиус ${selectedPlanet.radius.toLocaleString('ru-RU')} км · год ${selectedPlanet.period.toLocaleString('ru-RU')} дней`:`Radius ${selectedPlanet.radius.toLocaleString('en-US')} km · year ${selectedPlanet.period.toLocaleString('en-US')} days`}</small><small>{language==='ru'?'Зажмите и перетаскивайте планету; колесо мыши меняет масштаб.':'Drag the planet to rotate; use the wheel to zoom.'}</small>{selectedPlanet.id==='earth'&&<button className="space-atlas" onClick={openAtlas}>{language==='ru'?'Открыть атлас Земли':'Open Earth atlas'}</button>}</div>:<div className="space-panel system-panel"><span className="space-kicker">{language==='ru'?'СОЛНЕЧНАЯ СИСТЕМА':'SOLAR SYSTEM'}</span><b>{language==='ru'?'Планеты движутся по орбитам':'Planets follow their orbits'}</b><small>{language==='ru'?'Положения рассчитаны по элементам JPL. Масштаб орбит сжат для наглядности.':'Positions use JPL orbital elements. Orbit distances are compressed for clarity.'}</small><small className="space-date">{language==='ru'?'Дата модели':'Model date'} · {simulationDate.toLocaleDateString(language==='ru'?'ru-RU':'en-US',{year:'numeric',month:'short',day:'numeric'})}</small></div>}
    <div className="space-controls"><button onClick={()=>setSelected(null)} disabled={!selected} title={language==='ru'?'К орбитам':'Show orbits'}><ArrowLeft size={15}/></button><button onClick={()=>{viewRef.current={lon:0,lat:0};setZoom(1);zoomRef.current=1}} disabled={!selected} title={language==='ru'?'Сбросить вид':'Reset view'}><RotateCcw size={15}/></button><span className="space-divider"/><button onClick={()=>{const n=clamp(zoomRef.current*1.18,.72,2.5);zoomRef.current=n;setZoom(n)}} disabled={!selected}><Plus size={16}/></button><button onClick={()=>{const n=clamp(zoomRef.current/1.18,.72,2.5);zoomRef.current=n;setZoom(n)}} disabled={!selected}><Minus size={16}/></button><span className="space-divider"/><button onClick={()=>setPlaying(!playing)} title={playing?(language==='ru'?'Пауза':'Pause'):(language==='ru'?'Продолжить':'Resume')}>{playing?<Pause size={15}/>:<Play size={15}/>}</button><button className="space-speed" onClick={cycleSpeed}>{speed} {language==='ru'?'дн/с':'d/s'}</button></div>
    <button className="space-earth" onClick={openAtlas}><span className="earth-mini"/><span>{language==='ru'?'Земной глобус':'Earth atlas'}</span></button>
  </section>
}
