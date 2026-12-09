# companion-module-media

Control media players: MPRIS on Linux, Music and Spotify on macOS.

**Status**: MPRIS core, actions, feedbacks, layered presets (Phase 5 part 1) and live reconnect
are done. The macOS backend (polling Music/Spotify over `osascript`) is implemented and unit
tested against a fake `osascript`, plus a headless-Companion smoke run against the same fake;
it has not been run against the real apps on a real Mac (see `tools/macos-check/`). Real-device
sign-off (Spotify/mpv on Linux, Music/Spotify on macOS) and the migration guide remain.

See `companion/HELP.md` for user docs and `../../docs/plans/` for the plan.

## Development

```
yarn install
yarn build
yarn lint
yarn test
yarn package   # builds an importable .tgz
```

Load it in Companion: Settings > Developer modules path = the `modules/` folder of this repo.
