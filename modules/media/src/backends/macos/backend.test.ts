import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { BackendHost, BackendStatus, MediaSnapshot } from '../../backend/types.js'
import { MUSIC, SPOTIFY } from './apps.js'
import { UNIT_SEPARATOR } from './parse.js'
import { MacOsBackend } from './backend.js'
import type { OsascriptRunner } from './runner.js'

function makeHost(initialPlayer = 'auto'): {
	host: BackendHost
	snapshots: MediaSnapshot[]
	statuses: BackendStatus[]
	logs: [string, string][]
	setConfiguredPlayer: (player: string) => void
} {
	let configuredPlayer = initialPlayer
	const snapshots: MediaSnapshot[] = []
	const statuses: BackendStatus[] = []
	const logs: [string, string][] = []
	const host: BackendHost = {
		getConfiguredPlayer: () => configuredPlayer,
		onSnapshot: (snapshot) => snapshots.push(snapshot),
		onStatus: (status) => statuses.push(status),
		log: (level, message) => logs.push([level, message]),
	}
	return { host, snapshots, statuses, logs, setConfiguredPlayer: (player) => (configuredPlayer = player) }
}

type Respond = (args: string[]) => Promise<string>

function makeFakeRunner(respond: Respond): { runner: OsascriptRunner; calls: string[][]; signals: AbortSignal[] } {
	const calls: string[][] = []
	const signals: AbortSignal[] = []
	const runner: OsascriptRunner = {
		async run(args, signal) {
			calls.push(args)
			signals.push(signal)
			return new Promise<string>((resolve, reject) => {
				const onAbort = (): void => reject(Object.assign(new Error('The operation was aborted'), { aborted: true }))
				if (signal.aborted) {
					onAbort()
					return
				}
				signal.addEventListener('abort', onAbort)
				respond(args).then(
					(value) => {
						signal.removeEventListener('abort', onAbort)
						resolve(value)
					},
					(err: Error) => {
						signal.removeEventListener('abort', onAbort)
						reject(err)
					},
				)
			})
		},
	}
	return { runner, calls, signals }
}

type FakeState = {
	running: string[]
	music: string
	spotify: string
}

function stateOutput(fields: {
	state?: string
	title?: string
	artist?: string
	album?: string
	duration?: string
	position?: string
	volume?: string
	shuffle?: string
	loop?: string
}): string {
	return [
		fields.state ?? 'stopped',
		fields.title ?? '',
		fields.artist ?? '',
		fields.album ?? '',
		fields.duration ?? '0',
		fields.position ?? '0',
		fields.volume ?? '50',
		fields.shuffle ?? 'false',
		fields.loop ?? 'off',
	].join(UNIT_SEPARATOR)
}

function fakeError(message: string, extra: Record<string, unknown> = {}): Error {
	return Object.assign(new Error(message), extra)
}

function isStateScript(script: string): boolean {
	return script.includes('text item delimiters')
}

function makeFakeState(initial: Partial<FakeState> = {}): FakeState {
	return {
		running: [],
		music: stateOutput({}),
		spotify: stateOutput({}),
		...initial,
	}
}

function defaultRespond(state: FakeState): Respond {
	return async (args) => {
		if (args[0] === '-l') return state.running.join('\n')
		const script = args[1] ?? ''
		if (isStateScript(script)) {
			return script.includes('"Music"') ? state.music : state.spotify
		}
		return ''
	}
}

const FAST_POLL_MS = 500

function makeBackend(
	host: BackendHost,
	respond: Respond,
	options: { now?: () => number } = {},
): { backend: MacOsBackend; calls: string[][]; signals: AbortSignal[] } {
	const { runner, calls, signals } = makeFakeRunner(respond)
	const backend = new MacOsBackend({ host, osascriptPath: '', pollMs: FAST_POLL_MS, runner, now: options.now })
	return { backend, calls, signals }
}

// ---- selection ----

void test('selects the app matching the configured player, case-insensitively', async () => {
	const { host } = makeHost('SPOTIFY')
	const state = makeFakeState({
		running: [MUSIC.bundleId, SPOTIFY.bundleId],
		music: stateOutput({ state: 'playing', title: 'Music Song' }),
		spotify: stateOutput({ state: 'paused', title: 'Spotify Song' }),
	})
	const { backend } = makeBackend(host, defaultRespond(state))

	await backend.poll()

	assert.equal(backend.getSnapshot().selected?.name, 'Spotify')
})

void test('auto picks the playing app over a paused one', async () => {
	const { host } = makeHost('auto')
	const state = makeFakeState({
		running: [MUSIC.bundleId, SPOTIFY.bundleId],
		music: stateOutput({ state: 'paused' }),
		spotify: stateOutput({ state: 'playing' }),
	})
	const { backend } = makeBackend(host, defaultRespond(state))

	await backend.poll()

	assert.equal(backend.getSnapshot().selected?.id, 'Spotify')
})

void test('auto falls back to the most recently active app, then to the first, when nothing is playing', async () => {
	const { host } = makeHost('auto')
	let clock = 0
	const now = (): number => clock
	const state = makeFakeState({ running: [MUSIC.bundleId, SPOTIFY.bundleId] })
	const { backend } = makeBackend(host, defaultRespond(state), { now })

	await backend.poll()
	assert.equal(
		backend.getSnapshot().selected?.id,
		'Music',
		'tie (both first-seen at the same tick): falls back to the first app',
	)

	clock = 10
	state.music = stateOutput({ state: 'playing' })
	await backend.poll()
	state.music = stateOutput({ state: 'paused' })
	await backend.poll()
	assert.equal(
		backend.getSnapshot().selected?.id,
		'Music',
		'Music was active at tick 10, Spotify has never played (tick 0)',
	)

	clock = 20
	state.spotify = stateOutput({ state: 'playing' })
	await backend.poll()
	state.spotify = stateOutput({ state: 'paused' })
	await backend.poll()
	assert.equal(
		backend.getSnapshot().selected?.id,
		'Spotify',
		'Spotify is now the more recently active app (tick 20 > 10)',
	)
})

void test('a configured player that matches nothing selects nothing, even if apps are running', async () => {
	const { host } = makeHost('vlc')
	const state = makeFakeState({ running: [MUSIC.bundleId], music: stateOutput({ state: 'playing' }) })
	const { backend } = makeBackend(host, defaultRespond(state))

	await backend.poll()

	assert.equal(backend.getSnapshot().selected, null)
})

// ---- change detection ----

void test('onSnapshot is not called again when a poll produces an identical snapshot', async () => {
	const { host, snapshots } = makeHost('auto')
	const state = makeFakeState({ running: [MUSIC.bundleId], music: stateOutput({ state: 'playing', title: 'Same' }) })
	const { backend } = makeBackend(host, defaultRespond(state))

	await backend.poll()
	await backend.poll()
	await backend.poll()

	assert.equal(snapshots.length, 1)
})

void test('onSnapshot fires again once something actually changes', async () => {
	const { host, snapshots } = makeHost('auto')
	const state = makeFakeState({ running: [MUSIC.bundleId], music: stateOutput({ state: 'playing', title: 'First' }) })
	const { backend } = makeBackend(host, defaultRespond(state))

	await backend.poll()
	state.music = stateOutput({ state: 'playing', title: 'Second' })
	await backend.poll()

	assert.equal(snapshots.length, 2)
	assert.equal(snapshots[1]?.selected?.title, 'Second')
})

// ---- apps starting/quitting ----

void test('an app appearing between polls is picked up without a config change', async () => {
	const { host } = makeHost('auto')
	const state = makeFakeState({ running: [] })
	const { backend } = makeBackend(host, defaultRespond(state))

	await backend.poll()
	assert.equal(backend.getSnapshot().players.length, 0)
	assert.deepEqual(backend.getSnapshot(), { players: [], selected: null })

	state.running = [MUSIC.bundleId]
	state.music = stateOutput({ state: 'playing', title: 'Now Running' })
	await backend.poll()

	assert.equal(backend.getSnapshot().players.length, 1)
	assert.equal(backend.getSnapshot().selected?.title, 'Now Running')
})

void test('an app quitting between polls drops it from the player list, with no error (nothing running is not an error)', async () => {
	const { host, statuses } = makeHost('auto')
	const state = makeFakeState({ running: [MUSIC.bundleId], music: stateOutput({ state: 'playing' }) })
	const { backend } = makeBackend(host, defaultRespond(state))

	await backend.poll()
	assert.equal(backend.getSnapshot().players.length, 1)

	state.running = []
	await backend.poll()

	assert.deepEqual(backend.getSnapshot(), { players: [], selected: null })
	assert.ok(
		statuses.every((status) => status === 'ok'),
		`expected only 'ok' statuses, got ${JSON.stringify(statuses)}`,
	)
})

// ---- overlapping polls ----

void test('a poll tick that arrives while the previous poll is still running is skipped, not queued', async () => {
	const { host } = makeHost('auto')
	const runningAppsGate: { resolve: ((value: string) => void) | null } = { resolve: null }
	const { backend, calls } = makeBackend(host, async (args) => {
		if (args[0] === '-l') {
			return new Promise<string>((resolve) => {
				runningAppsGate.resolve = resolve
			})
		}
		return ''
	})

	const first = backend.poll()
	const second = backend.poll()
	assert.equal(calls.length, 1, 'the second call must not start a second running-apps lookup')

	runningAppsGate.resolve?.('')
	await Promise.all([first, second])
	assert.equal(calls.length, 1, 'still just the one lookup once both polls have settled')
})

// ---- timeouts and errors ----

void test('a per-app timeout is a warn log, not a connection error, and drops that app for the poll', async () => {
	const { host, statuses, logs } = makeHost('auto')
	const state = makeFakeState({
		running: [MUSIC.bundleId, SPOTIFY.bundleId],
		spotify: stateOutput({ state: 'playing', title: 'Still Fine' }),
	})
	const { backend } = makeBackend(host, async (args) => {
		if (args[0] === '-l') return state.running.join('\n')
		const script = args[1] ?? ''
		if (isStateScript(script) && script.includes('"Music"')) {
			throw fakeError('Command failed', { killed: true })
		}
		if (isStateScript(script)) return state.spotify
		return ''
	})

	await backend.poll()

	const snapshot = backend.getSnapshot()
	assert.equal(snapshot.players.length, 1)
	assert.equal(snapshot.players[0]?.id, 'Spotify')
	assert.ok(
		statuses.every((status) => status === 'ok'),
		`a timeout must not flip the connection to an error: ${JSON.stringify(statuses)}`,
	)
	assert.ok(logs.some(([level, message]) => level === 'warn' && message.includes('Music')))
})

void test('a permission-denied failure becomes an actionable connection status error naming the app', async () => {
	const { host, statuses } = makeHost('auto')
	const state = makeFakeState({ running: [MUSIC.bundleId] })
	const { backend } = makeBackend(host, async (args) => {
		if (args[0] === '-l') return state.running.join('\n')
		const script = args[1] ?? ''
		if (isStateScript(script)) {
			throw fakeError('Command failed', {
				stderr: 'execution error: Not authorized to send Apple events to Music. (-1743)',
			})
		}
		return ''
	})

	await backend.poll()

	assert.deepEqual(statuses.at(-1), {
		error: 'Allow Companion to control Music in System Settings > Privacy & Security > Automation',
	})
	assert.equal(backend.getSnapshot().players.length, 0)
})

void test('osascript missing (ENOENT) on the running-apps lookup is an actionable connection error', async () => {
	const { host, statuses } = makeHost('auto')
	const { backend } = makeBackend(host, async () => {
		throw fakeError('spawn ENOENT', { code: 'ENOENT' })
	})

	await backend.poll()

	assert.deepEqual(statuses.at(-1), { error: 'osascript not found' })
})

// ---- stop() ----

void test('stop() clears the poll timer and aborts every in-flight call', async () => {
	const { host } = makeHost('auto')
	let runningAppsCalls = 0
	const { backend, signals } = makeBackend(host, async (args) => {
		if (args[0] === '-l') {
			runningAppsCalls += 1
			return new Promise<string>(() => {
				/* never resolves on its own: only stop()'s abort settles it */
			})
		}
		return ''
	})

	backend.start()
	await new Promise((resolve) => setTimeout(resolve, 50))
	assert.equal(runningAppsCalls, 1, 'the immediate start() poll has made its running-apps call')
	assert.equal(signals.length, 1)
	assert.equal(signals[0]?.aborted, false)

	backend.stop()
	assert.equal(signals[0]?.aborted, true, 'stop() must abort the in-flight call')

	await new Promise((resolve) => setTimeout(resolve, FAST_POLL_MS + 200))
	assert.equal(runningAppsCalls, 1, 'stop() must prevent the timer from firing again')
})

// ---- commands ----

void test('play/pause/playpause send the exact AppleScript verb for the selected app', async () => {
	const { host } = makeHost('Music')
	const state = makeFakeState({ running: [MUSIC.bundleId], music: stateOutput({ state: 'paused' }) })
	const { backend, calls } = makeBackend(host, defaultRespond(state))
	await backend.poll()

	const beforePlay = calls.length
	await backend.run({ type: 'play' })
	assert.deepEqual(calls[beforePlay], ['-e', 'tell application "Music" to play'])

	const beforePause = calls.length
	await backend.run({ type: 'pause' })
	assert.deepEqual(calls[beforePause], ['-e', 'tell application "Music" to pause'])

	const beforePlayPause = calls.length
	await backend.run({ type: 'playpause' })
	assert.deepEqual(calls[beforePlayPause], ['-e', 'tell application "Music" to playpause'])

	const beforeNext = calls.length
	await backend.run({ type: 'next' })
	assert.deepEqual(calls[beforeNext], ['-e', 'tell application "Music" to next track'])

	const beforePrevious = calls.length
	await backend.run({ type: 'previous' })
	assert.deepEqual(calls[beforePrevious], ['-e', 'tell application "Music" to previous track'])
})

void test('stop sends `stop` on Music but falls back to `pause` on Spotify', async () => {
	const musicHost = makeHost('Music')
	const musicState = makeFakeState({ running: [MUSIC.bundleId], music: stateOutput({ state: 'playing' }) })
	const music = makeBackend(musicHost.host, defaultRespond(musicState))
	await music.backend.poll()
	const musicCallsBefore = music.calls.length
	await music.backend.run({ type: 'stop' })
	assert.deepEqual(music.calls[musicCallsBefore], ['-e', 'tell application "Music" to stop'])

	const spotifyHost = makeHost('Spotify')
	const spotifyState = makeFakeState({ running: [SPOTIFY.bundleId], spotify: stateOutput({ state: 'playing' }) })
	const spotify = makeBackend(spotifyHost.host, defaultRespond(spotifyState))
	await spotify.backend.poll()
	const spotifyCallsBefore = spotify.calls.length
	await spotify.backend.run({ type: 'stop' })
	assert.deepEqual(spotify.calls[spotifyCallsBefore], ['-e', 'tell application "Spotify" to pause'])
})

void test('shuffle toggle reads the cached current value and sends the inverse', async () => {
	const { host } = makeHost('Music')
	const state = makeFakeState({ running: [MUSIC.bundleId], music: stateOutput({ state: 'playing', shuffle: 'true' }) })
	const { backend, calls } = makeBackend(host, defaultRespond(state))
	await backend.poll()

	const before = calls.length
	await backend.run({ type: 'shuffle', mode: 'toggle' })
	assert.deepEqual(calls[before], ['-e', 'tell application "Music" to set shuffle enabled to false'])
})

void test('a loop cycle request for Track on Spotify falls back to Playlist and logs it at debug', async () => {
	const { host, logs } = makeHost('Spotify')
	const state = makeFakeState({
		running: [SPOTIFY.bundleId],
		spotify: stateOutput({ state: 'playing', loop: 'false' }),
	})
	const { backend, calls } = makeBackend(host, defaultRespond(state))
	await backend.poll()

	const before = calls.length
	await backend.run({ type: 'loop', mode: 'Track' })
	assert.deepEqual(calls[before], ['-e', 'tell application "Spotify" to set repeating to true'])
	assert.ok(logs.some(([level, message]) => level === 'debug' && message.includes('Playlist instead')))
})

void test('volume up/down/set are clamped to 0-100', async () => {
	const { host } = makeHost('Music')
	const state = makeFakeState({ running: [MUSIC.bundleId], music: stateOutput({ state: 'playing', volume: '98' }) })
	const { backend, calls } = makeBackend(host, defaultRespond(state))
	await backend.poll()

	const before = calls.length
	await backend.run({ type: 'volume', op: 'up', value: 10 })
	assert.deepEqual(calls[before], ['-e', 'tell application "Music" to set sound volume to 100'])
})

void test('seek clamps the resulting position to [0, length]', async () => {
	const { host } = makeHost('Music')
	const state = makeFakeState({
		running: [MUSIC.bundleId],
		music: stateOutput({ state: 'playing', position: '170', duration: '180' }),
	})
	const { backend, calls } = makeBackend(host, defaultRespond(state))
	await backend.poll()

	const before = calls.length
	await backend.run({ type: 'seek', seconds: 20 })
	assert.deepEqual(calls[before], ['-e', 'tell application "Music" to set player position to 180'])
})

void test('a command with no player selected logs at debug and never calls the runner', async () => {
	const { host, logs } = makeHost('auto')
	const state = makeFakeState({ running: [] })
	const { backend, calls } = makeBackend(host, defaultRespond(state))
	await backend.poll()

	const before = calls.length
	await backend.run({ type: 'play' })
	assert.equal(calls.length, before, 'no player selected: the runner must not be called at all')
	assert.ok(logs.some(([level, message]) => level === 'debug' && message.includes('no player selected')))
})

void test('every command refreshes the state immediately afterwards', async () => {
	const { host } = makeHost('Music')
	const state = makeFakeState({ running: [MUSIC.bundleId], music: stateOutput({ state: 'paused' }) })
	const { backend } = makeBackend(host, defaultRespond(state))
	await backend.poll()
	assert.equal(backend.getSnapshot().selected?.playbackStatus, 'Paused')

	state.music = stateOutput({ state: 'playing' })
	await backend.run({ type: 'play' })

	assert.equal(backend.getSnapshot().selected?.playbackStatus, 'Playing')
})
