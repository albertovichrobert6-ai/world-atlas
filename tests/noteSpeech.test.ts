import test from 'node:test'
import assert from 'node:assert/strict'
import { encodeDictationWav, sampleRms } from '../src/notePcm.ts'
import { dictationSignal, transcribeNoteAudio } from '../server/noteSpeech.ts'

test('dictation audio resamples a browser microphone to mono 16 kHz PCM without losing level',()=>{
  const input=new Float32Array(48000);for(let i=0;i<input.length;i++)input[i]=.25*Math.sin(2*Math.PI*440*i/48000)
  const wav=Buffer.from(encodeDictationWav([input.subarray(0,20000),input.subarray(20000)],48000)),signal=dictationSignal(wav)
  assert.equal(signal.duration,1);assert.ok(signal.peak>.24&&signal.peak<.26);assert.ok(signal.rms>.17&&signal.rms<.18)
  assert.ok(sampleRms(input)>.17);assert.equal(wav.readUInt32LE(24),16000);assert.equal(wav.readUInt16LE(22),1);assert.equal(wav.readUInt16LE(34),16)
})
test('silence is rejected before running recognition and cannot create invented note text',async()=>{
  const wav=Buffer.from(encodeDictationWav([new Float32Array(32000)],16000))
  assert.equal(dictationSignal(wav).rms,0)
  assert.deepEqual(await transcribeNoteAudio(wav,'ru'),{text:'',silent:true})
})
test('recognition validates WAV data, duration and declared payload length before invoking the engine',()=>{
  assert.throws(()=>dictationSignal(Buffer.from('not an audio file')),/invalid_wav/)
  const wav=Buffer.from(encodeDictationWav([new Float32Array(16000)],16000))
  const wrongChannels=Buffer.from(wav);wrongChannels.writeUInt16LE(2,22);assert.throws(()=>dictationSignal(wrongChannels),/invalid_wav/)
  const wrongSize=Buffer.from(wav);wrongSize.writeUInt32LE(100,40);assert.throws(()=>dictationSignal(wrongSize),/invalid_wav/)
  const tooLong=Buffer.from(encodeDictationWav([new Float32Array(16000*31)],16000));assert.throws(()=>dictationSignal(tooLong),/invalid_wav/)
})
