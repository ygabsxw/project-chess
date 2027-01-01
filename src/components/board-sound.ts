const soundPreference = 'project-chess-move-sound'
type Sound = 'move' | 'capture'
type Clip = { buffer: AudioBuffer; offset: number }
const recordings: Partial<Record<Sound, Promise<ArrayBuffer>>> = {}
const clips: Partial<Record<Sound, Promise<Clip>>> = {}
let context: AudioContext | undefined
let playing: AudioBufferSourceNode | undefined
let latestRequest = 0
let sessionPreference = true

export function moveSoundEnabled() {
  try {
    return localStorage.getItem(soundPreference) !== 'off'
  } catch {
    return sessionPreference
  }
}

export function setMoveSound(enabled: boolean) {
  sessionPreference = enabled
  if (!enabled) {
    latestRequest++
    playing?.stop()
    playing = undefined
  }
  try {
    localStorage.setItem(soundPreference, enabled ? 'on' : 'off')
  } catch {
    // Storage may be unavailable in private or restricted browsing contexts.
  }
}

function loadRecording(sound: Sound) {
  recordings[sound] ??= fetch('/offline/' + sound + '.mp3')
    .then((response) => {
      if (!response.ok) throw new Error('Não foi possível carregar o som do tabuleiro.')
      return response.arrayBuffer()
    })
    .catch((error) => {
      delete recordings[sound]
      throw error
    })
  return recordings[sound]
}

export function preloadMoveSound() {
  if (moveSoundEnabled()) {
    void Promise.all([loadRecording('move'), loadRecording('capture')]).catch(() => {})
  }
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

export async function playMoveSound(capture = false) {
  if (!moveSoundEnabled()) return
  const sound: Sound = capture ? 'capture' : 'move'
  const request = ++latestRequest
  try {
    const audio = context ??= new AudioContext()
    const ready = audio.state === 'running' ? undefined : audio.resume()
    clips[sound] ??= loadRecording(sound)
      .then((bytes) => audio.decodeAudioData(bytes.slice(0)))
      .then((buffer) => ({ buffer, offset: findSoundStart(buffer) }))
      .catch((error) => {
        delete clips[sound]
        throw error
      })
    const [{ buffer, offset }] = await Promise.all([clips[sound], ready])
    if (request !== latestRequest || !moveSoundEnabled()) return
    playing?.stop()
    const source = audio.createBufferSource()
    source.buffer = buffer
    source.connect(audio.destination)
    source.onended = () => {
      source.disconnect()
      if (playing === source) playing = undefined
    }
    source.start(0, offset)
    playing = source
  } catch {
    // Audio support and autoplay policies must not interfere with board input.
  }
}
