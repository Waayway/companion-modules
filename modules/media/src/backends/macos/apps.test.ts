import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MUSIC, SPOTIFY, loopModeToRaw, parseLoopMode, parsePlaybackStatus } from './apps.js'

void test('parsePlaybackStatus maps fast forwarding/rewinding to Playing', () => {
	assert.equal(parsePlaybackStatus('playing'), 'Playing')
	assert.equal(parsePlaybackStatus('fast forwarding'), 'Playing')
	assert.equal(parsePlaybackStatus('rewinding'), 'Playing')
	assert.equal(parsePlaybackStatus('paused'), 'Paused')
	assert.equal(parsePlaybackStatus('stopped'), 'Stopped')
	assert.equal(parsePlaybackStatus('garbage'), 'Stopped')
})

void test('Music loop mode round-trips off/one/all through None/Track/Playlist', () => {
	assert.equal(parseLoopMode(MUSIC, 'off'), 'None')
	assert.equal(parseLoopMode(MUSIC, 'one'), 'Track')
	assert.equal(parseLoopMode(MUSIC, 'all'), 'Playlist')
	assert.equal(loopModeToRaw(MUSIC, 'None'), 'off')
	assert.equal(loopModeToRaw(MUSIC, 'Track'), 'one')
	assert.equal(loopModeToRaw(MUSIC, 'Playlist'), 'all')
})

void test('Spotify loop mode has only None/Playlist, from the repeating boolean', () => {
	assert.equal(parseLoopMode(SPOTIFY, 'false'), 'None')
	assert.equal(parseLoopMode(SPOTIFY, 'true'), 'Playlist')
	assert.equal(loopModeToRaw(SPOTIFY, 'None'), 'false')
	assert.equal(loopModeToRaw(SPOTIFY, 'Playlist'), 'true')
})

void test('an unrecognised Music loop value falls back to None', () => {
	assert.equal(parseLoopMode(MUSIC, 'garbage'), 'None')
})

void test('app specs record the Music/Spotify differences the brief calls out', () => {
	assert.equal(MUSIC.bundleId, 'com.apple.Music')
	assert.equal(MUSIC.supportsStop, true)
	assert.equal(MUSIC.supportsTrackLoop, true)
	assert.equal(MUSIC.durationUnit, 'seconds')

	assert.equal(SPOTIFY.bundleId, 'com.spotify.client')
	assert.equal(SPOTIFY.supportsStop, false)
	assert.equal(SPOTIFY.supportsTrackLoop, false)
	assert.equal(SPOTIFY.durationUnit, 'milliseconds')
})
