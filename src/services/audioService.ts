import enSound from '../assets/audio/en.mp3'
import ralentiSound from '../assets/audio/ralenti.mp3'

const endAudio = new Audio(enSound)
const slowAudio = new Audio(ralentiSound)

let unlocked = false
let unlocking: Promise<void> | null = null
let audioGeneration = 0
let endGeneration = 0
let slowGeneration = 0
let audioContext: AudioContext | null = null

function getAudioContext() {
  if (!audioContext) {
    const AudioContextConstructor = window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioContextConstructor) throw new Error('Web Audio non disponible')
    audioContext = new AudioContextConstructor()
  }
  return audioContext
}

export function unlockAudio() {
  try {
    const ctx = getAudioContext()
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(err => console.error('Erreur de déverrouillage des bips', err))
    }
  } catch (err) {
    console.error('Erreur de déverrouillage des bips', err)
  }

  if (unlocked) return Promise.resolve()
  if (unlocking) return unlocking

  const generation = audioGeneration
  const endAtUnlock = endGeneration
  const slowAtUnlock = slowGeneration
  const attempt = (async () => {
    try {
      endAudio.muted = true
      slowAudio.muted = true
      await Promise.all([endAudio.play(), slowAudio.play()])
      if (generation === audioGeneration) {
        unlocked = true
      }
    } catch (err) {
      if (generation === audioGeneration || !(err instanceof DOMException && err.name === 'AbortError')) {
        console.error('Erreur de déverrouillage audio', err)
      }
    } finally {
      if (endAtUnlock === endGeneration) {
        endAudio.pause()
        endAudio.currentTime = 0
      }
      if (slowAtUnlock === slowGeneration) {
        slowAudio.pause()
        slowAudio.currentTime = 0
      }
      endAudio.muted = false
      slowAudio.muted = false
    }
  })()
  unlocking = attempt.finally(() => { unlocking = null })
  return unlocking
}

export function stopAudio() {
  audioGeneration++
  endGeneration++
  slowGeneration++
  endAudio.pause()
  slowAudio.pause()

  endAudio.currentTime = 0
  slowAudio.currentTime = 0
}

export function playExerciseFinished() {
  audioGeneration++
  endGeneration++
  endAudio.muted = false
  endAudio.currentTime = 0
  return endAudio.play()
}

export function playSlowDown() {
  audioGeneration++
  slowGeneration++
  slowAudio.muted = false
  slowAudio.currentTime = 0
  return slowAudio.play()
}

export async function playDoubleBeep() {
  const generation = audioGeneration
  const ctx = getAudioContext()
  if (ctx.state === 'suspended') await ctx.resume()
  if (generation !== audioGeneration) return

  const now = ctx.currentTime
  for (const [frequency, offset] of [[880, 0], [1174.66, 0.18]]) {
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.setValueAtTime(frequency, now + offset)
    gain.gain.setValueAtTime(0.15, now + offset)
    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.12)
    oscillator.connect(gain)
    gain.connect(ctx.destination)
    oscillator.start(now + offset)
    oscillator.stop(now + offset + 0.12)
  }
}