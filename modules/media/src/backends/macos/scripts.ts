import type { AppSpec } from './apps.js'

/** `(ASCII character 31)` — the unit separator, built in AppleScript rather than embedded as a raw byte. */
const UNIT_SEPARATOR_EXPR = '(ASCII character 31)'

const RUNNING_APPS_SCRIPT = `
ObjC.import('AppKit')
const apps = $.NSWorkspace.sharedWorkspace.runningApplications
const ids = []
for (let i = 0; i < apps.count; i++) {
	const bundleId = apps.objectAtIndex(i).bundleIdentifier
	if (bundleId && !bundleId.isNil()) ids.push(ObjC.unwrap(bundleId))
}
ids.join('\\n')
`.trim()

/**
 * Lists the bundle identifiers of every running app via the ObjC bridge (`NSWorkspace`), never
 * launching anything: this is the only call made before knowing whether Music/Spotify are running.
 */
export function runningAppsArgs(): string[] {
	return ['-l', 'JavaScript', '-e', RUNNING_APPS_SCRIPT]
}

function stateScript(app: AppSpec): string {
	return [
		`tell application "${app.id}"`,
		'\tset trackName to ""',
		'\tset trackArtist to ""',
		'\tset trackAlbum to ""',
		'\tset trackDuration to 0',
		'\tset trackPosition to 0',
		'\ttry',
		'\t\tset trackName to name of current track',
		'\t\tset trackArtist to artist of current track',
		'\t\tset trackAlbum to album of current track',
		'\t\tset trackDuration to duration of current track',
		'\t\tset trackPosition to player position',
		'\tend try',
		`\tset fields to {player state as string, trackName, trackArtist, trackAlbum, trackDuration as string, trackPosition as string, sound volume as string, ${app.shuffleProperty} as string, ${app.loopProperty} as string}`,
		'end tell',
		`set AppleScript's text item delimiters to ${UNIT_SEPARATOR_EXPR}`,
		'set out to fields as string',
		'set AppleScript\'s text item delimiters to ""',
		'return out',
	].join('\n')
}

/** One `osascript -e` call reading every fact in `AppSpec`'s dictionary, unit-separator joined. */
export function stateArgs(app: AppSpec): string[] {
	return ['-e', stateScript(app)]
}

function tell(app: AppSpec, body: string): string[] {
	return ['-e', `tell application "${app.id}" to ${body}`]
}

export function playArgs(app: AppSpec): string[] {
	return tell(app, 'play')
}

export function pauseArgs(app: AppSpec): string[] {
	return tell(app, 'pause')
}

export function playPauseArgs(app: AppSpec): string[] {
	return tell(app, 'playpause')
}

/** Spotify has no `stop` verb: falls back to `pause` (see `AppSpec.supportsStop`). */
export function stopArgs(app: AppSpec): string[] {
	return tell(app, app.supportsStop ? 'stop' : 'pause')
}

export function nextTrackArgs(app: AppSpec): string[] {
	return tell(app, 'next track')
}

export function previousTrackArgs(app: AppSpec): string[] {
	return tell(app, 'previous track')
}

export function setShuffleArgs(app: AppSpec, value: boolean): string[] {
	return tell(app, `set ${app.shuffleProperty} to ${value}`)
}

/** `raw` is always one of this backend's own fixed AppleScript literals (never user text). */
export function setLoopArgs(app: AppSpec, raw: string): string[] {
	return tell(app, `set ${app.loopProperty} to ${raw}`)
}

export function setVolumeArgs(app: AppSpec, percent: number): string[] {
	return tell(app, `set sound volume to ${percent}`)
}

export function setPositionArgs(app: AppSpec, seconds: number): string[] {
	return tell(app, `set player position to ${seconds}`)
}
