import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import dbus from '@particle/dbus-next'
import type { MessageBus } from '@particle/dbus-next'
import type { LogLevel } from '@companion-module/base'
import { runMprisCommand } from './commands.js'
import { startFakePlayer, type FakePlayer } from './fixtures/fakePlayer.js'
import { MprisTracker } from './tracker.js'

const hasDbusSession = typeof process.env.DBUS_SESSION_BUS_ADDRESS === 'string'
const skipReason = 'dbus-run-session is not available; skipping D-Bus integration test'

type LogEntry = { level: LogLevel; message: string }

function createLogger(): { log: (level: LogLevel, message: string) => void; entries: LogEntry[] } {
	const entries: LogEntry[] = []
	return { log: (level, message) => entries.push({ level, message }), entries }
}

async function connect(address: string): Promise<MessageBus> {
	const bus = dbus.sessionBus({ busAddress: address })
	await once(bus, 'connect')
	return bus
}

async function waitFor(predicate: () => boolean, description: string, timeoutMs = 10_000): Promise<void> {
	const start = Date.now()
	while (!predicate()) {
		if (Date.now() - start > timeoutMs) {
			throw new Error(`timed out waiting for: ${description}`)
		}
		await new Promise((resolve) => setTimeout(resolve, 20))
	}
}

async function withTracker(
	run: (tracker: MprisTracker, fakePlayer: FakePlayer, logger: ReturnType<typeof createLogger>) => Promise<void>,
): Promise<void> {
	const address = process.env.DBUS_SESSION_BUS_ADDRESS as string
	const playerBus = await connect(address)
	const clientBus = await connect(address)
	const fakePlayer = await startFakePlayer(playerBus, `commandtest${Math.random().toString(36).slice(2)}`)
	const tracker = new MprisTracker(clientBus, { getConfiguredPlayer: () => 'auto', onUpdate: () => {} })
	const logger = createLogger()

	try {
		await tracker.start()
		await waitFor(() => tracker.getSnapshot().players.length === 1, 'the fake player to be discovered')
		await run(tracker, fakePlayer, logger)
	} finally {
		tracker.destroy()
		await fakePlayer.disconnect()
		clientBus.disconnect()
		playerBus.disconnect()
	}
}

void test(
	'transport commands call the matching D-Bus method on the selected player',
	{ skip: !hasDbusSession && skipReason },
	async () => {
		await withTracker(async (tracker, fakePlayer, { log }) => {
			await runMprisCommand(tracker, { type: 'play' }, log)
			assert.equal(fakePlayer.interface.playCalls, 1)
			await runMprisCommand(tracker, { type: 'pause' }, log)
			assert.equal(fakePlayer.interface.pauseCalls, 1)
			await runMprisCommand(tracker, { type: 'playpause' }, log)
			assert.equal(fakePlayer.interface.playPauseCalls, 1)
			await runMprisCommand(tracker, { type: 'next' }, log)
			assert.equal(fakePlayer.interface.nextCalls, 1)
			await runMprisCommand(tracker, { type: 'previous' }, log)
			assert.equal(fakePlayer.interface.previousCalls, 1)
			await runMprisCommand(tracker, { type: 'stop' }, log)
			assert.equal(fakePlayer.interface.stopCalls, 1)
		})
	},
)

void test('no player selected: logs at debug level and does not throw', async () => {
	const logger = createLogger()
	await runMprisCommand(null, { type: 'play' }, logger.log)
	assert.ok(logger.entries.some((entry) => entry.level === 'debug' && entry.message.includes('no player selected')))
})

void test('shuffle command toggles, forces on and forces off', { skip: !hasDbusSession && skipReason }, async () => {
	await withTracker(async (tracker, fakePlayer, { log }) => {
		assert.equal(fakePlayer.interface.shuffle, false)
		await runMprisCommand(tracker, { type: 'shuffle', mode: 'toggle' }, log)
		assert.equal(fakePlayer.interface.shuffle, true)
		await runMprisCommand(tracker, { type: 'shuffle', mode: 'off' }, log)
		assert.equal(fakePlayer.interface.shuffle, false)
		await runMprisCommand(tracker, { type: 'shuffle', mode: 'on' }, log)
		assert.equal(fakePlayer.interface.shuffle, true)
	})
})

void test('loop command cycles and sets a chosen mode', { skip: !hasDbusSession && skipReason }, async () => {
	await withTracker(async (tracker, fakePlayer, { log }) => {
		assert.equal(fakePlayer.interface.loopStatus, 'None')
		await runMprisCommand(tracker, { type: 'loop', mode: 'cycle' }, log)
		assert.equal(fakePlayer.interface.loopStatus, 'Playlist')
		await runMprisCommand(tracker, { type: 'loop', mode: 'cycle' }, log)
		assert.equal(fakePlayer.interface.loopStatus, 'Track')
		await runMprisCommand(tracker, { type: 'loop', mode: 'None' }, log)
		assert.equal(fakePlayer.interface.loopStatus, 'None')
	})
})

void test(
	'volume command steps up/down and sets, clamped to 0-100',
	{ skip: !hasDbusSession && skipReason },
	async () => {
		await withTracker(async (tracker, fakePlayer, { log }) => {
			fakePlayer.interface.volume = 0.5
			await runMprisCommand(tracker, { type: 'volume', op: 'up', value: 5 }, log)
			assert.equal(fakePlayer.interface.volume, 0.55)
			await runMprisCommand(tracker, { type: 'volume', op: 'down', value: 20 }, log)
			assert.equal(fakePlayer.interface.volume, 0.35)
			await runMprisCommand(tracker, { type: 'volume', op: 'set', value: 150 }, log)
			assert.equal(fakePlayer.interface.volume, 1, 'an out-of-range set must be clamped to 100%')
		})
	},
)

void test(
	'volume command on a player that rejects volume control does not throw and logs a warning',
	{ skip: !hasDbusSession && skipReason },
	async () => {
		const address = process.env.DBUS_SESSION_BUS_ADDRESS as string
		const playerBus = await connect(address)
		const clientBus = await connect(address)
		const fakePlayer = await startFakePlayer(playerBus, 'novolume', { volumeControllable: false })
		const tracker = new MprisTracker(clientBus, { getConfiguredPlayer: () => 'auto', onUpdate: () => {} })
		const logger = createLogger()
		try {
			await tracker.start()
			await waitFor(() => tracker.getSnapshot().players.length === 1, 'the fake player to be discovered')
			await assert.doesNotReject(runMprisCommand(tracker, { type: 'volume', op: 'up', value: 5 }, logger.log))
			assert.ok(logger.entries.some((entry) => entry.level === 'warn' && entry.message.includes('volume up failed')))
		} finally {
			tracker.destroy()
			await fakePlayer.disconnect()
			clientBus.disconnect()
			playerBus.disconnect()
		}
	},
)

void test(
	'seek command calls Seek with the offset in microseconds',
	{ skip: !hasDbusSession && skipReason },
	async () => {
		await withTracker(async (tracker, fakePlayer, { log }) => {
			await runMprisCommand(tracker, { type: 'seek', seconds: 10 }, log)
			assert.deepEqual(fakePlayer.interface.seekCalls, [10_000_000n])
			await runMprisCommand(tracker, { type: 'seek', seconds: -3 }, log)
			assert.deepEqual(fakePlayer.interface.seekCalls, [10_000_000n, -3_000_000n])
		})
	},
)
