# companion-module-media

Control media players: MPRIS on Linux, Music and Spotify on macOS (macOS backend is a later slice).

**Status**: MPRIS core, actions, feedbacks, layered presets (Phase 5 part 1) and live reconnect
are done. Real-device sign-off (Spotify/mpv) and the migration guide remain.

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
