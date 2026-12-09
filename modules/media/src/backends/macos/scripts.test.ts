import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MUSIC, SPOTIFY } from './apps.js'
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

void test('runningAppsArgs uses the JXA (-l JavaScript) bridge, never AppleScript', () => {
	const args = runningAppsArgs()
	assert.equal(args[0], '-l')
	assert.equal(args[1], 'JavaScript')
	assert.equal(args[2], '-e')
	assert.match(args[3] ?? '', /NSWorkspace\.sharedWorkspace\.runningApplications/)
	assert.match(args[3] ?? '', /ObjC\.import\('AppKit'\)/)
})

void test('stateArgs builds one `-e` call per app, reading the app-specific shuffle/loop properties', () => {
	const musicArgs = stateArgs(MUSIC)
	assert.equal(musicArgs[0], '-e')
	assert.match(musicArgs[1] ?? '', /tell application "Music"/)
	assert.match(musicArgs[1] ?? '', /shuffle enabled as string/)
	assert.match(musicArgs[1] ?? '', /song repeat as string/)
	assert.match(musicArgs[1] ?? '', /\(ASCII character 31\)/)

	const spotifyArgs = stateArgs(SPOTIFY)
	assert.match(spotifyArgs[1] ?? '', /tell application "Spotify"/)
	assert.match(spotifyArgs[1] ?? '', /shuffling as string/)
	assert.match(spotifyArgs[1] ?? '', /repeating as string/)
})

void test('stateArgs wraps the current-track read in a try, so a missing track cannot abort the whole read', () => {
	const script = stateArgs(MUSIC)[1] ?? ''
	const tryIndex = script.indexOf('try')
	const endTryIndex = script.indexOf('end try')
	const nameIndex = script.indexOf('name of current track')
	assert.ok(tryIndex >= 0 && endTryIndex > tryIndex, 'script has a try...end try block')
	assert.ok(nameIndex > tryIndex && nameIndex < endTryIndex, '"current track" access happens inside the try')
})

void test('playArgs/pauseArgs/playPauseArgs send the exact verb for either app', () => {
	assert.deepEqual(playArgs(MUSIC), ['-e', 'tell application "Music" to play'])
	assert.deepEqual(pauseArgs(SPOTIFY), ['-e', 'tell application "Spotify" to pause'])
	assert.deepEqual(playPauseArgs(SPOTIFY), ['-e', 'tell application "Spotify" to playpause'])
})

void test('stopArgs sends `stop` on Music but falls back to `pause` on Spotify', () => {
	assert.deepEqual(stopArgs(MUSIC), ['-e', 'tell application "Music" to stop'])
	assert.deepEqual(stopArgs(SPOTIFY), ['-e', 'tell application "Spotify" to pause'])
})

void test('nextTrackArgs/previousTrackArgs send the exact track-change verbs', () => {
	assert.deepEqual(nextTrackArgs(MUSIC), ['-e', 'tell application "Music" to next track'])
	assert.deepEqual(previousTrackArgs(SPOTIFY), ['-e', 'tell application "Spotify" to previous track'])
})

void test('setShuffleArgs writes the app-specific shuffle property as a bare AppleScript boolean', () => {
	assert.deepEqual(setShuffleArgs(MUSIC, true), ['-e', 'tell application "Music" to set shuffle enabled to true'])
	assert.deepEqual(setShuffleArgs(SPOTIFY, false), ['-e', 'tell application "Spotify" to set shuffling to false'])
})

void test('setLoopArgs writes the app-specific loop property with the raw literal given to it', () => {
	assert.deepEqual(setLoopArgs(MUSIC, 'one'), ['-e', 'tell application "Music" to set song repeat to one'])
	assert.deepEqual(setLoopArgs(SPOTIFY, 'true'), ['-e', 'tell application "Spotify" to set repeating to true'])
})

void test('setVolumeArgs/setPositionArgs embed a bare number, never a quoted string', () => {
	assert.deepEqual(setVolumeArgs(MUSIC, 42), ['-e', 'tell application "Music" to set sound volume to 42'])
	assert.deepEqual(setPositionArgs(SPOTIFY, 12.5), ['-e', 'tell application "Spotify" to set player position to 12.5'])
})
