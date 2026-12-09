import type { MessageBus } from '@particle/dbus-next'
import type { BackendHost, MediaBackend, MediaCommand, MediaSnapshot } from '../../backend/types.js'
import { errorMessage } from '../../errorMessage.js'
import { connectWithRetry, resolveBusAddress, type BusConnection } from './bus.js'
import { runMprisCommand } from './commands.js'
import { toMediaSnapshot } from './snapshot.js'
import { MprisTracker, type TrackerSnapshot } from './tracker.js'

const EMPTY_TRACKER_SNAPSHOT: TrackerSnapshot = { players: [], selected: null }

export type MprisBackendOptions = {
	/** Empty = `unix:path=$XDG_RUNTIME_DIR/bus`. */
	busAddress: string
	host: BackendHost
}

/** The MPRIS backend: any D-Bus session-bus media player. Linux only. */
export class MprisBackend implements MediaBackend {
	readonly kind = 'mpris'

	private readonly busAddress: string
	private readonly host: BackendHost
	private connection: BusConnection | null = null
	private tracker: MprisTracker | null = null
	private snapshot: TrackerSnapshot = EMPTY_TRACKER_SNAPSHOT

	constructor(options: MprisBackendOptions) {
		this.busAddress = options.busAddress
		this.host = options.host
	}

	start(): void {
		let address: string
		try {
			address = resolveBusAddress(this.busAddress, process.env.XDG_RUNTIME_DIR)
		} catch (err) {
			this.host.onStatus({ error: errorMessage(err) })
			return
		}

		this.host.onStatus('connecting')
		this.connection = connectWithRetry({
			address,
			onConnected: (bus) => this.handleConnected(bus),
			onFailure: (err) => this.handleConnectionFailure(err),
		})
	}

	stop(): void {
		this.connection?.destroy()
		this.connection = null
		this.tracker?.destroy()
		this.tracker = null
	}

	refresh(): void {
		this.tracker?.refresh()
	}

	getSnapshot(): MediaSnapshot {
		return toMediaSnapshot(this.snapshot)
	}

	async run(command: MediaCommand): Promise<void> {
		await runMprisCommand(this.tracker, command, (level, message) => this.host.log(level, message))
	}

	private handleConnected(bus: MessageBus): void {
		this.host.onStatus('ok')

		const tracker = new MprisTracker(bus, {
			getConfiguredPlayer: () => this.host.getConfiguredPlayer(),
			onUpdate: (snapshot) => this.handleSnapshot(snapshot),
			log: (message) => this.host.log('debug', message),
		})
		this.tracker = tracker
		tracker.start().catch((err: unknown) => {
			this.host.log('error', `Failed to start MPRIS tracking: ${errorMessage(err)}`)
		})
	}

	private handleConnectionFailure(err: unknown): void {
		this.tracker?.destroy()
		this.tracker = null
		this.handleSnapshot(EMPTY_TRACKER_SNAPSHOT)
		this.host.onStatus({ error: errorMessage(err) })
	}

	private handleSnapshot(snapshot: TrackerSnapshot): void {
		this.snapshot = snapshot
		this.host.onSnapshot(toMediaSnapshot(snapshot))
	}
}
