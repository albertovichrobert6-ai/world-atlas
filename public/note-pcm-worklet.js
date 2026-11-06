class NotePcmProcessor extends AudioWorkletProcessor {
  constructor(){super();this.samples=new Float32Array(4096);this.offset=0}
  process(inputs){
    const channel=inputs[0]?.[0]
    if(channel){for(let index=0;index<channel.length;index++){this.samples[this.offset++]=channel[index];if(this.offset===this.samples.length){this.port.postMessage(this.samples,[this.samples.buffer]);this.samples=new Float32Array(4096);this.offset=0}}}
    return true
  }
}
registerProcessor('note-pcm',NotePcmProcessor)
