const soundPreference = 'project-chess-move-sound'
let context: AudioContext | undefined
let sample: AudioBuffer | undefined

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

export function playMoveSound() {
  if (!moveSoundEnabled()) return
  try {
    const audio = context ??= new AudioContext()
    if (!sample) {
      // A short impact with two decaying resonances, like wood landing on a board.
      sample = audio.createBuffer(1, Math.ceil(audio.sampleRate * 0.075), audio.sampleRate)
      const wave = sample.getChannelData(0)
      for (let i = 0; i < wave.length; i++) {
        const t = i / audio.sampleRate
        const click = (Math.random() * 2 - 1) * 0.18 * Math.exp(-230 * t)
        const body = (Math.sin(2 * Math.PI * 480 * t) * 0.14 + Math.sin(2 * Math.PI * 920 * t) * 0.06)
          * Math.exp(-92 * t)
        wave[i] = (click + body) * Math.min(1, t / 0.001)
      }
    }
    const source = audio.createBufferSource()
    source.buffer = sample
    source.connect(audio.destination)
    if (audio.state === 'running') source.start()
    else void audio.resume().then(() => source.start()).catch(() => {})
  } catch {
    // Audio support and autoplay policies must not interfere with board input.
  }
}
