# Arrival cinematic (Operation Royaume)

Implemented: `systems/drop/` (clock and players, host-authoritative),
`render/drop-view.ts` (staging and camera), `ui/components/drop-overlay.tsx`.
Models from the owner are in `public/assets/models/cinematic/`. The briefing is
read over the opening shot (22 s the first time, 10 s afterwards).

The owner's track is streamed from their CDN (`use-drop-music.ts`), never from
this repository. It is loaded with the run; its intro plays in the cabin and it
cuts to the drums at the jump. If it does not load, the game plays its own
synthesized theme.

Left to do: health bars over teammates, names once on the ground.
Player-facing text is in French. The sequence is at night, first person after an exterior opening shot.

## Flow

Briefing (war, zombies took the kingdom, mission) -> flight (helicopter solo,
cargo plane in multiplayer) -> jump -> free fall -> parachute -> lit drop zone
-> wave 1.

## Opening shot

About 10 s between the briefing and the flight, for both aircraft: a drone
camera flies over the aircraft, circles it, closes in, passes through the hull
and ends in the player's eyes. The countdown starts once it arrives. Online,
everyone sees the same flight, then ends in their own character.

## Online mode: cargo plane (1 to 12 players)

The menu mode picks the aircraft, not the player count: a player alone in an
online game gets the cargo plane, with the other seats empty.

Online games go from 4 to 12 players first (#311).

Large open hold, two facing benches of 6, rear ramp, three-light panel. Seats are random.
Seated players only turn their head (about 100 degrees each way), see teammates
with their name, pistol on the knees, knife sheathed. Voice chat stays on.

| Time before jump | Light  | Event                                               | Prompt    |
| ---------------- | ------ | --------------------------------------------------- | --------- |
| 30 s             | Red    | Seated, countdown                                   | none      |
| 20 s             | Red    | "Fumigène lancé", flare visible below               | none      |
| 15 s             | Orange | Stand up, night vision on, automatic walk into line | Se lever  |
| 5 s              | Green  | Ramp opens, first player runs and jumps             | Sauter    |
| 15 s after       | Green  | End of the 20 s window: the rest jump 1.5 s apart   | automatic |

- Line order is the order players press "Se lever". Late players stand up
  automatically at 5 s, at the back.
- Only the front player gets "Sauter"; the next one once the door is clear.
- The further back in line, the longer the run.

## Solo mode: combat helicopter

Player, pilot and jumpmaster, doors closed. About 20 s of flight, flare call,
jumpmaster says "C'est bon, tu peux sauter" and opens the door, night vision on,
"Sauter" prompt, automatic jump after 15 s.

## Fall and landing

- Star-shaped free fall for 5 s, parachute opens by itself.
- About 25 s under canopy, steerable within about 60 m of the flare.
- Zombies seen from the air are scenery.
- Night vision toggles with L after landing.
- Loadout: knife and small pistol. Wave 1 starts 5 s after the last landing.

## Night

Every run starts at night, then the day/night cycle advances (10 min per cycle).

## Skipping

Never skippable the first time. Afterwards, multiplayer needs every player to
vote and to have seen it. Restarting after a death does not replay it; abandoning
and starting a new game does.

## Audio

Engines, wind, ramp, light alarm, canopy, flare, loudspeaker. Music builds on
orange and peaks on the jump. No third-party track goes into this public
repository: the server may hold an owner-provided file, with an original track as
fallback.
