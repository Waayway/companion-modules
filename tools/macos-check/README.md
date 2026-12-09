# macOS media backend: real-Mac check

`check.mjs` is the check the module's owner runs on an actual Mac. Everything else in this
repository verifies the macOS backend (Music, Spotify) against a **fake** `osascript` (unit tests
in `modules/media/src/backends/macos/*.test.ts`, and the headless-Companion smoke run in
`tools/smoke/run-macos.sh`) because this repo has no macOS machine. This script is the one place
that talks to the real apps.

It imports the real backend code straight from the module's built `dist/` (not a copy, not a
mock) and runs it against the real `/usr/bin/osascript` for about 10 seconds, so nothing here is a
simulation of the backend itself - only the 10-second window is new.

## What to build first

```
cd modules/media
yarn install
yarn build
```

This needs the repo's Node 26 / Yarn 4 (`nix develop <repo root>` gives you both), but any Node 22+
works too since the backend code itself has no runtime dependency beyond Node's `child_process`
(verify with `grep -n '^import' modules/media/dist/backends/macos/*.js` - every line there is a
sibling file or `node:child_process`, nothing from `node_modules`).

**The Nix-packaged output (`nix build .#media`) does not work for this check.** Companion's module
packaging (`yarn package`, via `@companion-module/tools`) bundles everything - the backend, the
rest of the module, and `@companion-module/base` - into one `main.js` for Companion itself to run;
there is no standalone `backends/macos/index.js` left to import from that bundle. Always build with
plain `yarn build` (above) and point this script at that `modules/media` checkout (the default) or
pass `--module-dir=<path>` for a different checkout with the same `dist/` layout.

## How to run

```
node tools/macos-check/check.mjs              # read-only: detect Music/Spotify, print their state
node tools/macos-check/check.mjs --commands   # also sends a short, safe command sequence
```

Read-only mode never sends a command - it only asks Music/Spotify for their current state once a
second for ~10 seconds. `--commands` additionally sends, to whichever app the backend selects
(same `auto` selection as the real module): play/pause twice (toggles back to where it started),
then volume up by 1 and down by 1 (also back to where it started). Nothing here changes which
track is playing or leaves shuffle/repeat/volume different from how it found them.

Exit code is `0` if every check passed (including "nothing was running, so there was nothing to
check" - that is not a failure), and `1` if anything failed.

## The Automation permission prompt

The first time anything in this process tree actually asks Music or Spotify for information or
sends them a command, macOS shows its standard Automation prompt, roughly:

> "**node**" wants to control "**Music**". Allowing this will let "node" use data and features
> controlled by Music, and this change can be reverted in Privacy & Security settings.
> [Don't Allow] [OK]

Click **OK** (or do the same from a Terminal/Finder prompt if that is what's running `node`). If
you already denied it, or deny it this time, `check.mjs` reports it as a `FATAL` line with the
same actionable message Companion itself would show as the connection's error status:

```
FATAL: Allow Companion to control Music in System Settings > Privacy & Security > Automation
```

Fix it at System Settings > Privacy & Security > Automation > (your terminal app or `node`) >
enable Music and/or Spotify, then re-run the check.

## Reading the output

For each app that was running during the 10-second window, the check prints the parsed player
state (playback status, track, volume, shuffle, loop, position/length) and a table of read-only
checks:

```
Music (Music)
  state:    Playing
  track:    Some Song - Some Artist - Some Album
  volume:   62%
  shuffle:  off
  loop:     None
  position: 41s / 222s
  checks:
    [ OK ] state read
    [ OK ] playback status recognized
    [ OK ] volume read
    [ OK ] shuffle read
    [ OK ] loop read
```

With `--commands`, each command in the sequence gets its own `[ OK ]`/`[FAIL]` row (a command
"fails" here if the backend logged a warning while running it - e.g. a rejected AppleScript call -
not merely because the check didn't re-verify the exact resulting value).

If neither app is running, the check says so plainly and exits `0` - launch Music or Spotify and
re-run to actually exercise anything.
