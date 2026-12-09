import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { MediaCommand } from '../backend/types.js'
import type { ActionModuleContext } from './helpers.js'
import { TransportActions } from './transport.js'
import { ShuffleActions } from './shuffle.js'
import { LoopActions } from './loop.js'
import { VolumeActions } from './volume.js'
import { SeekActions } from './seek.js'
import { SelectPlayerActions } from './selectPlayer.js'

/** Captures every command forwarded to `runCommand`, without touching any backend. */
function fakeModule(): ActionModuleContext & { commands: MediaCommand[]; overrides: (string | null)[] } {
	const commands: MediaCommand[] = []
	const overrides: (string | null)[] = []
	return {
		commands,
		overrides,
		log: () => {},
		runCommand: async (command) => {
			commands.push(command)
		},
		setPlayerOverride: (player) => {
			overrides.push(player)
		},
	}
}

async function invoke(
	definitions: Record<string, unknown>,
	id: string,
	options: Record<string, unknown>,
): Promise<void> {
	const definition = definitions[id] as { callback: (event: unknown) => unknown } | undefined
	if (!definition) throw new Error(`no such action definition: ${id}`)
	await definition.callback({ options })
}

void test('transport actions forward the matching command type', async () => {
	const self = fakeModule()
	const actions = TransportActions(self)
	for (const id of ['play', 'pause', 'playpause', 'stop', 'next', 'previous'] as const) {
		await invoke(actions, id, {})
	}
	assert.deepEqual(
		self.commands,
		['play', 'pause', 'playpause', 'stop', 'next', 'previous'].map((type) => ({ type })),
	)
})

void test('shuffle action forwards the chosen mode', async () => {
	const self = fakeModule()
	await invoke(ShuffleActions(self), 'shuffle', { mode: 'toggle' })
	assert.deepEqual(self.commands, [{ type: 'shuffle', mode: 'toggle' }])
})

void test('loop action forwards cycle or a chosen mode', async () => {
	const self = fakeModule()
	await invoke(LoopActions(self), 'loop', { mode: 'cycle' })
	await invoke(LoopActions(self), 'loop', { mode: 'Track' })
	assert.deepEqual(self.commands, [
		{ type: 'loop', mode: 'cycle' },
		{ type: 'loop', mode: 'Track' },
	])
})

void test('volume actions forward op and value', async () => {
	const self = fakeModule()
	await invoke(VolumeActions(self), 'volume_up', { step: 5 })
	await invoke(VolumeActions(self), 'volume_down', { step: 10 })
	await invoke(VolumeActions(self), 'volume_set', { value: 42 })
	assert.deepEqual(self.commands, [
		{ type: 'volume', op: 'up', value: 5 },
		{ type: 'volume', op: 'down', value: 10 },
		{ type: 'volume', op: 'set', value: 42 },
	])
})

void test('seek action forwards the relative offset in seconds', async () => {
	const self = fakeModule()
	await invoke(SeekActions(self), 'seek', { seconds: -3 })
	assert.deepEqual(self.commands, [{ type: 'seek', seconds: -3 }])
})

void test('select player sets or clears the override, never calling runCommand', async () => {
	const self = fakeModule()
	await invoke(SelectPlayerActions(self), 'select_player', { player: 'spotify' })
	await invoke(SelectPlayerActions(self), 'select_player', { player: 'auto' })
	assert.deepEqual(self.overrides, ['spotify', null])
	assert.deepEqual(self.commands, [])
})
