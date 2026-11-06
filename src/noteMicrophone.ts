export type MicrophoneCapture={stream:MediaStream;sampleRate:number;label:string;stop:()=>void}
export async function openNoteMicrophone(deviceId:string,onSamples:(samples:Float32Array,sampleRate:number)=>void):Promise<MicrophoneCapture>{
  const stream=await navigator.mediaDevices.getUserMedia({audio:{...(deviceId?{deviceId:{exact:deviceId}}:{}),channelCount:1,autoGainControl:true,echoCancellation:false,noiseSuppression:false},video:false})
  let context:AudioContext|undefined
  try{
    const track=stream.getAudioTracks()[0]
    if(!track||track.readyState!=='live')throw new Error('Microphone track unavailable')
    track.enabled=true
    context=new AudioContext({latencyHint:'interactive'});await context.resume()
    await context.audioWorklet.addModule('/note-pcm-worklet.js')
    const source=context.createMediaStreamSource(stream),processor=new AudioWorkletNode(context,'note-pcm'),silent=context.createGain()
    silent.gain.value=0;source.connect(processor);processor.connect(silent);silent.connect(context.destination)
    processor.port.onmessage=event=>onSamples(event.data,context!.sampleRate)
    let stopped=false
    return {stream,sampleRate:context.sampleRate,label:track.label,stop:()=>{if(stopped)return;stopped=true;processor.port.onmessage=null;processor.disconnect();source.disconnect();silent.disconnect();stream.getTracks().forEach(item=>item.stop());void context!.close().catch(()=>{})}}
  }catch(error){stream.getTracks().forEach(item=>item.stop());void context?.close().catch(()=>{});throw error}
}
