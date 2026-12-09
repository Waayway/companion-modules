#!/usr/bin/env node
// A fake `osascript` for the macOS media backend's e2e smoke test: emulates a running Music.app.
// Invoked fresh by `execFile` on every poll/command (like the real osascript), so "memory" is a
// small JSON state file under $TMPDIR (inherited from the module process, which inherited it from
// Companion) rather than actual process memory. Recognises our own scripts by the exact text
// `modules/media/src/backends/macos/scripts.ts` builds, applies commands to the state file, and
// logs every invocation (full argv) as a JSON line to a sibling log file.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const STATE_FILE = path.join(os.tmpdir(), 'cm-smoke-fake-music-state.json')
const LOG_FILE = path.join(os.tmpdir(), 'cm-smoke-fake-music-log.jsonl')
const UNIT_SEPARATOR = ''

const DEFAULT_STATE = {
	running: true,
	playerState: 'paused',
	title: 'Smoke Song',
	artist: 'Smoke Artist',
	album: 'Smoke Album',
	duration: 180,
	position: 0,
	volume: 50,
	shuffle: false,
	loop: 'off',
}

function readState() {
	try {
		return { ...DEFAULT_STATE, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) }
	} catch {
		return { ...DEFAULT_STATE }
	}
}

function writeState(state) {
	fs.writeFileSync(STATE_FILE, JSON.stringify(state))
}

function appendLog(args) {
	try {
		fs.appendFileSync(LOG_FILE, `${JSON.stringify({ time: Date.now(), args })}\n`)
	} catch {
		// best effort only: a failure to log must never fail the fake call itself
	}
}

function respondToRunningApps(state) {
	process.stdout.write(state.running ? 'com.apple.Music' : '')
}

function respondToStateRead(state) {
	const fields = [
		state.playerState,
		state.title,
		state.artist,
		state.album,
		String(state.duration),
		String(state.position),
		String(state.volume),
		String(state.shuffle),
		state.loop,
	]
	process.stdout.write(fields.join(UNIT_SEPARATOR))
}

function applyCommand(state, script) {
	if (/\bto play\b/.test(script)) {
		state.playerState = 'playing'
	} else if (/\bto pause\b/.test(script)) {
		state.playerState = 'paused'
	} else if (/\bto playpause\b/.test(script)) {
		state.playerState = state.playerState === 'playing' ? 'paused' : 'playing'
	} else if (/\bto stop\b/.test(script)) {
		state.playerState = 'stopped'
	} else if (/\bto next track\b/.test(script)) {
		state.title = 'Next Song'
	} else if (/\bto previous track\b/.test(script)) {
		state.title = 'Previous Song'
	} else {
		const shuffle = /set shuffle enabled to (true|false)/.exec(script)
		if (shuffle) state.shuffle = shuffle[1] === 'true'
		const loop = /set song repeat to (off|one|all)/.exec(script)
		if (loop) state.loop = loop[1]
		const volume = /set sound volume to ([\d.]+)/.exec(script)
		if (volume) state.volume = Number(volume[1])
		const position = /set player position to ([\d.]+)/.exec(script)
		if (position) state.position = Number(position[1])
	}
}

function main() {
	const args = process.argv.slice(2)
	appendLog(args)

	if (args[0] === '-l') {
		respondToRunningApps(readState())
		return
	}

	const script = args[1] ?? ''
	if (script.includes('text item delimiters')) {
		respondToStateRead(readState())
		return
	}

	const state = readState()
	applyCommand(state, script)
	writeState(state)
}

main()
