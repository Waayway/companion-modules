## Media

Controls media players: any MPRIS player (Spotify, mpv, browsers, ...) over the D-Bus session
bus on Linux, or Apple **Music** and **Spotify** on macOS via `osascript`/AppleScript. On Linux
the module connects event-driven: it lists the players already on the bus, then watches for
players appearing/vanishing and for their property changes. On macOS there is no event bus to
watch, so the module polls Music/Spotify on a timer instead (see **Poll interval** below). No
player running is not an error on either platform.

Because of the macOS backend, this module's manifest requests the `child-process` runtime
permission. It is only used by that backend (the MPRIS backend never spawns anything): on every
poll and on every action it spawns exactly one `osascript` process, running one of this module's
own fixed AppleScript/JavaScript-for-Automation scripts — never a shell, and never anything built
from user-provided text. The first time it actually asks Music or Spotify for their state or
sends them a command, macOS shows its standard Automation permission prompt ("'Companion' wants
to control 'Music'/'Spotify'"); allow it, or Companion's connection status shows an error telling
you where to fix it (System Settings > Privacy & Security > Automation).

### Configuration

- **Backend**: `auto` (default) picks MPRIS on Linux and macOS (Music, Spotify) on macOS; force
  `mpris` or `macos` to override the platform detection.
- **Player**: `auto` (default) follows the playing player, or the most recently active one if
  none is playing, or the first one if none has been active; or a specific player name such as
  `spotify`, `mpv` or `Music` to always track that player (it never falls back to `auto`). The
  "Select player" action can override this at runtime without changing the saved config; set it
  back to `auto` to clear the override.
- **D-Bus address**, Linux only: leave empty to use `unix:path=$XDG_RUNTIME_DIR/bus` (the session
  bus). Companion does not forward `DBUS_SESSION_BUS_ADDRESS` to modules, so only set this if
  your session bus lives somewhere else.
- **osascript path**, macOS only, advanced: leave empty to use `/usr/bin/osascript`. Only useful
  for pointing the module at a fake `osascript` in a test setup.
- **Poll interval**, macOS only: how often (ms) the module asks Music/Spotify for their state.
  Default 1500, minimum 500. Lower values react faster but spawn more `osascript` processes.

### Actions

- Play, Pause, Play/Pause, Stop, Next, Previous
- Shuffle: toggle, or force on/off
- Loop: cycle None -> Playlist -> Track -> None, or set a specific mode
- Volume up / down (step %, default 5), Volume set (%)
- Seek relative (seconds; negative seeks backward), via MPRIS `Seek`
- Select player: `auto`, or a player name such as `spotify` or `Music`

Every action targets the currently selected player. With no player selected, it does nothing
(logged at debug level). A player that rejects a call (see Known limits) cannot crash the
module: the error is caught and logged at warn level.

### Feedbacks

- Playing, Paused, Stopped (boolean)
- Shuffle is on (boolean)
- Loop mode is \<mode\> (boolean, option: None/Playlist/Track)
- Player available (boolean: is a player currently selected)
- Player is \<name\> (boolean, option: matches the player name, e.g. `spotify`)

### Variables

`status`, `player`, `artist`, `title`, `album`, `volume` (%), `shuffle` (on/off), `loop`
(None/Playlist/Track), `position` (s), `length` (s), `players` (count on the bus). With nothing
selected: `status` is `Stopped`, `title` is `Nothing playing`, and the rest show `-` or `0`.

### Presets

Two groups, reproducing the owner's old MUSIC page buttons (minus system volume/mute and mic
mute, which need PipeWire this module doesn't talk to):

- **Music**: now playing title/artist (text turns the "playing" colour while playing), app
  volume, previous/play-pause/next (play/pause swaps to "PAUSE" with the "selected" colour while
  playing).
- **Controls**: shuffle (toggle, "selected" colour when on), loop (cycle, shows "ALL"/"ONE" with
  the "selected" colour for Playlist/Track), volume up/down.

Each preset ships as `type: 'alternatives'`: a layered variant (no icon layer — the owner's icon
library isn't available to the module, so the label text and colour carry the meaning) with a
simple-style fallback for hosts that only render simple presets, such as Bitfocus Buttons.

### Known limits

- Not every player implements every MPRIS property or method. A player without volume control
  simply ignores a volume action (logged at warn level, nothing crashes); the same applies to
  players that don't report `Shuffle` or `LoopStatus` at all, where the module falls back to
  `off` / `None`.
- `position` is polled once a second while the selected player is `Playing` (MPRIS does not push
  position changes). It is not updated while paused or stopped.
- Titles are not truncated by the module; use a Companion expression on the button if you need
  that.
- macOS only controls Music and Spotify, by talking to those two named apps directly; there is no
  browser support and no system-wide "Now Playing" integration (macOS has no public API for
  that). The module never launches either app: it first checks which of them are already
  running, and only talks to the ones that are.
- Spotify's AppleScript dictionary has no `stop` command, so the Stop action sends `pause`
  instead; it also has no "repeat one track" mode, so a Loop action/cycle asking for `Track`
  on Spotify is treated as `Playlist` (logged at debug level).
- The macOS backend is verified here only against a fake `osascript` (unit tests and a headless
  Companion smoke run); this repository has no macOS machine to run the real AppleScript against
  Music or Spotify. See `tools/macos-check/` for the script the module's owner runs on an actual
  Mac to confirm it against the real apps.
