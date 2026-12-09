import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { DEFAULT_OSASCRIPT_PATH, ExecFileOsascriptRunner } from './runner.js'

const moduleDir = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..')
const childScript = path.join(moduleDir, 'dist', 'backends', 'macos', 'fixtures', 'fakeOsascriptChild.js')

function freshSignal(): AbortSignal {
	return new AbortController().signal
}

void test('DEFAULT_OSASCRIPT_PATH is the real macOS path', () => {
	assert.equal(DEFAULT_OSASCRIPT_PATH, '/usr/bin/osascript')
})

void test('run() resolves with stdout on success, with args passed through execFile (never a shell)', async () => {
	const runner = new ExecFileOsascriptRunner(process.execPath)
	const stdout = await runner.run([childScript, 'echo', 'hello; rm -rf /tmp/doesnotmatter', 'world'], freshSignal())
	assert.equal(stdout, 'hello; rm -rf /tmp/doesnotmatter|world')
})

void test('run() rejects with a RunError carrying stderr on a non-zero exit', async () => {
	const runner = new ExecFileOsascriptRunner(process.execPath)
	await assert.rejects(
		runner.run(
			[childScript, 'fail', 'execution error: Not authorized to send Apple events to Music. (-1743)'],
			freshSignal(),
		),
		(err: unknown) => {
			const runError = err as { stderr?: string; code?: unknown }
			assert.match(runError.stderr ?? '', /-1743/)
			return true
		},
	)
})

void test('run() rejects with code ENOENT when the binary does not exist', async () => {
	const runner = new ExecFileOsascriptRunner('/no/such/binary/osascript')
	await assert.rejects(runner.run(['-e', 'return 1'], freshSignal()), (err: unknown) => {
		const runError = err as { code?: unknown }
		assert.equal(runError.code, 'ENOENT')
		return true
	})
})

void test('run() kills and rejects a call that exceeds the timeout', async () => {
	const runner = new ExecFileOsascriptRunner(process.execPath)
	await assert.rejects(runner.run([childScript, 'sleep', '30000'], freshSignal()), (err: unknown) => {
		const runError = err as { killed?: boolean }
		assert.equal(runError.killed, true)
		return true
	})
})

void test('run() kills and rejects a call whose signal is aborted, marked `aborted` not `killed`', async () => {
	const runner = new ExecFileOsascriptRunner(process.execPath)
	const controller = new AbortController()
	const promise = runner.run([childScript, 'sleep', '5000'], controller.signal)
	controller.abort()
	await assert.rejects(promise, (err: unknown) => {
		const runError = err as { aborted?: boolean }
		assert.equal(runError.aborted, true)
		return true
	})
})
