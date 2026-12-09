import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { MediaSnapshot, PlayerState } from './backend/types.js'
import { buildVariableValues } from './variables.js'

function player(overrides: Partial<PlayerState> = {}): PlayerState {
	return {
		id: 'org.mpris.MediaPlayer2.testplayer',
		name: 'testplayer',
		playbackStatus: 'Stopped',
		title: null,
		artist: null,
		album: null,
		volumePercent: null,
		shuffle: null,
		loop: null,
		positionSeconds: null,
		lengthSeconds: null,
		lastActiveAt: 0,
		...overrides,
	}
}

void test('buildVariableValues applies the "nothing playing" defaults when nothing is selected', () => {
	const snapshot: MediaSnapshot = { players: [], selected: null }
	assert.deepEqual(buildVariableValues(snapshot), {
		status: 'Stopped',
		player: '-',
		artist: '-',
		title: 'Nothing playing',
		album: '-',
		volume: '-',
		shuffle: 'off',
		loop: 'None',
		position: 0,
		length: 0,
		players: 0,
	})
})

void test('buildVariableValues reports the players count even when none is selected', () => {
	const untracked = player({ id: 'org.mpris.MediaPlayer2.mpv', name: 'mpv' })
	const snapshot: MediaSnapshot = { players: [untracked], selected: null }
	assert.equal(buildVariableValues(snapshot).players, 1)
})

void test('buildVariableValues maps a fully populated selected player', () => {
	const state = player({
		id: 'org.mpris.MediaPlayer2.spotify',
		name: 'spotify',
		playbackStatus: 'Playing',
		title: 'Song Title',
		artist: 'Artist Name',
		album: 'Album Name',
		volumePercent: 65,
		shuffle: true,
		loop: 'Track',
		positionSeconds: 90,
		lengthSeconds: 210,
	})
	const snapshot: MediaSnapshot = { players: [state], selected: state }
	assert.deepEqual(buildVariableValues(snapshot), {
		status: 'Playing',
		player: 'spotify',
		artist: 'Artist Name',
		title: 'Song Title',
		album: 'Album Name',
		volume: 65,
		shuffle: 'on',
		loop: 'Track',
		position: 90,
		length: 210,
		players: 1,
	})
})

void test('buildVariableValues does not truncate a long title', () => {
	const longTitle = 'A'.repeat(300)
	const state = player({ id: 'org.mpris.MediaPlayer2.mpv', name: 'mpv', title: longTitle })
	const snapshot: MediaSnapshot = { players: [state], selected: state }
	assert.equal(buildVariableValues(snapshot).title, longTitle)
})

void test('buildVariableValues falls back to "-" for a selected player with unknown volume', () => {
	const state = player({ id: 'org.mpris.MediaPlayer2.mpv', name: 'mpv' })
	const snapshot: MediaSnapshot = { players: [state], selected: state }
	assert.equal(buildVariableValues(snapshot).volume, '-')
})
