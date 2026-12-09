import type { LoopMode, PlaybackStatus } from '../../backend/types.js'

export type AppId = 'Music' | 'Spotify'

/** Everything that differs between Music.app and Spotify's own AppleScript dictionary. */
export type AppSpec = {
	id: AppId
	bundleId: string
	/** How the app's `duration` property reports a track's length. */
	durationUnit: 'seconds' | 'milliseconds'
	/** Spotify has no `stop` verb: a stop command falls back to `pause`. */
	supportsStop: boolean
	/** Spotify's `repeating` is a plain boolean: it has no equivalent of Music's "one track" mode. */
	supportsTrackLoop: boolean
	/** The AppleScript property read/written for shuffle. */
	shuffleProperty: string
	/** The AppleScript property read/written for repeat/loop. */
	loopProperty: string
}

export const MUSIC: AppSpec = {
	id: 'Music',
	bundleId: 'com.apple.Music',
	durationUnit: 'seconds',
	supportsStop: true,
	supportsTrackLoop: true,
	shuffleProperty: 'shuffle enabled',
	loopProperty: 'song repeat',
}

export const SPOTIFY: AppSpec = {
	id: 'Spotify',
	bundleId: 'com.spotify.client',
	durationUnit: 'milliseconds',
	supportsStop: false,
	supportsTrackLoop: false,
	shuffleProperty: 'shuffling',
	loopProperty: 'repeating',
}

export const APP_SPECS: readonly AppSpec[] = [MUSIC, SPOTIFY]

/** Maps a raw `player state` string (both apps) onto the generic enum: fast-forward/rewind count as playing. */
export function parsePlaybackStatus(raw: string): PlaybackStatus {
	if (raw === 'playing' || raw === 'fast forwarding' || raw === 'rewinding') return 'Playing'
	if (raw === 'paused') return 'Paused'
	return 'Stopped'
}

/** Maps the app's raw loop/repeat value onto the generic `LoopMode`. */
export function parseLoopMode(app: AppSpec, raw: string): LoopMode {
	if (app.id === 'Music') {
		if (raw === 'one') return 'Track'
		if (raw === 'all') return 'Playlist'
		return 'None'
	}
	return raw === 'true' ? 'Playlist' : 'None'
}

/**
 * Maps a generic `LoopMode` back onto the app's raw AppleScript literal. The caller is responsible for
 * resolving a `Track` request on an app that doesn't support it (see `AppSpec.supportsTrackLoop`).
 */
export function loopModeToRaw(app: AppSpec, mode: LoopMode): string {
	if (app.id === 'Music') {
		if (mode === 'Track') return 'one'
		if (mode === 'Playlist') return 'all'
		return 'off'
	}
	return mode === 'None' ? 'false' : 'true'
}
