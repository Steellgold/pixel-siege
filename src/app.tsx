import { useEffect, useRef, useState } from 'react'
import { CORE_EVENTS, GAME_STATES } from './game/core/constants.ts'
import { Game } from './game/core/game.ts'
import { RoyWallet } from './game/net/roy-wallet.ts'
import { KingdomMap } from './game/world/royaume/kingdom-map.ts'
import { zoneAt } from './game/world/royaume/zones.ts'
import { World } from './game/world/world.ts'
import { mapPlan } from './game/world/hud-minimap.ts'
import { DIFFICULTIES, squadDifficulty } from './game/data/difficulties.ts'
import { WEAPONS } from './game/data/weapons.ts'
import type { SavedGame } from './shared/types/saved-game.ts'
import { PROGRESSION_EVENTS } from './game/systems/progression/progression-system.ts'
import { bestiaryEntries } from './bestiary-view.ts'
import {
  saveZombieKill,
  saveZombieSeen,
  useBestiary,
} from './ui/hooks/use-bestiary.ts'
import { DiscoveryPopup } from './ui/components/discovery-popup.tsx'
import { saveBestScore, useBestScores } from './ui/hooks/use-best-scores.ts'
import {
  deleteGame,
  loadGame,
  saveGame,
  useSavedGames,
} from './ui/hooks/use-saved-games.ts'
import { saveWeaponKill, useWeaponKills } from './ui/hooks/use-weapon-kills.ts'
import { useChat } from './ui/hooks/use-chat.ts'
import { useKey } from './ui/hooks/use-key.ts'
import { useVoice } from './ui/hooks/use-voice.ts'
import { ChatBox } from './ui/components/chat-box.tsx'
import type { DiscordProfile } from './ui/hooks/use-discord-session.ts'
import { VoiceStatus } from './ui/components/voice-status.tsx'
import { Panorama } from './ui/components/panorama.tsx'
import { TouchControls } from './ui/components/touch-controls.tsx'
import { RotateScreen } from './ui/components/rotate-screen.tsx'
import { enterLandscape, useTouchScreen } from './ui/hooks/use-touch-screen.ts'
import type { BindableAction } from './shared/constants/controls.ts'
import { lastCode, useLobby } from './ui/hooks/use-lobby.ts'
import { useGameState } from './ui/hooks/use-game-state.ts'
import { useInterfaceSounds } from './ui/hooks/use-interface-sounds.ts'
import { useKeyLabels } from './ui/hooks/use-key-labels.ts'
import {
  currentSettings,
  saveSettings,
  useSettings,
} from './ui/hooks/use-settings.ts'
import { EndScreen } from './ui/screens/end-screen.tsx'
import { Hud } from './ui/screens/hud.tsx'
import { DropOverlay, NightVision } from './ui/components/drop-overlay.tsx'
import { loadDropTrack, useDropMusic } from './ui/hooks/use-drop-music.ts'
import { LobbyScreen } from './ui/screens/lobby-screen.tsx'
import type { HudSnapshot, HudUpdate } from './ui/screens/hud-types.ts'
import { LoadingScreen } from './ui/screens/loading-screen.tsx'
import { MenuScreen } from './ui/screens/menu-screen.tsx'
import { MissileTargeting } from './ui/screens/missile-targeting.tsx'
import { ModsScreen } from './ui/screens/mods-screen.tsx'
import { ShopScreen } from './ui/screens/shop-screen.tsx'
import { PauseScreen } from './ui/screens/pause-screen.tsx'
import type { Wardrobe } from './ui/screens/wardrobe-screen.tsx'
import { saveWardrobe, useWardrobe } from './ui/hooks/use-wardrobe.ts'
import {
  DEFAULT_LOOK,
  LOCKED_PIECES,
  WARDROBE_COLLECTIONS,
  WARDROBE_SLOTS,
} from './game/data/wardrobe.ts'
import { WebglScreen } from './ui/screens/webgl-screen.tsx'

function reportSaveError(error: unknown) {
  console.error('Cannot reach the saved games', error)
}

// The map of the kingdom is always the same one.
const MAP_SEED = 'ROYAUME-001'

// Plain values for the menu: the UI never imports game data itself.
const MENU_DIFFICULTIES = Object.values(DIFFICULTIES).map((difficulty) => ({
  id: difficulty.id,
  label: difficulty.label,
  weapons: difficulty.start.map(
    (id) => WEAPONS.find((weapon) => weapon.id === id)!.name,
  ),
  count: difficulty.count,
  health: difficulty.hp,
  damage: difficulty.dmg,
  loot: difficulty.loot,
  score: difficulty.scoreMul,
}))

declare global {
  interface Window {
    /** Dev-only handle of the running game. */
    __pixelSiegeGame?: Game
  }
}

// A run without waves has nothing to show.
const NO_RUN = {
  wave: 0,
  waveCount: 0,
  score: 0,
  kills: 0,
  difficulty: '',
  seed: '',
}

/** Set once an arrival has been watched: it can then be skipped. */
const DROP_SEEN = 'pixel-siege:arrival-seen'

function toggleMute() {
  const settings = currentSettings()
  const { audio } = settings
  saveSettings({ ...settings, audio: { ...audio, muted: !audio.muted } })
}

function saveFullscreen(fullscreen: boolean) {
  const settings = currentSettings()
  saveSettings({ ...settings, display: { ...settings.display, fullscreen } })
}

/** The HUD of a run: only what the game publishes, nothing made up. */
function hudSnapshot(live: HudUpdate): HudSnapshot {
  const {
    heading,
    position,
    health,
    guard,
    hurt,
    dead,
    launcher,
    weapons,
    pickup,
    minimap,
    run,
    chestInReach,
    crateInReach,
    swaps,
    credits,
    machine,
    order,
    upgrade,
    life,
    scope,
  } = live
  return {
    scope,
    heading,
    position,
    zone: zoneAt(position.x, position.z),
    dead,
    launcher,
    weapons,
    pickup,
    run: run ?? undefined,
    boss: run?.boss,
    announcement: run?.announcement,
    notice: run?.notice ?? null,
    chestInReach,
    crateInReach,
    swaps,
    credits,
    machine,
    order,
    upgrade,
    life,
    vitals: { health, guard },
    hurt,
    minimap: {
      ...minimap,
      chests: run?.chests ?? [],
      enemies: run?.enemies ?? [],
    },
    crosshair: { spread: 0.2 },
  }
}

export function App({ profile }: { profile: DiscordProfile | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [game, setGame] = useState<Game | null>(null)
  const [wallet] = useState(() => new RoyWallet())
  const [roy, setRoy] = useState<number | null>(null)
  const [maps] = useState(() => new KingdomMap())
  const [mapError, setMapError] = useState(false)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const saveId = useRef<string | null>(null)
  const saving = useRef<Promise<void>>(Promise.resolve())
  /** A run started over is not flown in again. */
  const onFoot = useRef(false)
  /** Save the next run starts from. */
  const resumed = useRef<{ id: string; game: SavedGame } | null>(null)
  const [live, setLive] = useState<HudUpdate | null>(null)
  const [settings, setSettings] = useSettings()
  const keyLabel = useKeyLabels()
  const savedWardrobe = useWardrobe()
  const [wardrobe, setWardrobe] = useState<Wardrobe | null>(null)
  const [difficulty, setDifficulty] = useState('normal')
  const state = useGameState(game)
  const bestiary = bestiaryEntries(useBestiary())
  /** Variants met for the first time, still to be announced, in order. */
  const [discoveries, setDiscoveries] = useState<string[]>([])
  const [focusZombie, setFocusZombie] = useState<string>()
  // The sheet asked for is opened once: the next pause starts on its menu.
  if (focusZombie && state === GAME_STATES.PLAYING) setFocusZombie(undefined)
  const announced = bestiary.find(({ id }) => id === discoveries[0])
  const nextDiscovery = () => setDiscoveries((queue) => queue.slice(1))
  const screen = useTouchScreen()
  const bestScores = useBestScores()
  const weaponKills = useWeaponKills()
  const savedGames = useSavedGames()

  useEffect(() => {
    // A finished run is not to be resumed.
    if (state === GAME_STATES.END && saveId.current) {
      deleteGame(saveId.current).catch(reportSaveError)
      saveId.current = null
    }
  }, [state])

  const score = live?.run?.score
  useEffect(() => {
    if (state === GAME_STATES.END && score) saveBestScore(difficulty, score)
  }, [state, score, difficulty])
  const { session, lobby, error, host, join, leave } = useLobby((message) => {
    if (message.type === 'start-run') {
      // Still on the end screen of the previous run.
      if (game!.state === GAME_STATES.END) game!.returnToMenu()
      void play(message.seed, message.difficulty)
    } else if (message.type === 'closed') {
      quitRun()
    }
  })

  // Chat and voice only exist between players.
  const online = lobby ? session : null
  const chat = useChat(online)
  const voice = useVoice(game, online, settings.voice)
  const [typingIn, setTypingIn] = useState<string | null>(null)
  // The chat closes by itself when the screen under it changes.
  if (typingIn && typingIn !== state) setTypingIn(null)
  const chatOpen = !!online && typingIn === state
  const canChat = !!online && settings.chat.enabled

  function toggleVoice() {
    const { voice } = settings
    setSettings({ ...settings, voice: { ...voice, enabled: !voice.enabled } })
  }

  function openChat() {
    game!.setTyping(true)
    setTypingIn(game!.state)
  }

  function closeChat() {
    setTypingIn(null)
    game!.setTyping(false)
  }

  // In a run the keys go through the game; the lobby has no run to ask.
  useKey(
    settings.controls.bindings['open-chat'],
    canChat && state === GAME_STATES.MENU ? openChat : undefined,
  )
  useKey(
    settings.controls.bindings['toggle-voice'],
    online && state === GAME_STATES.MENU ? toggleVoice : undefined,
  )
  // Subscribed on every render: the handlers read the current choices.
  useEffect(() => {
    const stops = [
      game?.events.on(CORE_EVENTS.CHAT_REQUESTED, () => {
        if (canChat) openChat()
      }),
      game?.events.on(CORE_EVENTS.VOICE_TOGGLE_REQUESTED, () => {
        if (online) toggleVoice()
      }),
    ]
    return () => stops.forEach((stop) => stop?.())
  })

  /** Back to the menu from wherever the run of a session stands. */
  function quitRun() {
    if (game!.state === GAME_STATES.TARGETING) game!.closeTargeting()
    if (game!.state === GAME_STATES.MODS) game!.closeMods()
    if (game!.state === GAME_STATES.SHOP) game!.closeShop()
    if (game!.state === GAME_STATES.PLAYING) game!.pause()
    if (game!.state === GAME_STATES.PAUSED) game!.abandonRun()
    if (game!.state === GAME_STATES.END) game!.returnToMenu()
  }

  useEffect(() => {
    // Developer helpers: `?seed=ABC&overview&hour=22&weather=storm&equipment=balaclava,hoodie`.
    const params = new URLSearchParams(window.location.search)
    let created: Game
    try {
      created = new Game({
        canvas: canvasRef.current!,
        width: window.innerWidth,
        height: window.innerHeight,
        seed: params.get('seed') || MAP_SEED,
        world: new World({ generator: maps }),
        wallet,
        overview: params.has('overview'),
        sky: {
          hour: params.has('hour') ? Number(params.get('hour')) : undefined,
          weather: params.get('weather') ?? undefined,
        },
      })
    } catch (error) {
      console.error('Cannot start the game', error)
      setFailed(true)
      return undefined
    }
    const unsubscribe = created.events.on(CORE_EVENTS.HUD_UPDATED, setLive)
    const unsubscribeSave = created.events.on(
      PROGRESSION_EVENTS.WAVE_STARTED,
      () => {
        void wallet.refresh()
        const save = created.snapshotSave()
        if (!save) return
        // One after the other: two first saves would make two games.
        saving.current = saving.current
          .then(async () => {
            saveId.current = await saveGame(saveId.current, save)
          })
          .catch(reportSaveError)
      },
    )
    const unsubscribeKills = created.events.on(
      CORE_EVENTS.WEAPON_KILL,
      ({ weaponId }: { weaponId: string }) => saveWeaponKill(weaponId),
    )
    const unsubscribeSeen = created.events.on(
      CORE_EVENTS.ZOMBIE_SEEN,
      ({ kind, wave }: { kind: string; wave: number }) => {
        if (!saveZombieSeen(kind, wave)) return
        // The base zombie is no variant: it is only recorded.
        if (kind === 'zombie-standard') return
        created.playInterfaceSound('discovery')
        setDiscoveries((queue) => [...queue, kind])
      },
    )
    const unsubscribeZombieKills = created.events.on(
      CORE_EVENTS.ZOMBIE_KILLED,
      ({ kind }: { kind: string }) => saveZombieKill(kind),
    )
    const handleResize = () =>
      created.resize(window.innerWidth, window.innerHeight)
    window.addEventListener('resize', handleResize)
    const unsubscribeMute = created.events.on(
      CORE_EVENTS.MUTE_TOGGLED,
      toggleMute,
    )
    // Closing the tab: the last state of an online run goes first.
    const flush = () => created.flushCheckpoint()
    window.addEventListener('pagehide', flush)
    created.start()
    let disposed = false
    if (params.has('overview')) {
      maps
        .load(created.seed)
        .then(() => {
          if (disposed) return
          created.startRun()
        })
        .catch((error: unknown) => console.error('Cannot load the map', error))
    }
    setGame(created)
    setWardrobe({
      slots: WARDROBE_SLOTS,
      collections: WARDROBE_COLLECTIONS,
      locked: LOCKED_PIECES,
      defaults: DEFAULT_LOOK,
      createPreview: (canvas) => created.createWardrobePreview(canvas),
    })
    if (import.meta.env.DEV) {
      // Dev-only handle read by the in-engine character verification tool
      // (tools/character/verify-character-in-engine.ts). The production
      // build drops the branch.
      window.__pixelSiegeGame = created
    }

    return () => {
      disposed = true
      window.removeEventListener('resize', handleResize)
      window.removeEventListener('pagehide', flush)
      unsubscribe()
      unsubscribeKills()
      unsubscribeSeen()
      unsubscribeZombieKills()
      unsubscribeSave()
      unsubscribeMute()
      if (import.meta.env.DEV && window.__pixelSiegeGame === created) {
        delete window.__pixelSiegeGame
      }
      created.dispose()
    }
  }, [maps, wallet])

  // The casino moves the balance too: read again on every return to the menu.
  useEffect(() => {
    if (state !== GAME_STATES.MENU) return
    void wallet.refresh().then(() => setRoy(wallet.balance))
  }, [wallet, state])

  useEffect(() => {
    if (game) game.input.touch = screen.touch
  }, [game, screen.touch])

  // An upright screen is covered: the run waits under it.
  useEffect(() => {
    if (screen.portrait && state === GAME_STATES.PLAYING) game!.pause()
  }, [game, state, screen.portrait])

  useEffect(() => {
    game?.applySettings(settings, window.devicePixelRatio)
  }, [game, settings])

  // Asked right after the click on the switch, as the browser requires.
  const { fullscreen } = settings.display
  useEffect(() => {
    if (fullscreen === Boolean(document.fullscreenElement)) return
    const change = fullscreen
      ? document.documentElement.requestFullscreen?.()
      : document.exitFullscreen?.()
    // Refused after a reload: the switch then turns itself off.
    change?.catch(() => saveFullscreen(false))
  }, [fullscreen])

  // Escape or F11 leaves the full screen without the switch.
  useEffect(() => {
    const follow = () => saveFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', follow)
    return () => document.removeEventListener('fullscreenchange', follow)
  }, [])

  useInterfaceSounds(game)

  // A menu over the run needs the mouse back.
  useEffect(() => {
    if (
      state === GAME_STATES.PAUSED ||
      state === GAME_STATES.MODS ||
      state === GAME_STATES.END
    ) {
      game!.input.exitPointerLock()
    }
  }, [game, state])

  async function play(seed: string, chosen = difficulty) {
    setLive(null)
    setDifficulty(chosen)
    setMapError(false)
    setLoading(true)
    // Asked now: the browser only grants it right after the click.
    if (screen.touch) enterLandscape()
    game!.input.requestPointerLock()
    try {
      // The jump track is waited for here so it is ready at the door.
      await Promise.all([maps.load(seed), loadDropTrack()])
      game!.setLook(savedWardrobe.look)
      const flown = !onFoot.current && !resumed.current
      onFoot.current = false
      game!.startRun(seed, {
        drop: flown
          ? { skippable: localStorage.getItem(DROP_SEEN) !== null }
          : null,
        difficulty: chosen as keyof typeof DIFFICULTIES,
        session,
      })
      const save = resumed.current
      resumed.current = null
      saveId.current = save?.id ?? null
      game!.startWaves(save?.game)
      await Promise.all([game!.characterReady, game!.weaponReady])
    } catch (error) {
      console.error('Cannot start the run', error)
      game!.input.exitPointerLock()
      setMapError(true)
    } finally {
      setLoading(false)
    }
  }

  async function resumeGame(id: string) {
    try {
      const saved = await loadGame(id)
      if (!saved) return
      resumed.current = { id, game: saved }
      session.send({
        type: 'start-run',
        seed: saved.seed,
        difficulty: saved.difficulty,
      })
    } catch (error) {
      reportSaveError(error)
    }
  }

  function resume() {
    if (screen.touch) enterLandscape()
    game!.resume()
    game!.input.requestPointerLock()
  }

  const inRun =
    state === GAME_STATES.PLAYING ||
    state === GAME_STATES.PAUSED ||
    state === GAME_STATES.MODS ||
    state === GAME_STATES.TARGETING ||
    state === GAME_STATES.SHOP
  const arriving = inRun && !!live?.drop
  const walking = live?.drop?.stage === 'landed'
  // Seen once: from the next run on it may be skipped.
  const wasArriving = useRef(false)
  useEffect(() => {
    if (wasArriving.current && !live?.drop) {
      localStorage.setItem(DROP_SEEN, '1')
    }
    wasArriving.current = !!live?.drop
  }, [live])
  useDropMusic(game, live?.drop ?? null, settings.audio)

  const { bindings } = settings.controls
  const badge = profile ? { ...profile, roy } : undefined
  const firstKey = (codes: readonly string[]) =>
    codes[0] ? keyLabel(codes[0]).toUpperCase() : '—'
  const snapshot = live && hudSnapshot(live)

  if (failed) return <WebglScreen />

  return (
    <>
      <canvas className="app-canvas" ref={canvasRef} />
      {inRun && live?.nightVision && <NightVision />}
      {arriving && live.drop && (
        <DropOverlay
          drop={live.drop}
          touch={screen.touch}
          jumpKey={firstKey(bindings.jump)}
          skipKey={firstKey(bindings.interact)}
          visionKey={firstKey(bindings['toggle-night-vision'])}
          onAct={() => game!.dropAction()}
          onSkip={() => game!.skipDrop()}
        />
      )}
      {inRun && snapshot && (!arriving || walking) && (
        <>
          <Hud
            snapshot={snapshot}
            playerName={profile?.name}
            settings={settings.hud}
            interactKey={firstKey(bindings.interact)}
            fps={settings.display.showFps ? live.fps : undefined}
            onSelectWeapon={
              screen.touch
                ? (slot) =>
                    game!.input.pressTouch(`weapon-${slot}` as BindableAction)
                : undefined
            }
          />
        </>
      )}
      {state === GAME_STATES.PLAYING && announced?.discovered && (
        <DiscoveryPopup
          key={announced.id}
          zombie={announced}
          keyName={screen.touch ? undefined : keyLabel('KeyI')}
          onClose={nextDiscovery}
          onOpen={() => {
            setFocusZombie(announced.id)
            nextDiscovery()
            game!.pause()
          }}
        />
      )}
      {screen.touch && state === GAME_STATES.PLAYING && live && (
        <TouchControls
          input={game!.input}
          arrival={arriving && !walking ? live.drop!.stage : undefined}
          interact={
            !!(
              live.launcher?.inRange ||
              live.machine ||
              live.crateInReach ||
              live.upgrade ||
              live.order ||
              live.pickup ||
              live.chestInReach
            )
          }
          online={!!online}
        />
      )}
      {state === GAME_STATES.TARGETING && live && (
        <MissileTargeting
          limit={live.mapLimit}
          {...mapPlan(game!.world)}
          position={live.position}
          onFire={(target) => game!.closeTargeting(target)}
          onCancel={() => game!.closeTargeting()}
        />
      )}
      {state === GAME_STATES.SHOP && (live?.order || live?.upgrade) && (
        <ShopScreen
          order={live.order}
          upgrade={live.upgrade}
          credits={live.credits}
          multiplayer={!!lobby}
          onBuy={(index) => game!.orderSupply(index)}
          onUpgrade={(slot) => game!.upgradeWeapon(slot)}
          onClose={() => game!.closeShop()}
        />
      )}
      {state === GAME_STATES.MENU && !lobby && <Panorama />}
      {state === GAME_STATES.MENU && game && lobby && (
        <LobbyScreen
          lobby={lobby}
          profile={badge}
          difficulty={DIFFICULTIES[squadDifficulty(lobby.players)]}
          onStart={() =>
            session.send({
              type: 'start-run',
              seed: MAP_SEED,
              difficulty: squadDifficulty(lobby.players),
            })
          }
          settings={settings}
          onSettingsChange={setSettings}
          chatKey={firstKey(settings.controls.bindings['open-chat'])}
          onLeave={leave}
        />
      )}
      {state === GAME_STATES.MENU && game && !lobby && (
        <MenuScreen
          bestiary={bestiary}
          multiplayer={{ onHost: host, onJoin: join, previousCode: lastCode() }}
          profile={badge}
          difficulties={MENU_DIFFICULTIES}
          bestScores={bestScores}
          settings={settings}
          onSettingsChange={setSettings}
          onPlay={({ difficulty }) =>
            session.send({ type: 'start-run', seed: MAP_SEED, difficulty })
          }
          savedGames={savedGames}
          onResumeGame={resumeGame}
          onDeleteGame={(id) => deleteGame(id).catch(reportSaveError)}
          wardrobe={wardrobe!}
          savedWardrobe={savedWardrobe}
          onWardrobeChange={saveWardrobe}
        />
      )}
      {state === GAME_STATES.PAUSED && (
        <PauseScreen
          bestiary={bestiary}
          focusZombie={focusZombie}
          // Empty weapon slots are not listed.
          weapons={snapshot?.weapons.items.filter((item) => !!item) ?? []}
          run={snapshot?.run}
          mods={live?.run?.mods ?? []}
          trophies={WEAPONS.map(({ id, name }) => ({
            id,
            name,
            kills: weaponKills[id] ?? 0,
          }))}
          settings={settings}
          onSettingsChange={setSettings}
          profile={badge}
          onResume={resume}
          multiplayer={!!lobby}
          onQuit={() => {
            game!.flushCheckpoint()
            game!.abandonRun()
            if (lobby) leave()
          }}
          onAbandon={() => {
            game!.abandonRun()
            // After the save in flight, which would bring the game back.
            saving.current = saving.current
              .then(async () => {
                const id = saveId.current
                saveId.current = null
                if (id) await deleteGame(id)
              })
              .catch(reportSaveError)
          }}
          onChangeView={() => {
            game!.toggleView()
            resume()
          }}
          onRestart={() => {
            const seed = live!.run!.seed
            onFoot.current = true
            game!.abandonRun()
            session.send({ type: 'start-run', seed, difficulty })
          }}
        />
      )}
      {state === GAME_STATES.MODS && live?.run && (
        <ModsScreen
          mods={live.run.offer}
          onPick={(id) => {
            game!.chooseMod(id)
            game!.input.requestPointerLock()
          }}
        />
      )}
      {state === GAME_STATES.END && (
        <EndScreen
          result={{
            ...(live?.run ?? { ...NO_RUN, victory: false }),
            time: game!.time,
          }}
          onReplay={() => {
            game!.returnToMenu()
            // A session goes back to its lobby, where the host restarts.
            if (!lobby) {
              onFoot.current = true
              session.send({
                type: 'start-run',
                seed: MAP_SEED,
                difficulty,
              })
            }
          }}
          onMenu={() => {
            game!.returnToMenu()
            if (lobby) leave()
          }}
        />
      )}
      {online && (
        // Out of the run, a menu holds the left of the screen.
        <div
          className={
            state === GAME_STATES.PLAYING
              ? 'chat-layer'
              : 'chat-layer chat-layer--menu'
          }
        >
          <VoiceStatus
            state={voice}
            pushToTalk={settings.voice.mode === 'push-to-talk'}
            talkKey={firstKey(bindings['push-to-talk'])}
            toggleKey={firstKey(bindings['toggle-voice'])}
          />
          {settings.chat.enabled && (
            <ChatBox
              lines={chat.lines}
              open={chatOpen}
              maxLength={chat.maxLength}
              settings={settings.chat}
              onSend={chat.send}
              onClose={closeChat}
            />
          )}
        </div>
      )}
      {loading && <LoadingScreen />}
      {screen.portrait && <RotateScreen onFullscreen={enterLandscape} />}
      {error && state === GAME_STATES.MENU && (
        <p className="app-seed" role="alert">
          {error}
        </p>
      )}
      {mapError && state === GAME_STATES.MENU && (
        <p className="app-seed" role="alert">
          Impossible de charger la carte. Réessayez.
        </p>
      )}
    </>
  )
}
