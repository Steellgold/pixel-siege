import { useEffect, useRef } from 'react'

import type { Game } from '../../game/core/game.ts'
import type { DropHud } from '../../shared/types/hud.ts'
import type { Settings } from '../../shared/types/settings.ts'

/** The owner's track, served from their CDN and never from the repository. */
const TRACK = 'https://cdn.gaetanhus.fr/thunderstruck.mp3'

/**
 * Plays that track from the orange light to the ground. If it does not load, the
 * game keeps its own theme.
 */
export function useDropMusic(
  game: Game | null,
  drop: DropHud | null,
  audio: Settings['audio'],
) {
  const track = useRef<HTMLAudioElement | null>(null)
  const playing =
    !!drop && !drop.opening && drop.light !== 'red' && drop.stage !== 'landed'
  const volume = audio.muted ? 0 : (audio.master * audio.music) / 10000

  useEffect(() => {
    if (!game) return
    const element = new Audio(TRACK)
    element.preload = 'auto'
    const found = () => {
      game.ownMusic = true
    }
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
    if (playing) void element.play().catch(() => {})
    else {
      element.pause()
      element.currentTime = 0
    }
  }, [game, playing, volume])
}
