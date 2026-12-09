# companion-modules

Native [Bitfocus Companion](https://bitfocus.io/companion) modules for media control and game overlays:

- `media`: control media players. MPRIS on Linux; Music and Spotify on macOS via `osascript`.
- `mangohud`: MangoHud preset/HUD control plus gamescope, gamemode and sensor status. Linux only.

They replace a Generic HTTP module + local helper script. No HTTP server, no child processes.

Status: plan phases 0 to 4 are done (both modules work against fakes and real D-Bus/X servers in tests).
Layered presets and the ready-made Companion config are still to do. See `docs/plans/`.

The `buttonbox` daemon (`daemons/buttonbox`, package `buttonbox-daemon`, binary `companion-buttonbox`) is a
small Rust program that creates a uinput virtual joystick ("Companion Button Box", 32 buttons) and reads
`down <n>` / `up <n>` lines from `$XDG_RUNTIME_DIR/companion-buttonbox.sock`. It must be running for the
`buttonbox` module to press anything. It is not part of the `default` modules folder.

## Install with Nix

The flake builds both modules into one folder, `share/companion-modules/`, with a `media/` and a
`mangohud/` folder in it. That folder is what Companion loads as a "developer modules path". This repo is
private, so use the SSH form of the input:

```nix
# flake.nix of your system
inputs.companion-modules = {
  url = "git+ssh://git@github.com/Waayway/companion-modules";
  inputs.nixpkgs.follows = "nixpkgs";
};
```

NixOS, Linux only (links the modules to `/opt/companion-module-dev`, which headless Companion reads):

```nix
imports = [ inputs.companion-modules.nixosModules.default ];
programs.companion-modules.enable = true;
```

home-manager, Linux or macOS (links them to `~/.local/share/companion-modules`):

```nix
imports = [ inputs.companion-modules.homeManagerModules.default ];
programs.companion-modules.enable = true;
```

macOS via nix-darwin + home-manager, same module, addressed per user:

```nix
home-manager.users.<your-username>.programs.companion-modules.enable = true;
```

On macOS the package only holds `media` (`mangohud` is Linux only). Its macOS backend controls
Music and Spotify by spawning `osascript`, so the module's manifest requests the `child-process`
runtime permission there; the first time it talks to either app, macOS shows its standard
Automation permission prompt. That backend is unit tested against a fake `osascript` but has not
been run against the real apps on a real Mac in this repo — see `modules/media/companion/HELP.md`
and `tools/macos-check/`. The Linux MPRIS backend is unaffected either way.

Then, for the desktop Companion app: launcher, Settings (cog), Developer modules path = that folder
(`/opt/companion-module-dev` on NixOS, `~/.local/share/companion-modules` for home-manager/nix-darwin),
enable developer modules and restart. Add a connection of type `media` and, on Linux, `mangohud`.

Without the modules: `nix build github:Waayway/companion-modules` (or `.#media`,
`.#mangohud`) and point Companion at `result/share/companion-modules`.

Companion runs each module with only read access to its own real directory, so the folder must hold real
files, not symlinks into other store paths. The flake copies them for that reason.

## Install without Nix (macOS, or anywhere)

Every release has two files: `media-<version>.tgz` (the module) and `media-only.companionconfig` (pages that use it).

1. Companion, Modules, **Import module package**, pick the `.tgz`.
2. Import / Export, import `media-only.companionconfig`. Its `media` connection points at the installed version.
3. On macOS the first command makes macOS ask whether Companion may control Music or Spotify: allow it
   (System Settings, Privacy & Security, Automation). The module asks Companion for the `child-process` permission
   for this; it only runs `osascript` with fixed scripts.

Build the package yourself: `cd modules/media && yarn install && yarn build && yarn package`. After changing the
version in `modules/media/package.json`, regenerate the config with
`node tools/companion-config/media-only.mjs config/wdesktop.companionconfig config/media-only.companionconfig --module-version <version>`.

## Develop

```
nix develop          # or direnv allow: node 26, yarn 4, dbus-run-session, Xvfb
cd modules/media && yarn install && yarn test
```

Each module is its own yarn project (no hoisting, see `docs/plans/`). After changing a module's
dependencies (`yarn.lock`), refresh the Nix hashes: `nix/update-hashes.sh`.
