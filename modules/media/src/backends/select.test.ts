import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectBackendKind } from './select.js'

void test('an explicit "mpris" backend is honoured regardless of platform', () => {
	assert.deepEqual(selectBackendKind('mpris', 'darwin'), { kind: 'mpris' })
})

void test('an explicit "macos" backend is honoured regardless of platform', () => {
	assert.deepEqual(selectBackendKind('macos', 'linux'), { kind: 'macos' })
})

void test('auto picks mpris on linux', () => {
	assert.deepEqual(selectBackendKind('auto', 'linux'), { kind: 'mpris' })
})

void test('auto picks macos on darwin', () => {
	assert.deepEqual(selectBackendKind('auto', 'darwin'), { kind: 'macos' })
})

void test('auto on an unsupported platform reports a clear error', () => {
	assert.deepEqual(selectBackendKind('auto', 'win32'), {
		kind: 'error',
		message: 'No media backend for this platform',
	})
})
