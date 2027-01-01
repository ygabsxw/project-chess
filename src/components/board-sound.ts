const soundPreference = 'project-chess-move-sound'
let context: AudioContext | undefined
let moveSample: AudioBuffer | undefined
let captureSample: Promise<AudioBuffer> | undefined
let latestRequest = 0

export function moveSoundEnabled() {
  try {
    return localStorage.getItem(soundPreference) !== 'off'
  } catch {
    return true
  }
}

export function setMoveSound(enabled: boolean) {
  try {
    localStorage.setItem(soundPreference, enabled ? 'on' : 'off')
  } catch {
    // Storage may be unavailable in private or restricted browsing contexts.
  }
}

function loadCapture(audio: AudioContext) {
  captureSample ??= fetch('/offline/capture.mp3')
    .then((response) => {
      if (!response.ok) throw new Error('Não foi possível carregar o som de captura.')
      return response.arrayBuffer()
    })
    .then((bytes) => audio.decodeAudioData(bytes))
    .catch((error) => {
      captureSample = undefined
      throw error
    })
  return captureSample
}

function createMoveSample(audio: AudioContext) {
  // Shape the contact noise and the brief resonances of a solid wood surface.
  const duration = 0.048
  const { sampleRate } = audio
  const sample = audio.createBuffer(1, Math.ceil(sampleRate * duration), sampleRate)
  const wave = sample.getChannelData(0)
  const upperFilter = 1 - Math.exp(-2 * Math.PI * 3900 / sampleRate)
  const lowerFilter = 1 - Math.exp(-2 * Math.PI * 650 / sampleRate)
  let softenedNoise = 0
  let lowNoise = 0
  for (let i = 0; i < wave.length; i++) {
    const time = i / sampleRate
    const phase = 2 * Math.PI * time
    softenedNoise += upperFilter * (Math.random() * 2 - 1 - softenedNoise)
    lowNoise += lowerFilter * (softenedNoise - lowNoise)
    const contact = (softenedNoise - lowNoise) * 0.44 * Math.exp(-420 * time)
    const knock = (0.19 * Math.sin(phase * 296) + 0.13 * Math.sin(phase * 463))
      * Math.exp(-155 * time)
    const grain = 0.06 * Math.sin(phase * 784) * Math.exp(-310 * time)
    const fade = Math.min(1, time / 0.0006, (duration - time) / 0.006)
    wave[i] = (contact + knock + grain) * fade
  }
  return sample
}

export async function playMoveSound(capture = false) {
  if (!moveSoundEnabled()) return
  const request = ++latestRequest
  try {
    const audio = context ??= new AudioContext()
    const recording = loadCapture(audio)
    if (!capture) void recording.catch(() => {})
    const [sample] = await Promise.all([
      capture ? recording : (moveSample ??= createMoveSample(audio)),
      audio.state !== 'running' ? audio.resume() : undefined,
    ])
    if (request !== latestRequest || !moveSoundEnabled()) return
    const source = audio.createBufferSource()
    source.buffer = sample
    source.connect(audio.destination)
    source.start()
  } catch {
    // Audio support and autoplay policies must not interfere with board input.
  }
}
