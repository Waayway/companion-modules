import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
	UNIT_SEPARATOR,
	classifyRunError,
	parseAppStateOutput,
	parseDurationSeconds,
	parsePositionSeconds,
	parseRunningBundleIds,
	parseVolumePercent,
} from './parse.js'

function fields(...values: string[]): string {
	return values.join(UNIT_SEPARATOR)
}

void test('parseAppStateOutput reads every field for a Music track', () => {
	const output = fields('playing', 'Song Title', 'The Artist', 'The Album', '222.5', '41.2', '73', 'true', 'all')
	assert.deepEqual(parseAppStateOutput(output), {
		playerState: 'playing',
		title: 'Song Title',
		artist: 'The Artist',
		album: 'The Album',
		durationRaw: '222.5',
		positionRaw: '41.2',
		volumeRaw: '73',
		shuffleRaw: 'true',
		loopRaw: 'all',
	})
})

void test('parseAppStateOutput tolerates a trailing newline from osascript', () => {
	const output = fields('stopped', '', '', '', '0', '0', '50', 'false', 'off') + '\n'
	const parsed = parseAppStateOutput(output)
	assert.equal(parsed?.playerState, 'stopped')
	assert.equal(parsed?.loopRaw, 'off')
})

void test('parseAppStateOutput reports no current track as null title/artist/album, player state still present', () => {
	const output = fields('stopped', '', '', '', '0', '0', '50', 'false', 'off')
	assert.deepEqual(parseAppStateOutput(output), {
		playerState: 'stopped',
		title: null,
		artist: null,
		album: null,
		durationRaw: '0',
		positionRaw: '0',
		volumeRaw: '50',
		shuffleRaw: 'false',
		loopRaw: 'off',
	})
})

void test('parseAppStateOutput reads fast forwarding as the raw player state (mapping happens in apps.ts)', () => {
	const output = fields('fast forwarding', 'Song', 'Artist', 'Album', '180', '90', '100', 'false', 'one')
	assert.equal(parseAppStateOutput(output)?.playerState, 'fast forwarding')
})

void test('parseAppStateOutput and parseDurationSeconds handle Spotify integer-millisecond durations', () => {
	const output = fields('playing', 'Song', 'Artist', 'Album', '222500', '41', '73', 'true', 'true')
	const parsed = parseAppStateOutput(output)
	assert.equal(parsed?.durationRaw, '222500')
	assert.equal(parseDurationSeconds(parsed.durationRaw, 'milliseconds'), 222.5)
})

void test('parseDurationSeconds passes Music real seconds through unchanged', () => {
	assert.equal(parseDurationSeconds('222.5', 'seconds'), 222.5)
})

void test('parseAppStateOutput tolerates titles containing quotes, tabs and unicode', () => {
	const title = 'Song "Title"\twith\ttabs 日本語 🎵'
	const output = fields('playing', title, 'Artist', 'Album', '180', '0', '100', 'false', 'off')
	assert.equal(parseAppStateOutput(output)?.title, title)
})

void test('parseAppStateOutput returns null for garbage output (wrong field count)', () => {
	assert.equal(parseAppStateOutput('not the right shape at all'), null)
	assert.equal(parseAppStateOutput(''), null)
	assert.equal(parseAppStateOutput(fields('too', 'few', 'fields')), null)
})

void test('parsePositionSeconds and parseVolumePercent return null for non-numeric input', () => {
	assert.equal(parsePositionSeconds('not a number'), null)
	assert.equal(parseVolumePercent('not a number'), null)
	assert.equal(parseDurationSeconds('not a number', 'seconds'), null)
})

void test('parseRunningBundleIds splits the JXA newline-joined list and drops blank lines', () => {
	assert.deepEqual(parseRunningBundleIds('com.apple.Music\ncom.spotify.client\n'), [
		'com.apple.Music',
		'com.spotify.client',
	])
	assert.deepEqual(parseRunningBundleIds(''), [])
	assert.deepEqual(parseRunningBundleIds('\n\n'), [])
})

void test('classifyRunError recognises the Automation permission error and names the app', () => {
	const classified = classifyRunError(
		{ message: 'Command failed', stderr: 'execution error: Not authorized to send Apple events to Music. (-1743)' },
		'Music',
	)
	assert.deepEqual(classified, {
		kind: 'not-authorized',
		message: 'Allow Companion to control Music in System Settings > Privacy & Security > Automation',
	})
})

void test('classifyRunError recognises ENOENT as osascript missing', () => {
	assert.deepEqual(classifyRunError({ message: 'spawn ENOENT', code: 'ENOENT' }), {
		kind: 'not-found',
		message: 'osascript not found',
	})
})

void test('classifyRunError recognises a not-scriptable app', () => {
	const classified = classifyRunError(
		{ message: 'Command failed', stderr: "Finder got an error: Finder doesn't understand the frobnicate message." },
		'Finder',
	)
	assert.equal(classified.kind, 'not-scriptable')
})

void test('classifyRunError treats a killed (timed out) call as timeout, not a connection error', () => {
	assert.deepEqual(classifyRunError({ message: 'Command failed', killed: true }), {
		kind: 'timeout',
		message: 'osascript timed out',
	})
})

void test('classifyRunError marks an aborted call distinctly, with no message to log', () => {
	assert.deepEqual(classifyRunError({ message: 'The operation was aborted', aborted: true }), { kind: 'aborted' })
})

void test('classifyRunError falls back to unknown for anything else, never throwing', () => {
	const classified = classifyRunError({ message: 'some other AppleScript error' })
	assert.equal(classified.kind, 'unknown')
	assert.equal(classified.kind === 'unknown' && classified.message, 'some other AppleScript error')
})
