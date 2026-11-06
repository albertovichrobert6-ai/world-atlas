export function encodeDictationWav(parts:Float32Array[],sampleRate:number):ArrayBuffer {
  const total=parts.reduce((sum,part)=>sum+part.length,0),input=new Float32Array(total)
  let cursor=0;for(const part of parts){input.set(part,cursor);cursor+=part.length}
  const length=Math.floor(total*16000/sampleRate),buffer=new ArrayBuffer(44+length*2),view=new DataView(buffer)
  const label=(offset:number,text:string)=>{for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i))}
  label(0,'RIFF');view.setUint32(4,36+length*2,true);label(8,'WAVE');label(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);label(36,'data');view.setUint32(40,length*2,true)
  for(let i=0;i<length;i++){
    const start=Math.floor(i*sampleRate/16000),end=Math.min(total,Math.max(start+1,Math.floor((i+1)*sampleRate/16000)))
    let sum=0;for(let j=start;j<end;j++)sum+=input[j]
    const value=Math.max(-1,Math.min(1,sum/(end-start)));view.setInt16(44+i*2,Math.round(value*(value<0?32768:32767)),true)
  }
  return buffer
}
export const sampleRms=(samples:Float32Array)=>Math.sqrt(samples.reduce((sum,value)=>sum+value*value,0)/Math.max(1,samples.length))
