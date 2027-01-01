const sounds = ['move', 'capture', 'check', 'promotion'] as const
type Sound = (typeof sounds)[number]
type Recording = { bytes: ArrayBuffer; url: string; offset: number }
type Clip = { buffer: AudioBuffer; offset: number }
const downloads: Partial<Record<Sound, Promise<Recording>>> = {}
const recordings: Partial<Record<Sound, Recording>> = {}
const clips: Partial<Record<Sound, Promise<Clip>>> = {}
let offlineDecoder: OfflineAudioContext | undefined
let context: AudioContext | undefined
let media: HTMLAudioElement | undefined
let playing: AudioBufferSourceNode | undefined
let latestRequest = 0
function loadRecording(sound: Sound) {
  downloads[sound] ??= fetch('/offline/' + sound + '.mp3')
    .then((response) => {
      if (!response.ok) throw new Error('Não foi possível carregar o som do tabuleiro.')
      return response.arrayBuffer()
    })
    .then((bytes) => {
      const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }))
      const recording = { bytes, url, offset: 0 }
      recordings[sound] = recording

      // Native playback can still use the complete recording if trim detection fails.
      void Promise.resolve().then(() => {
        offlineDecoder ??= new OfflineAudioContext(1, 1, 48000)
        return offlineDecoder.decodeAudioData(bytes.slice(0))
      }).then((buffer) => { recording.offset = findSoundStart(buffer) }).catch(() => {})
      return recording
    })
    .catch((error) => {
      delete downloads[sound]
      throw error
    })
  return downloads[sound]
}

export function preloadMoveSound() {
  void Promise.all(sounds.map(loadRecording)).catch(() => {})
}

function findSoundStart(buffer: AudioBuffer) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index))
  let peak = 0
  for (const samples of channels) {
    for (const value of samples) peak = Math.max(peak, Math.abs(value))
  }
  let first = buffer.length
  for (const samples of channels) {
    const index = samples.findIndex((value) => Math.abs(value) >= peak * 0.04)
    if (index >= 0) first = Math.min(first, index)
  }
  // Skip lead-in silence while retaining a few milliseconds before the impact.
  return first < buffer.length ? Math.max(0, first / buffer.sampleRate - 0.008) : 0
}

export async function playMoveSound(san: string) {
  const sound: Sound = san.includes('=') ? 'promotion'
    : /[+#]$/.test(san) ? 'check'
      : san.includes('x') ? 'capture' : 'move'
  const request = ++latestRequest
  const recording = recordings[sound]

  playing?.stop()
  if (recording) {
    try {
      const element = media ??= new Audio()
      // Restart the native player when consecutive moves use the same recording.
      if (element.src === recording.url) element.load()
      else element.src = recording.url
      element.currentTime = recording.offset
      // Call play in the input event, before awaiting any browser work.
      await element.play()
      return request === latestRequest ? true : undefined
    } catch {
      if (request !== latestRequest) return
    }
  }

  media?.pause()
  try {
    const audio = context ??= new AudioContext()
    const ready = audio.state === 'running' ? undefined : audio.resume()
    clips[sound] ??= loadRecording(sound)
      .then(({ bytes }) => audio.decodeAudioData(bytes.slice(0)))
      .then((buffer) => ({ buffer, offset: findSoundStart(buffer) }))
      .catch((error) => {
        delete clips[sound]
        throw error
      })
    const [{ buffer, offset }] = await Promise.all([clips[sound], ready])
    if (request !== latestRequest) return
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.connect(audio.destination)
    source.onended = () => {
      source.disconnect()
      if (playing === source) playing = undefined
    }
    source.start(0, offset)
    playing = source
    return true
  } catch (error) {
    if (request !== latestRequest) return
    console.warn('O navegador não reproduziu o som do tabuleiro.', error)
    return false
  }
}
