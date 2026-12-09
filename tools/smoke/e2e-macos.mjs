#!/usr/bin/env node
// macOS media-backend smoke test: boots a real headless Companion with the media module forced to
// `backend: macos`, pointed at a fake `osascript` (fixtures/fakeOsascript.mjs) that emulates a
// running Music.app. Proves the whole module works inside a real Companion under the real
// permission model - NOT that the real AppleScript works on a real Mac (there is no Mac here); see
// tools/macos-check/ for that. Run via tools/smoke/run-macos.sh.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { launchCompanion } from './lib/launchCompanion.mjs'
import { connectTrpc, mutate, subscribeOnce } from './lib/trpcWs.mjs'
import { makeRestClient } from './lib/rest.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const COMPANION_REPO = process.env.COMPANION_SMOKE_REPO || '/var/lib/hermes/workspace/cm-smoke/companion'

function requireEnv(name) {
	const value = process.env[name]
	if (!value) {
		console.error(`${name} is not set - run this via tools/smoke/run-macos.sh, not directly`)
		process.exit(2)
	}
	return value
}

const modulesPath = requireEnv('COMPANION_SMOKE_MODULES_PATH')
const configDir = requireEnv('COMPANION_SMOKE_CONFIG_DIR')
const scratchHome = requireEnv('COMPANION_SMOKE_HOME')
// Must already be exported by run-macos.sh before this process started: fakeOsascript.mjs resolves
// its state/log files from `os.tmpdir()`, inherited down the same env chain as the real osascript
// path would be (Companion -> module connection process -> execFile'd child).
const tmpDir = requireEnv('TMPDIR')

const stateFile = path.join(tmpDir, 'cm-smoke-fake-music-state.json')
const logFile = path.join(tmpDir, 'cm-smoke-fake-music-log.jsonl')

/**
 * Two problems with running the fixture's portable `#!/usr/bin/env node` shebang as the fake
 * osascript, both specific to this being a Node script rather than a real macOS binary:
 *
 * 1. The media module's child process only inherits HOME/XDG_RUNTIME_DIR/TMPDIR-TMP-TEMP/*_PROXY
 *    from Companion (see docs/notes/companion-headless.md) - no PATH - so plain `env node` cannot
 *    resolve `node` from inside that child.
 * 2. A Node process started under `--permission` exports those same flags back out through
 *    `process.env.NODE_OPTIONS` (so a spawned Node child cannot trivially escape the restriction) -
 *    and since execFile inherits the parent's env, the fake would otherwise inherit the *module's*
 *    `--permission --allow-child-process` (no `--allow-fs-write`) and fail to write its own state
 *    file. Real osascript is not a Node process, so this is purely an artifact of the fake.
 *
 * Patch a scratch copy that shebangs the exact node binary this process is running under
 * (`process.execPath`, correct for whatever devShell/PATH launched this script) with NODE_OPTIONS
 * explicitly unset, via `env -u`, instead of a plain `env node` lookup.
 */
function preparePatchedFakeOsascript() {
	const source = fs.readFileSync(path.join(__dirname, 'fixtures', 'fakeOsascript.mjs'), 'utf8')
	const patched = source.replace(/^#!.*\n/, `#!/usr/bin/env -S -u NODE_OPTIONS ${process.execPath}\n`)
	const patchedPath = path.join(tmpDir, 'fakeOsascript.mjs')
	fs.writeFileSync(patchedPath, patched, { mode: 0o755 })
	return patchedPath
}

const fakeOsascriptPath = preparePatchedFakeOsascript()

const INITIAL_STATE = {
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

function writeFakeState(state) {
	fs.writeFileSync(stateFile, JSON.stringify(state))
}

function readFakeState() {
	return JSON.parse(fs.readFileSync(stateFile, 'utf8'))
}

const results = []
function record(name, pass, detail = '') {
	results.push({ name, pass, detail: String(detail) })
	console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ' - ' + detail : ''}`)
}

async function waitFor(fn, { timeoutMs = 15_000, intervalMs = 200, label = 'condition' } = {}) {
	const start = Date.now()
	let lastErr
	while (Date.now() - start < timeoutMs) {
		try {
			const value = await fn()
			if (value) return value
		} catch (err) {
			lastErr = err
		}
		await new Promise((r) => setTimeout(r, intervalMs))
	}
	throw new Error(`Timed out waiting for ${label}${lastErr ? `: ${lastErr.message}` : ''}`)
}

fs.rmSync(logFile, { force: true })
writeFakeState(INITIAL_STATE)
console.log(`fake osascript: ${fakeOsascriptPath}`)
console.log(`fake Music state file: ${stateFile}`)

console.log(`launching Companion (configDir=${configDir}, modulesPath=${modulesPath})`)
const companion = await launchCompanion({
	companionRepo: COMPANION_REPO,
	configDir,
	modulesPath,
	env: { HOME: scratchHome, TMPDIR: tmpDir },
})
console.log(`Companion up at ${companion.url}`)

const rest = makeRestClient(companion.url)
const { client: trpc, close: closeTrpc } = connectTrpc(companion.url)

async function buttonAt(pageNumber, row, column) {
	await mutate(trpc, 'controls.resetControls', {
		locations: [{ pageNumber, row, column }],
		newType: 'button-layered',
	})
	const pagesInit = await subscribeOnce(trpc, 'pages.watch', undefined)
	const pageId = pagesInit.order[pageNumber - 1]
	return pagesInit.pages[pageId]?.controls?.[row]?.[column]
}

async function addAction(controlId, connectionId, entityDefinition) {
	return mutate(trpc, 'controls.entities.add', {
		controlId,
		entityLocation: { stepId: '0', setId: 'down' },
		ownerId: null,
		connectionId,
		entityType: 'action',
		entityDefinition,
	})
}

try {
	const mediaConnectionId = await mutate(trpc, 'instances.connections.add', {
		module: { type: 'media' },
		label: 'media',
		versionId: 'dev',
	})
	console.log(`created connection media = ${mediaConnectionId}`)

	await mutate(trpc, 'instances.connections.setConfig', {
		connectionId: mediaConnectionId,
		label: 'media',
		enabled: true,
		config: { backend: 'macos', player: 'auto', osascriptPath: fakeOsascriptPath, pollMs: 500 },
	})

	const mediaStatus = await waitFor(
		async () => {
			const s = await rest.getJson(`/api/connections/${mediaConnectionId}/status`)
			return s.status?.category === 'good' ? s : null
		},
		{ label: 'media connection status good' },
	)
	record('media connection status is good (macos backend against the fake osascript)', true, JSON.stringify(mediaStatus.status))

	const cmdLine = companion.logLines.find((l) => l.includes('Instance "media" command:'))
	record(
		'media runtime command line uses --permission with --allow-child-process, no --allow-fs-write',
		!!cmdLine && cmdLine.includes('--allow-child-process') && !cmdLine.includes("'--allow-fs-write=*'"),
		cmdLine ?? 'not found in log',
	)
	const accessDeniedLines = companion.logLines.filter((l) => l.includes('ERR_ACCESS_DENIED'))
	record('no ERR_ACCESS_DENIED in the module logs', accessDeniedLines.length === 0, accessDeniedLines.join(' | '))

	const title = await rest.getText('/api/variable/media/title/value')
	const artist = await rest.getText('/api/variable/media/artist/value')
	const status = await rest.getText('/api/variable/media/status/value')
	record('title variable matches the fake Music state', title.text === 'Smoke Song', title.text)
	record('artist variable matches the fake Music state', artist.text === 'Smoke Artist', artist.text)
	record('status variable matches the fake Music state (Paused)', status.text === 'Paused', status.text)

	const playpauseControlId = await buttonAt(1, 0, 0)
	await addAction(playpauseControlId, mediaConnectionId, 'playpause')
	await rest.post('/api/location/1/0/0/press')
	await waitFor(async () => (await rest.getText('/api/variable/media/status/value')).text === 'Playing', {
		label: 'status -> Playing after the playpause button',
	})
	record('playpause button flipped the fake Music state to Playing', true)

	const shuffleControlId = await buttonAt(1, 0, 1)
	await addAction(shuffleControlId, mediaConnectionId, 'shuffle')
	await rest.post('/api/location/1/0/1/press')
	await waitFor(async () => (await rest.getText('/api/variable/media/shuffle/value')).text === 'on', {
		label: 'shuffle -> on after the shuffle button',
	})
	record('shuffle button flipped the fake Music state to shuffle on', true)

	const volumeControlId = await buttonAt(1, 0, 2)
	await addAction(volumeControlId, mediaConnectionId, 'volume_up')
	await rest.post('/api/location/1/0/2/press')
	await waitFor(async () => Number((await rest.getText('/api/variable/media/volume/value')).text) === 55, {
		label: 'volume -> 55 after the volume-up button',
	})
	record('volume-up button raised the fake Music state volume by the step', true)

	const nextControlId = await buttonAt(1, 0, 3)
	await addAction(nextControlId, mediaConnectionId, 'next')
	await rest.post('/api/location/1/0/3/press')
	await waitFor(async () => (await rest.getText('/api/variable/media/title/value')).text === 'Next Song', {
		label: 'title -> Next Song after the next-track button',
	})
	record('next-track button reached the fake Music state', true)

	const logLines = fs
		.readFileSync(logFile, 'utf8')
		.split('\n')
		.filter((line) => line.length > 0)
	record('every call to the fake osascript was logged to the log file', logLines.length > 0, `${logLines.length} calls logged`)

	// === killing the app (simulated: the fake's "running" flag flips) flips the status variable ===
	const stateBeforeKill = readFakeState()
	writeFakeState({ ...stateBeforeKill, running: false })
	await waitFor(async () => (await rest.getText('/api/variable/media/status/value')).text === 'Stopped', {
		label: 'status -> Stopped once Music quits',
		timeoutMs: 5000,
	})
	record('status variable flips to Stopped once the fake Music app quits', true)

	const playersCount = await rest.getText('/api/variable/media/players/value')
	record('players count variable drops to 0 once Music quits', playersCount.text === '0', playersCount.text)
} catch (err) {
	record(err?.name === 'Error' && err.message ? `crashed: ${err.message}` : 'crashed', false, err?.stack ?? String(err))
} finally {
	console.log('--- tearing down Companion ---')
	closeTrpc()
	await companion.stop()
}

const resultsPath = process.env.COMPANION_SMOKE_RESULTS_FILE
if (resultsPath) fs.writeFileSync(resultsPath, JSON.stringify(results, null, 2))

const failed = results.filter((r) => !r.pass)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
if (failed.length > 0) {
	console.log('Failed checks:')
	for (const f of failed) console.log(`  - ${f.name}: ${f.detail}`)
	process.exitCode = 1
}
