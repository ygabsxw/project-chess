const sounds = ['move', 'capture', 'check', 'promotion'] as const
type Sound = (typeof sounds)[number]
type Recording = { bytes: ArrayBuffer; url: string }
const downloads: Partial<Record<Sound, Promise<Recording>>> = {}
const recordings: Partial<Record<Sound, Recording>> = {}
const clips: Partial<Record<Sound, Promise<AudioBuffer>>> = {}
let context: AudioContext | undefined
let media: HTMLAudioElement | undefined
let playing: AudioBufferSourceNode | undefined
let latestRequest = 0
function loadRecording(sound: Sound) {
  downloads[sound] ??= fetch('/offline/' + sound + '.wav')
    .then((response) => {
      if (!response.ok) throw new Error('Não foi possível carregar o som do tabuleiro.')
      return response.arrayBuffer()
    })
    .then((bytes) => {
      const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }))
      const recording = { bytes, url }
      recordings[sound] = recording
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
      .catch((error) => {
        delete clips[sound]
        throw error
      })
    const [buffer] = await Promise.all([clips[sound], ready])
    if (request !== latestRequest) return
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.connect(audio.destination)
    source.onended = () => {
      source.disconnect()
      if (playing === source) playing = undefined
    }
    source.start()
    playing = source
    return true
  } catch (error) {
    if (request !== latestRequest) return
    console.warn('O navegador não reproduziu o som do tabuleiro.', error)
    return false
  }
}
