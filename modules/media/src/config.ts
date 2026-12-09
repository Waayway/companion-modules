import type { SomeCompanionConfigField } from '@companion-module/base'

export type ModuleConfig = {
	/** 'auto', or a forced backend id ('mpris', 'macos') */
	backend: string
	/** 'auto' or a player name, e.g. 'spotify', 'Music' */
	player: string
	/** Empty = unix:path=$XDG_RUNTIME_DIR/bus. Linux (MPRIS) only. */
	busAddress: string
}

export function GetConfigFields(): SomeCompanionConfigField[] {
	return [
		{
			type: 'dropdown',
			id: 'backend',
			label: 'Backend',
			width: 6,
			default: 'auto',
			choices: [
				{ id: 'auto', label: 'Auto (detect by platform)' },
				{ id: 'mpris', label: 'MPRIS (Linux)' },
				{ id: 'macos', label: 'macOS (Music, Spotify)' },
			],
		},
		{
			type: 'textinput',
			id: 'player',
			label: 'Player (auto, or a name such as spotify or Music)',
			width: 6,
			default: 'auto',
		},
		{
			type: 'textinput',
			id: 'busAddress',
			label: 'D-Bus address, Linux only (empty = session bus)',
			width: 6,
			default: '',
		},
	]
}
