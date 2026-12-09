/** The unit separator (`(ASCII character 31)`) the state AppleScript joins its fields with. */
export const UNIT_SEPARATOR = ''
const STATE_FIELD_COUNT = 9

export type ParsedAppState = {
	playerState: string
	title: string | null
	artist: string | null
	album: string | null
	durationRaw: string
	positionRaw: string
	volumeRaw: string
	shuffleRaw: string
	loopRaw: string
}

/** Parses the state AppleScript's unit-separated output. `null` on anything that isn't exactly 9 fields. */
export function parseAppStateOutput(output: string): ParsedAppState | null {
	const fields = output.replace(/\r?\n+$/, '').split(UNIT_SEPARATOR)
	if (fields.length !== STATE_FIELD_COUNT) return null

	const field = (index: number): string => fields[index] ?? ''
	const title = field(1)
	const artist = field(2)
	const album = field(3)
	return {
		playerState: field(0),
		title: title === '' ? null : title,
		artist: artist === '' ? null : artist,
		album: album === '' ? null : album,
		durationRaw: field(4),
		positionRaw: field(5),
		volumeRaw: field(6),
		shuffleRaw: field(7),
		loopRaw: field(8),
	}
}

function parseNumeric(raw: string): number | null {
	const value = Number(raw)
	return Number.isFinite(value) ? value : null
}

/** `unit` is `AppSpec.durationUnit`: Music reports real seconds, Spotify integer milliseconds. */
export function parseDurationSeconds(raw: string, unit: 'seconds' | 'milliseconds'): number | null {
	const value = parseNumeric(raw)
	if (value === null) return null
	return unit === 'milliseconds' ? value / 1000 : value
}

export function parsePositionSeconds(raw: string): number | null {
	return parseNumeric(raw)
}

export function parseVolumePercent(raw: string): number | null {
	return parseNumeric(raw)
}

/** Lists the running apps' bundle identifiers from the JXA running-apps script's newline-joined output. */
export function parseRunningBundleIds(output: string): string[] {
	return output
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => line.length > 0)
}

export type ClassifiedError =
	| { kind: 'not-authorized'; message: string }
	| { kind: 'not-found'; message: string }
	| { kind: 'not-scriptable'; message: string }
	| { kind: 'timeout'; message: string }
	| { kind: 'aborted' }
	| { kind: 'unknown'; message: string }

const NOT_AUTHORIZED_PATTERN = /-1743|not authorized to send apple events/i
const NOT_SCRIPTABLE_PATTERN = /is not scriptable|doesn.t understand/i

/**
 * Turns a runner failure (see `RunError`) into one of the actionable kinds a user will really see, or
 * `unknown`/`aborted` for everything else: those never become a connection error, only a warn log.
 */
export function classifyRunError(
	err: { message: string; code?: string | number | null; killed?: boolean; stderr?: string; aborted?: boolean },
	appDisplayName?: string,
): ClassifiedError {
	if (err.aborted) return { kind: 'aborted' }
	if (err.code === 'ENOENT') return { kind: 'not-found', message: 'osascript not found' }

	const stderr = err.stderr ?? ''
	if (NOT_AUTHORIZED_PATTERN.test(stderr)) {
		const name = appDisplayName ?? 'the app'
		return {
			kind: 'not-authorized',
			message: `Allow Companion to control ${name} in System Settings > Privacy & Security > Automation`,
		}
	}
	if (NOT_SCRIPTABLE_PATTERN.test(stderr)) {
		return { kind: 'not-scriptable', message: `${appDisplayName ?? 'The app'} is not scriptable` }
	}
	if (err.killed) return { kind: 'timeout', message: 'osascript timed out' }
	return { kind: 'unknown', message: err.message || stderr || 'osascript failed' }
}
