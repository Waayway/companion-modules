import type {
	BackendHost,
	BackendStatus,
	LoopMode,
	MediaBackend,
	MediaCommand,
	MediaSnapshot,
	PlayerState,
} from '../../backend/types.js'
import { APP_SPECS, loopModeToRaw, parseLoopMode, parsePlaybackStatus, type AppId, type AppSpec } from './apps.js'
import {
	classifyRunError,
	parseAppStateOutput,
	parseDurationSeconds,
	parsePositionSeconds,
	parseRunningBundleIds,
	parseVolumePercent,
	type ClassifiedError,
	type ParsedAppState,
} from './parse.js'
import { DEFAULT_OSASCRIPT_PATH, ExecFileOsascriptRunner, type OsascriptRunner, type RunError } from './runner.js'
import {
	nextTrackArgs,
	pauseArgs,
	playArgs,
	playPauseArgs,
	previousTrackArgs,
	runningAppsArgs,
	setLoopArgs,
	setPositionArgs,
	setShuffleArgs,
	setVolumeArgs,
	stateArgs,
	stopArgs,
} from './scripts.js'

export const MIN_POLL_MS = 500
export const DEFAULT_POLL_MS = 1500

export type MacOsBackendOptions = {
	host: BackendHost
	osascriptPath: string
	pollMs: number
	/** Tests inject a fake here; defaults to a real `osascript` child process. */
	runner?: OsascriptRunner
	now?: () => number
}

function clampPercent(value: number): number {
	return Math.max(0, Math.min(100, value))
}

function resolveShuffle(current: boolean | null, mode: 'toggle' | 'on' | 'off'): boolean {
	if (mode === 'on') return true
	if (mode === 'off') return false
	return !(current ?? false)
}

function nextLoop(app: AppSpec, current: LoopMode | null): LoopMode {
	const cycle: LoopMode[] = app.supportsTrackLoop ? ['None', 'Playlist', 'Track'] : ['None', 'Playlist']
	const index = current ? cycle.indexOf(current) : -1
	return cycle[(index + 1) % cycle.length] ?? 'None'
}

function describeCommand(command: MediaCommand): string {
	switch (command.type) {
		case 'playpause':
			return 'play/pause'
		case 'volume':
			return command.op === 'up' ? 'volume up' : command.op === 'down' ? 'volume down' : 'volume set'
		default:
			return command.type
	}
}

function toPlayerState(app: AppSpec, parsed: ParsedAppState, lastActiveAt: number): PlayerState {
	return {
		id: app.id,
		name: app.id,
		playbackStatus: parsePlaybackStatus(parsed.playerState),
		title: parsed.title,
		artist: parsed.artist,
		album: parsed.album,
		volumePercent: parseVolumePercent(parsed.volumeRaw),
		shuffle: parsed.shuffleRaw === 'true',
		loop: parseLoopMode(app, parsed.loopRaw),
		positionSeconds: parsePositionSeconds(parsed.positionRaw),
		lengthSeconds: parseDurationSeconds(parsed.durationRaw, app.durationUnit),
		lastActiveAt,
	}
}

/** `auto` picks a playing app, else the most recently active one, else the first (same as the MPRIS backend). */
function selectApp(players: PlayerState[], configuredPlayer: string): PlayerState | null {
	if (players.length === 0) return null

	const trimmed = configuredPlayer.trim().toLowerCase()
	if (trimmed !== '' && trimmed !== 'auto') {
		return players.find((player) => player.name.toLowerCase() === trimmed) ?? null
	}

	const playing = players.filter((player) => player.playbackStatus === 'Playing')
	const pool = playing.length > 0 ? playing : players
	return pool.reduce((best, candidate) => (candidate.lastActiveAt > best.lastActiveAt ? candidate : best))
}

function withoutLastActiveAt(player: PlayerState): Omit<PlayerState, 'lastActiveAt'> {
	return {
		id: player.id,
		name: player.name,
		playbackStatus: player.playbackStatus,
		title: player.title,
		artist: player.artist,
		album: player.album,
		volumePercent: player.volumePercent,
		shuffle: player.shuffle,
		loop: player.loop,
		positionSeconds: player.positionSeconds,
		lengthSeconds: player.lengthSeconds,
	}
}

type ReadResult = { ok: true; player: PlayerState } | { ok: false; error: ClassifiedError }

/** The subset of `ClassifiedError` that becomes a connection error, not just a warn log. */
type FatalError = Extract<ClassifiedError, { kind: 'not-authorized' | 'not-found' | 'not-scriptable' }>

function isFatal(error: ClassifiedError): error is FatalError {
	return error.kind === 'not-authorized' || error.kind === 'not-found' || error.kind === 'not-scriptable'
}

/**
 * The macOS backend: polls Music.app and Spotify over `osascript`/AppleScript on a timer (there is no
 * event bus to watch, unlike MPRIS). Only ever talks to an app that `NSWorkspace` already reports as
 * running, so it never launches Music or Spotify by accident.
 */
export class MacOsBackend implements MediaBackend {
	readonly kind = 'macos'

	private readonly host: BackendHost
	private readonly runner: OsascriptRunner
	private readonly pollMs: number
	private readonly now: () => number
	private readonly inFlight = new Set<AbortController>()
	private readonly lastActiveAtByApp = new Map<AppId, number>()

	private players: PlayerState[] = []
	private selected: PlayerState | null = null
	private lastSnapshotKey = ''
	private lastStatusKey = ''
	private timer: ReturnType<typeof setInterval> | null = null
	private polling = false
	private destroyed = false

	constructor(options: MacOsBackendOptions) {
		this.host = options.host
		const osascriptPath = options.osascriptPath.trim() !== '' ? options.osascriptPath : DEFAULT_OSASCRIPT_PATH
		this.runner = options.runner ?? new ExecFileOsascriptRunner(osascriptPath)
		this.pollMs = Math.max(MIN_POLL_MS, options.pollMs ?? DEFAULT_POLL_MS)
		this.now = options.now ?? Date.now
	}

	start(): void {
		this.destroyed = false
		this.host.onStatus('connecting')
		void this.poll()
		this.timer = setInterval(() => void this.poll(), this.pollMs)
	}

	stop(): void {
		this.destroyed = true
		if (this.timer) {
			clearInterval(this.timer)
			this.timer = null
		}
		for (const controller of this.inFlight) controller.abort()
		this.inFlight.clear()
	}

	refresh(): void {
		const selected = selectApp(this.players, this.host.getConfiguredPlayer())
		this.selected = selected
		this.emitSnapshot()
	}

	getSnapshot(): MediaSnapshot {
		return { players: this.players, selected: this.selected }
	}

	async run(command: MediaCommand): Promise<void> {
		const target = this.selected
		if (!target) {
			this.host.log('debug', `${describeCommand(command)}: no player selected, ignoring`)
			return
		}
		const app = APP_SPECS.find((spec) => spec.id === target.id)
		if (!app) return

		try {
			await this.dispatch(app, target, command)
		} catch (err) {
			const classified = classifyRunError(err as RunError, app.id)
			if (classified.kind !== 'aborted') {
				this.host.log('warn', `${describeCommand(command)} failed: ${classified.message}`)
			}
		}
		await this.poll()
	}

	/** Self-guarding: a tick that arrives while a previous poll is still running is skipped, not queued. */
	async poll(): Promise<void> {
		if (this.polling) return
		this.polling = true
		try {
			await this.doPoll()
		} finally {
			this.polling = false
		}
	}

	private async doPoll(): Promise<void> {
		let runningIds: string[]
		try {
			runningIds = parseRunningBundleIds(await this.exec(runningAppsArgs()))
		} catch (err) {
			this.handleListFailure(err)
			return
		}
		if (this.destroyed) return

		const runningApps = APP_SPECS.filter((spec) => runningIds.includes(spec.bundleId))
		const players: PlayerState[] = []
		let fatalError: FatalError | null = null

		for (const app of runningApps) {
			const result = await this.readAppState(app)
			if (this.destroyed) return
			if (result.ok) {
				players.push(result.player)
				continue
			}
			if (result.error.kind === 'aborted') continue
			this.host.log('warn', `${app.id}: ${result.error.message}`)
			if (isFatal(result.error)) fatalError = result.error
		}

		this.players = players
		this.selected = selectApp(players, this.host.getConfiguredPlayer())
		this.emitSnapshot()
		this.pushStatus(fatalError)
	}

	private async readAppState(app: AppSpec): Promise<ReadResult> {
		let output: string
		try {
			output = await this.exec(stateArgs(app))
		} catch (err) {
			return { ok: false, error: classifyRunError(err as RunError, app.id) }
		}

		const parsed = parseAppStateOutput(output)
		if (!parsed) return { ok: false, error: { kind: 'unknown', message: 'could not parse state output' } }

		const isPlaying = parsePlaybackStatus(parsed.playerState) === 'Playing'
		const previousActiveAt = this.lastActiveAtByApp.get(app.id)
		const activeAt = isPlaying ? this.now() : (previousActiveAt ?? this.now())
		this.lastActiveAtByApp.set(app.id, activeAt)

		return { ok: true, player: toPlayerState(app, parsed, activeAt) }
	}

	private handleListFailure(err: unknown): void {
		if (this.destroyed) return
		const classified = classifyRunError(err as RunError)
		if (classified.kind === 'aborted') return
		this.host.log('warn', `Failed to list running apps: ${classified.message}`)
		if (isFatal(classified)) {
			this.players = []
			this.selected = null
			this.emitSnapshot()
			this.pushStatus(classified)
		}
	}

	private async dispatch(app: AppSpec, target: PlayerState, command: MediaCommand): Promise<void> {
		switch (command.type) {
			case 'play':
				await this.exec(playArgs(app))
				return
			case 'pause':
				await this.exec(pauseArgs(app))
				return
			case 'playpause':
				await this.exec(playPauseArgs(app))
				return
			case 'stop':
				await this.exec(stopArgs(app))
				return
			case 'next':
				await this.exec(nextTrackArgs(app))
				return
			case 'previous':
				await this.exec(previousTrackArgs(app))
				return
			case 'shuffle': {
				const next = resolveShuffle(target.shuffle, command.mode)
				await this.exec(setShuffleArgs(app, next))
				return
			}
			case 'loop': {
				const requested = command.mode === 'cycle' ? nextLoop(app, target.loop) : command.mode
				let effective = requested
				if (requested === 'Track' && !app.supportsTrackLoop) {
					effective = 'Playlist'
					this.host.log('debug', `${app.id} has no Track repeat mode, using Playlist instead`)
				}
				await this.exec(setLoopArgs(app, loopModeToRaw(app, effective)))
				return
			}
			case 'volume': {
				const current = target.volumePercent ?? 0
				const next = command.op === 'set' ? command.value : current + command.value * (command.op === 'up' ? 1 : -1)
				await this.exec(setVolumeArgs(app, clampPercent(next)))
				return
			}
			case 'seek': {
				const position = target.positionSeconds ?? 0
				const length = target.lengthSeconds ?? Number.POSITIVE_INFINITY
				const next = Math.max(0, Math.min(length, position + command.seconds))
				await this.exec(setPositionArgs(app, next))
				return
			}
		}
	}

	private async exec(args: string[]): Promise<string> {
		const controller = new AbortController()
		this.inFlight.add(controller)
		return this.runner.run(args, controller.signal).finally(() => {
			this.inFlight.delete(controller)
		})
	}

	private emitSnapshot(): void {
		const snapshot: MediaSnapshot = { players: this.players, selected: this.selected }
		// `lastActiveAt` is bookkeeping for selection order, not user-visible state: polling it every
		// tick while an app is playing must not by itself count as "something changed".
		const key = JSON.stringify({
			players: snapshot.players.map(withoutLastActiveAt),
			selected: snapshot.selected ? withoutLastActiveAt(snapshot.selected) : null,
		})
		if (key === this.lastSnapshotKey) return
		this.lastSnapshotKey = key
		this.host.onSnapshot(snapshot)
	}

	private pushStatus(fatalError: FatalError | null): void {
		const status: BackendStatus = fatalError ? { error: fatalError.message } : 'ok'
		const statusKey = typeof status === 'string' ? status : `error:${status.error}`
		if (statusKey === this.lastStatusKey) return
		this.lastStatusKey = statusKey
		this.host.onStatus(status)
	}
}
