import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mediaOnly } from './media-only.mjs'

const conn = (moduleId, label) => ({ moduleInstanceType: 'connection', moduleId, label, config: {}, secrets: {}, enabled: true })
const button = (connectionId, definitionId, text = '') => ({
	type: 'button-layered',
	style: { text },
	steps: { 0: { action_sets: { down: [{ connectionId, definitionId, options: {} }] } } },
	feedbacks: [],
})

function fixture() {
	return {
		instances: {
			M: conn('media', 'media'),
			G: conn('mangohud', 'mangohud'),
			D: conn('discord-api', 'discord'),
		},
		pages: {
			1: { name: 'MUSIC', controls: { 0: { 1: button('M', 'playpause', '$(media:title) $(image:play)') } } },
			2: { name: 'MUSIC+CALL', controls: { 0: { 1: button('D', 'selfMute') } } },
			3: { name: 'GAMING', controls: { 0: { 1: button('G', 'set_preset') } } },
			4: { name: 'TEXT ONLY', controls: { 0: { 1: button('M', 'next', '$(mangohud:preset_name)') } } },
		},
		imageLibrary: [{ info: { name: 'play' } }, { info: { name: 'hud_bar' } }],
		surfaces: { 'streamdeck:ABC': {} },
		surfaceGroups: { g: {} },
	}
}

test('drops the mangohud connection and every page that uses it, by action or by text', () => {
	const { config, report } = mediaOnly(fixture())
	assert.deepEqual(Object.keys(config.instances).sort(), ['D', 'M'])
	assert.deepEqual(report.keptPages, ['MUSIC', 'MUSIC+CALL'])
	assert.equal(report.removedPages.length, 2)
	assert.doesNotMatch(JSON.stringify(config), /mangohud|set_preset/)
})

test('renumbers the remaining pages without gaps', () => {
	const input = fixture()
	delete input.pages[1]
	const { config } = mediaOnly(input)
	assert.deepEqual(Object.keys(config.pages), ['1'])
	assert.equal(config.pages[1].name, 'MUSIC+CALL')
})

test('removes the hardware surface bindings', () => {
	const { config, report } = mediaOnly(fixture())
	assert.deepEqual(config.surfaces, {})
	assert.deepEqual(config.surfaceGroups, {})
	assert.deepEqual(report.removedSurfaces, ['streamdeck:ABC'])
})

test('keeps the media connection enabled and gives it the backend field', () => {
	const { config } = mediaOnly(fixture())
	assert.equal(config.instances.M.enabled, true)
	assert.equal(config.instances.M.config.backend, 'auto')
})

test('does not modify its input and refuses a config without a media connection', () => {
	const input = fixture()
	const copy = structuredClone(input)
	mediaOnly(input)
	assert.deepEqual(input, copy)
	delete input.instances.M
	assert.throws(() => mediaOnly(input), /no media connection/)
})

test('prunes library images that no remaining page uses', () => {
	const { config, report } = mediaOnly(fixture())
	assert.deepEqual(config.imageLibrary.map((i) => i.info.name), ['play'])
	assert.equal(report.removedImages, 1)
})

test('points the media connection at an installed module version when asked, and at the dev folder otherwise', () => {
	const input = fixture()
	input.instances.M.moduleVersionId = 'dev'
	assert.equal(mediaOnly(input).config.instances.M.moduleVersionId, 'dev')
	assert.equal(mediaOnly(input, { moduleVersion: '0.2.0' }).config.instances.M.moduleVersionId, '0.2.0')
})
