import type { BackendHost, MediaBackend, MediaCommand, MediaSnapshot } from '../../backend/types.js'

const EMPTY_SNAPSHOT: MediaSnapshot = { players: [], selected: null }

/** Stub for the macOS backend (Music, Spotify): filled in by a later slice. */
export class MacOsBackend implements MediaBackend {
	readonly kind = 'macos'
	private readonly host: BackendHost

	constructor(options: { host: BackendHost }) {
		this.host = options.host
	}

	start(): void {
		this.host.onStatus({ error: 'The macOS backend is not implemented yet' })
	}

	stop(): void {}

	refresh(): void {}

	getSnapshot(): MediaSnapshot {
		return EMPTY_SNAPSHOT
	}

	async run(command: MediaCommand): Promise<void> {
		this.host.log('debug', `${command.type}: the macOS backend is not implemented yet, ignoring`)
	}
}
