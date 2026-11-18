import { useEffect, useRef, useState } from 'react'

export const ringMusicBands = 16
type MusicError = 'file' | 'capture' | 'noAudio' | 'unsupported'

export function useRingMusic(enabled: boolean) {
  const disc = useRef<SVGGElement>(null)
  const cleanup = useRef<(() => void) | null>(null)
  const [track, setTrack] = useState('')
  const [error, setError] = useState<MusicError>()
  const [connecting, setConnecting] = useState(false)
  const [deviceAudio, setDeviceAudio] = useState(false)
  const [artwork, setArtwork] = useState<Blob|null>(null)

  function stop() {
    cleanup.current?.()
    setTrack('')
    setError(undefined)
    setConnecting(false)
    setDeviceAudio(false)
    setArtwork(null)
  }

  useEffect(() => {
    if (!enabled) stop()
    return () => cleanup.current?.()
  }, [enabled])

  async function play(file?: File) {
    stop()
    const element = disc.current
    if (!enabled || !element) return
    if (!file && !navigator.mediaDevices?.getDisplayMedia) {
      setError('unsupported')
      return
    }
    const url = file ? URL.createObjectURL(file) : undefined
    const audio = url ? new Audio(url) : undefined
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    let rotation: Animation | undefined
    let frame = 0
    const dispose = () => {
      cleanup.current = null
      cancelAnimationFrame(frame)
      rotation?.cancel()
      if (audio) {
        audio.onended = null
        audio.onerror = null
        audio.pause()
        audio.removeAttribute('src')
        audio.load()
      }
      if (url) URL.revokeObjectURL(url)
      stream?.getTracks().forEach(track=>track.stop())
      if (context) void context.close().catch(() => {})
      element.removeAttribute('data-music-active')
      element.style.removeProperty('--ac-ring-pulse')
      for (let band = 0; band < ringMusicBands; band++) {
        element.style.removeProperty(`--ac-ring-band-${band}`)
        element.style.removeProperty(`--ac-ring-tail-${band}`)
      }
    }
    cleanup.current = dispose
    const fail = (reason: MusicError) => {
      if (cleanup.current !== dispose) return
      stop()
      setError(reason)
    }
    const ended = () => {
      if (cleanup.current === dispose) stop()
    }
    if (audio) {
      audio.onended = ended
      audio.onerror = () => fail('file')
    }
    try {
      if (!file) {
        setConnecting(true)
        const options: DisplayMediaStreamOptions & {systemAudio:'include'} = {
          video:{displaySurface:'monitor'},
          audio:true,
          systemAudio:'include',
        }
        stream = await navigator.mediaDevices.getDisplayMedia(options)
        if (cleanup.current !== dispose) {
          stream.getTracks().forEach(track=>track.stop())
          return
        }
        if (!stream.getAudioTracks().some(track=>track.readyState==='live')) {
          fail('noAudio')
          return
        }
        for (const track of stream.getTracks()) {
          track.addEventListener('ended',ended,{once:true})
          if (track.kind==='video') track.enabled=false
        }
      }
      context = new AudioContext()
      const analyser = context.createAnalyser()
      analyser.fftSize = 4096
      analyser.minDecibels = -82
      analyser.maxDecibels = -18
      analyser.smoothingTimeConstant = .18
      if (audio && file) {
        context.createMediaElementSource(audio).connect(analyser)
        analyser.connect(context.destination)
        setTrack(file.name)
        await Promise.all([context.resume(),audio.play()])
      } else if (stream) {
        context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(analyser)
        await context.resume()
      }
      if (cleanup.current !== dispose) return
      setConnecting(false)
      setDeviceAudio(Boolean(stream))
      if (file) {
        void import('music-metadata').then(async ({parseBlob,selectCover})=>{
          const cover = selectCover((await parseBlob(file,{duration:false})).common.picture)
          if (cover && cleanup.current === dispose) {
            setArtwork(new Blob([new Uint8Array(cover.data)],{type:cover.format}))
          }
        }).catch(()=>{})
      }

      const spectrum = new Uint8Array(analyser.frequencyBinCount)
      const samples = new Float32Array(1024)
      const binHz = context.sampleRate / analyser.fftSize
      const ranges = Array.from({length:ringMusicBands}, (_,band)=>{
        const start = Math.max(1,Math.floor(30 * 400 ** (band / ringMusicBands) / binHz))
        const end = Math.min(spectrum.length,Math.max(start+1,Math.ceil(30 * 400 ** ((band+1) / ringMusicBands) / binHz)))
        return {start,end,level:0,baseline:0,tail:0,lastScale:40,lastTail:40,property:`--ac-ring-band-${band}`,tailProperty:`--ac-ring-tail-${band}`}
      })
      const spin = element.animate(
        [{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}],
        {duration:12000,iterations:Infinity},
      )
      spin.pause()
      rotation = spin
      element.setAttribute('data-music-active','')
      let spinning = false
      let lastAudible = -Infinity
      let speed = 0
      let loudness = 0
      let lastPulse = 0
      let previous = performance.now()
      function animate(now: number) {
        frame = requestAnimationFrame(animate)
        const elapsed = now-previous
        if (elapsed<32) return
        previous = now
        analyser.getByteFrequencyData(spectrum)
        analyser.getFloatTimeDomainData(samples)
        let power = 0
        for (const sample of samples) power += sample*sample
        const rms = Math.sqrt(power/samples.length)
        const gain = rms / (rms+.065)
        loudness += (gain-loudness)*(1-Math.exp(-elapsed/(gain>loudness?25:120)))
        const pulse = Math.round(42 * (gain*.65+loudness*.35))
        if (pulse!==lastPulse) {
          lastPulse=pulse
          element!.style.setProperty('--ac-ring-pulse',String(pulse/40))
        }
        let bass = 0
        const baselineResponse = 1-Math.exp(-elapsed/230)
        const rise = 1-Math.exp(-elapsed/16)
        const fall = 1-Math.exp(-elapsed/95)
        const follow = 1-Math.exp(-elapsed/110)
        for (const [band, range] of ranges.entries()) {
          let total = 0
          let peak = 0
          for (let bin = range.start; bin < range.end; bin++) {
            total += spectrum[bin]
            peak = Math.max(peak,spectrum[bin])
          }
          const average = total / Math.max(1,range.end-range.start)
          const energy = Math.max(0,(average*.45+peak*.55)/255-.12)
          const attack = Math.max(0,energy-range.baseline)
          range.baseline += (energy-range.baseline)*baselineResponse
          const target = Math.min(1,energy*.85+attack*(band<5?1.65:1.25))
          range.level += (target-range.level)*(target>range.level?rise:fall)
          range.tail += (range.level-range.tail)*follow
          const scale = 40+Math.round(66*range.level*loudness)
          if (scale!==range.lastScale) {
            range.lastScale=scale
            element!.style.setProperty(range.property,String(scale/40))
          }
          const tailScale = 40+Math.round(66*range.tail*loudness)
          if (tailScale!==range.lastTail) {
            range.lastTail=tailScale
            element!.style.setProperty(range.tailProperty,String(tailScale/40))
          }
          if (band<5) bass = Math.max(bass,range.level)
        }
        if (rms>.0008) lastAudible = now
        // Capture streams don't expose the player's pause state. Allow short
        // gaps between beats before treating the input as silent.
        if (!audio?.paused && now-lastAudible<480) {
          const targetSpeed = (5+loudness*(8+21*bass))/30
          const nextSpeed = spinning ? speed+(targetSpeed-speed)*baselineResponse : targetSpeed
          if (!spinning || Math.abs(nextSpeed-spin.playbackRate)>.025) spin.updatePlaybackRate(nextSpeed)
          speed = nextSpeed
          if (!spinning) spin.play()
          spinning = true
        } else if (spinning) {
          spin.pause()
          spinning = false
        }
      }
      frame = requestAnimationFrame(animate)
    } catch (cause) {
      if (!file && cause instanceof DOMException && cause.name==='NotAllowedError') ended()
      else fail(file?'file':'capture')
    }
  }
  return {disc, track, artwork, error, connecting, deviceAudio, play, stop}
}
