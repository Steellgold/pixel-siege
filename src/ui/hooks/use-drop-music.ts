import { useEffect, useRef } from 'react'

import type { Game } from '../../game/core/game.ts'
import type { DropHud } from '../../shared/types/hud.ts'
import type { Settings } from '../../shared/types/settings.ts'

/** The owner's track, served from their CDN and never from the repository. */
const TRACK = 'https://cdn.gaetanhus.fr/thunderstruck.mp3'
/** Where the drums come in: the intro riff is for the cabin, this for the jump. */
const JUMP_AT = 28.8
/** A slow or silent CDN never holds the run longer than this. */
const PATIENCE = 8000
const AIRBORNE = ['exiting', 'freefall', 'canopy', 'landing']

let shared: HTMLAudioElement | null = null

function dropTrack() {
  if (!shared) {
    shared = new Audio(TRACK)
    shared.preload = 'auto'
  }
  return shared
}

/** Resolves once the track can play through, failed or ran out of time. */
export function loadDropTrack(): Promise<void> {
  const element = dropTrack()
  if (element.readyState >= 4) return Promise.resolve()
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      element.removeEventListener('canplaythrough', done)
      element.removeEventListener('error', done)
      resolve()
    }
    const timer = setTimeout(done, PATIENCE)
    element.addEventListener('canplaythrough', done)
    element.addEventListener('error', done)
    // A track that failed or was never fetched starts over.
    const { networkState: state } = element
    if (element.error || state === 0 || state === 3) element.load()
  })
}

/**
 * Plays the riff from the orange light, then cuts to the drums at the jump and
 * keeps going to the ground. If the track does not load, the game keeps its
 * own theme.
 */
export function useDropMusic(
  game: Game | null,
  drop: DropHud | null,
  audio: Settings['audio'],
) {
  const track = useRef<HTMLAudioElement | null>(null)
  const playing =
    !!drop && !drop.opening && drop.light !== 'red' && drop.stage !== 'landed'
  const airborne = !!drop && AIRBORNE.includes(drop.stage)
  const volume = audio.muted ? 0 : (audio.master * audio.music) / 10000

  useEffect(() => {
    if (!game) return
    const element = dropTrack()
    const found = () => {
      game.ownMusic = true
    }
    if (element.readyState >= 3) found()
    element.addEventListener('canplay', found)
    track.current = element
    return () => {
      element.removeEventListener('canplay', found)
      element.pause()
      track.current = null
    }
  }, [game])

  useEffect(() => {
    const element = track.current
    if (!element || !game?.ownMusic) return
    element.volume = volume
    if (playing) {
      if (airborne && element.currentTime < JUMP_AT) {
        element.currentTime = JUMP_AT
      }
      void element.play().catch(() => {})
    } else {
      element.pause()
      element.currentTime = 0
    }
  }, [game, playing, airborne, volume])
}
