import type { LogLevel } from '@companion-module/base'

export type PlaybackStatus = 'Playing' | 'Paused' | 'Stopped'

export const LOOP_MODES = ['None', 'Playlist', 'Track'] as const
export type LoopMode = (typeof LOOP_MODES)[number]

/** Generic, platform-neutral player state: every backend maps its own shape onto this at its boundary. */
export type PlayerState = {
	/** Stable id inside the backend, e.g. the MPRIS bus name, or 'Music' / 'Spotify' on macOS. */
	id: string
	/** Short display name, e.g. 'spotify', 'Music'. */
	name: string
	playbackStatus: PlaybackStatus
	title: string | null
	artist: string | null
	album: string | null
	/** 0-100, or null when the backend/player does not report volume. */
	volumePercent: number | null
	shuffle: boolean | null
	loop: LoopMode | null
	positionSeconds: number | null
	lengthSeconds: number | null
	lastActiveAt: number
}

export type MediaSnapshot = {
	players: PlayerState[]
	selected: PlayerState | null
}

export type MediaCommand =
	| { type: 'play' | 'pause' | 'playpause' | 'stop' | 'next' | 'previous' }
	| { type: 'shuffle'; mode: 'toggle' | 'on' | 'off' }
	| { type: 'loop'; mode: 'cycle' | LoopMode }
	| { type: 'volume'; op: 'up' | 'down' | 'set'; value: number }
	| { type: 'seek'; seconds: number }

export type BackendStatus = 'connecting' | 'ok' | { error: string }

/** What a media backend (MPRIS, macOS, ...) must implement. */
export interface MediaBackend {
	readonly kind: string
	/** Never throws; reports connectivity through `BackendHost.onStatus`. */
	start(): void
	/** Clears every timer, listener and connection. */
	stop(): void
	/** Re-evaluates the selection, e.g. after the configured player changed. */
	refresh(): void
	getSnapshot(): MediaSnapshot
	/** Runs on the selected player. No player selected: debug log, never throws. */
	run(command: MediaCommand): Promise<void>
}

/** What a backend gets from the module instance that owns it. */
export interface BackendHost {
	/** The effective configured player: the runtime override if set, else config, else 'auto'. */
	getConfiguredPlayer(): string
	onSnapshot(snapshot: MediaSnapshot): void
	onStatus(status: BackendStatus): void
	log(level: LogLevel, message: string): void
}
