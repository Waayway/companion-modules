#!/usr/bin/env node
// Owner's real-Mac check for the macOS media backend. Plain Node, no dependencies: imports the
// REAL backend code straight from the built module's dist/ (not a copy, not a mock) and runs it
// against the REAL osascript on this machine for about 10 seconds. See README.md in this folder
// for exactly what to build first and what the Automation prompt looks like.
//
// Usage:
//   node check.mjs                     read-only: detect Music/Spotify, print their state
//   node check.mjs --commands          also send a short sequence of safe commands
//   node check.mjs --module-dir=<dir>  use <dir>/dist/backends/macos/index.js instead of the
//                                      default dev checkout (e.g. a packaged `.../media` folder)
//
// Exit code is non-zero if any check failed.
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const runCommands = args.includes('--commands')
const moduleDirArg = args.find((a) => a.startsWith('--module-dir='))?.split('=').slice(1).join('=')
const moduleDir = moduleDirArg ?? path.resolve(__dirname, '..', '..', 'modules', 'media')
const backendEntry = path.join(moduleDir, 'dist', 'backends', 'macos', 'index.js')

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms))
}

let MacOsBackend
try {
	;({ MacOsBackend } = await import(backendEntry))
} catch (err) {
	console.error(`Could not import the built backend from ${backendEntry}`)
	console.error(`Run "yarn build" in ${moduleDir} first (see README.md in this folder).`)
	console.error(err.message)
	process.exitCode = 1
	process.exit(1)
}

const logs = []
const statusHistory = []
let lastSnapshot = { players: [], selected: null }

const host = {
	getConfiguredPlayer: () => 'auto',
	onSnapshot: (snapshot) => {
		lastSnapshot = snapshot
	},
	onStatus: (status) => {
		statusHistory.push(status)
	},
	log: (level, message) => {
		logs.push({ level, message })
	},
}

console.log(`backend module: ${backendEntry}`)
console.log('Starting the macOS backend against the real osascript for ~10s...')
console.log('(macOS may show an Automation permission prompt the first time - see README.md)')

const backend = new MacOsBackend({ host, osascriptPath: '', pollMs: 1000 })
backend.start()
await sleep(10_000)

const snapshotAfterPolling = lastSnapshot
let failed = false

function reportFatalStatus() {
	const fatal = statusHistory.find((s) => typeof s === 'object' && s !== null)
	if (fatal) {
		console.log(`\nFATAL: ${fatal.error}`)
		failed = true
	}
}

function checkRow(label, pass) {
	console.log(`  [${pass ? ' OK ' : 'FAIL'}] ${label}`)
	if (!pass) failed = true
}

reportFatalStatus()

if (snapshotAfterPolling.players.length === 0) {
	console.log('\nNeither Music nor Spotify is running. Launch one and re-run this check.')
} else {
	for (const player of snapshotAfterPolling.players) {
		console.log(`\n${player.name} (${player.id})`)
		console.log(`  state:    ${player.playbackStatus}`)
		console.log(`  track:    ${player.title ?? '(none)'} - ${player.artist ?? '-'} - ${player.album ?? '-'}`)
		console.log(`  volume:   ${player.volumePercent ?? '(unknown)'}%`)
		console.log(`  shuffle:  ${player.shuffle === null ? '(unknown)' : player.shuffle ? 'on' : 'off'}`)
		console.log(`  loop:     ${player.loop ?? '(unknown)'}`)
		console.log(`  position: ${player.positionSeconds ?? '(unknown)'}s / ${player.lengthSeconds ?? '(unknown)'}s`)
		console.log('  checks:')
		checkRow('state read', true)
		checkRow('playback status recognized', ['Playing', 'Paused', 'Stopped'].includes(player.playbackStatus))
		checkRow('volume read', player.volumePercent !== null)
		checkRow('shuffle read', player.shuffle !== null)
		checkRow('loop read', player.loop !== null)
	}
}

if (runCommands) {
	if (!snapshotAfterPolling.selected) {
		console.log('\n--commands: no player selected, skipping (nothing is running, or "player" config did not match)')
	} else {
		console.log(`\n--commands: running a safe command sequence against ${snapshotAfterPolling.selected.name}`)
		const sequence = [
			{ label: 'play/pause (1st toggle)', command: { type: 'playpause' } },
			{ label: 'play/pause (2nd toggle, back to original)', command: { type: 'playpause' } },
			{ label: 'volume up by 1', command: { type: 'volume', op: 'up', value: 1 } },
			{ label: 'volume down by 1 (back to original)', command: { type: 'volume', op: 'down', value: 1 } },
		]
		for (const { label, command } of sequence) {
			const logsBefore = logs.length
			await backend.run(command)
			await sleep(1500)
			const newWarnings = logs.slice(logsBefore).filter((l) => l.level === 'warn' || l.level === 'error')
			const ok = newWarnings.length === 0
			checkRow(label, ok)
			if (!ok) for (const w of newWarnings) console.log(`         ${w.level}: ${w.message}`)
		}
	}
}

backend.stop()

const warnings = logs.filter((l) => l.level === 'warn' || l.level === 'error')
if (warnings.length > 0) {
	console.log(`\n${warnings.length} warning(s) logged during the run:`)
	for (const w of warnings) console.log(`  [${w.level}] ${w.message}`)
}

console.log(failed ? '\nFAILED' : '\nOK')
process.exitCode = failed ? 1 : 0
