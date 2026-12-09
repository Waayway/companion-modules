// Makes a portable, media-only Companion config out of the converted one: no MangoHud, no gamescope, no
// Linux-only pages, no hardware binding, so it imports on any machine (Linux, macOS) that has the `media` module.
//
//   node tools/companion-config/media-only.mjs <in.companionconfig> <out.companionconfig> [--module-version 0.2.0]
//
// With --module-version the media connection points at that INSTALLED module version (a module package imported in
// Companion, Modules > Import module package). Without it the connection points at the developer modules folder.
//
// What goes: the `mangohud` connection (and any `buttonbox` connection), every page that uses one of the dropped
// connections (actions, feedbacks, or `$(<label>:...)` text), and the surface bindings (a Stream Deck serial
// number is specific to one device). What stays: the remaining pages, the `media` connection, other connections
// without credentials (Discord), the image library minus unused icons. Pure data transform, no dependencies.
import fs from 'node:fs'
import zlib from 'node:zlib'
import { pathToFileURL } from 'node:url'

/** Module ids that only make sense on one platform; their connections and every page using them are dropped. */
export const PLATFORM_ONLY_MODULES = ['mangohud', 'buttonbox']

const gunzipIfNeeded = (buf) => (buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : buf)

/** True when the JSON of `value` refers to the connection by id or by `$(label:` in text. */
function mentions(value, ids, labels) {
	const json = JSON.stringify(value)
	return ids.some((id) => json.includes(id)) || labels.some((label) => json.includes(`$(${label}:`))
}

export function mediaOnly(old, { moduleVersion } = {}) {
	const config = structuredClone(old)
	const report = { removedConnections: [], removedPages: [], keptPages: [], removedSurfaces: [], removedImages: 0 }

	const dropped = Object.entries(config.instances).filter(([, inst]) => PLATFORM_ONLY_MODULES.includes(inst.moduleId))
	const ids = dropped.map(([id]) => id)
	const labels = dropped.map(([, inst]) => inst.label)
	for (const [id, inst] of dropped) {
		delete config.instances[id]
		report.removedConnections.push(`${inst.label} (${inst.moduleId})`)
	}

	const media = Object.values(config.instances).find((inst) => inst.moduleId === 'media')
	if (!media) throw new Error('no media connection found: run convert.mjs first')
	media.config = { backend: 'auto', player: 'auto', busAddress: '', ...media.config }
	media.enabled = true
	if (moduleVersion) media.moduleVersionId = moduleVersion

	for (const [no, page] of Object.entries(config.pages)) {
		if (mentions(page, ids, labels)) {
			delete config.pages[no]
			report.removedPages.push(`${no} "${page.name}"`)
		}
	}
	// Close the gap so the remaining pages are 1..n in order.
	const remaining = Object.entries(config.pages).sort(([a], [b]) => Number(a) - Number(b))
	config.pages = Object.fromEntries(remaining.map(([, page], i) => [String(i + 1), page]))
	report.keptPages = remaining.map(([, page]) => page.name)

	// Image library: keep only the images the remaining pages use ($(image:<name>)), so no hud/gamescope icons ship.
	const pagesJson = JSON.stringify(config.pages)
	const library = config.imageLibrary ?? []
	config.imageLibrary = library.filter((image) => pagesJson.includes(`$(image:${image.info.name})`))
	report.removedImages = library.length - config.imageLibrary.length

	report.removedSurfaces = Object.keys(config.surfaces ?? {})
	config.surfaces = {}
	config.surfaceGroups = {}
	return { config, report }
}

function main() {
	const args = process.argv.slice(2)
	const flag = args.indexOf('--module-version')
	const moduleVersion = flag >= 0 ? args.splice(flag, 2)[1] : undefined
	const [input, output] = args
	if (!input || !output) {
		console.error('usage: media-only.mjs <in.companionconfig> <out.companionconfig> [--module-version X.Y.Z]')
		process.exit(2)
	}
	const old = JSON.parse(gunzipIfNeeded(fs.readFileSync(input)).toString('utf8'))
	const { config, report } = mediaOnly(old, { moduleVersion })
	fs.writeFileSync(output, zlib.gzipSync(JSON.stringify(config)))
	console.log(`removed connections: ${report.removedConnections.join(', ') || 'none'}`)
	console.log(`removed pages:       ${report.removedPages.join(', ') || 'none'}`)
	console.log(`media connection:   ${moduleVersion ? `installed module version ${moduleVersion}` : 'developer modules folder'}`)
	console.log(`kept pages:          ${report.keptPages.join(', ')}`)
	console.log(`removed images:     ${report.removedImages}`)
	console.log(`removed surfaces:    ${report.removedSurfaces.join(', ') || 'none'}`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main()
