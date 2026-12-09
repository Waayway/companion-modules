import { InstanceBase, InstanceStatus, type LogLevel, type SomeCompanionConfigField } from '@companion-module/base'
import type { BackendHost, BackendStatus, MediaBackend, MediaCommand, MediaSnapshot } from './backend/types.js'
import { DEFAULT_POLL_MS, MacOsBackend } from './backends/macos/index.js'
import { MprisBackend } from './backends/mpris/index.js'
import { selectBackendKind } from './backends/select.js'
import { GetConfigFields, type ModuleConfig } from './config.js'
import { UpdateActions, type ActionsSchema } from './actions/index.js'
import { UpdateFeedbacks, type FeedbacksSchema } from './feedbacks/index.js'
import { UpdatePresets } from './presets/index.js'
import { UpdateVariableDefinitions, UpdateVariableValues, type VariablesSchema } from './variables.js'
import { UpgradeScripts } from './upgrades.js'

export type ModuleSchema = {
	config: ModuleConfig
	secrets: undefined
	actions: ActionsSchema
	feedbacks: FeedbacksSchema
	variables: VariablesSchema
}

export { UpgradeScripts }

const EMPTY_SNAPSHOT: MediaSnapshot = { players: [], selected: null }

export default class ModuleInstance extends InstanceBase<ModuleSchema> {
	config!: ModuleConfig // Setup in init()

	private backend: MediaBackend | null = null
	private snapshot: MediaSnapshot = EMPTY_SNAPSHOT
	/** Set by the "select player" action; takes priority over the `player` config field until cleared. */
	private playerOverride: string | null = null

	constructor(internal: unknown) {
		super(internal)
	}

	async init(config: ModuleConfig): Promise<void> {
		this.config = config

		this.updateActions() // export actions
		this.updateFeedbacks() // export feedbacks
		this.updatePresets() // export Presets
		this.updateVariableDefinitions() // export variable definitions
		this.updateVariableValues(EMPTY_SNAPSHOT)

		this.connect()
	}

	// When module gets deleted
	async destroy(): Promise<void> {
		this.disconnect()
		this.log('debug', 'destroy')
	}

	async configUpdated(config: ModuleConfig): Promise<void> {
		this.config = config
		this.disconnect()
		this.connect()
	}

	// Return config fields for web config
	getConfigFields(): SomeCompanionConfigField[] {
		return GetConfigFields()
	}

	updateActions(): void {
		UpdateActions(this)
	}

	updateFeedbacks(): void {
		UpdateFeedbacks(this)
	}

	updatePresets(): void {
		UpdatePresets(this)
	}

	updateVariableDefinitions(): void {
		UpdateVariableDefinitions(this)
	}

	updateVariableValues(snapshot: MediaSnapshot): void {
		UpdateVariableValues(this, snapshot)
	}

	/** The latest backend snapshot, for feedbacks to read. */
	getSnapshot(): MediaSnapshot {
		return this.snapshot
	}

	/** Runs `command` on the active backend. No backend available: debug log, never throws. */
	async runCommand(command: MediaCommand): Promise<void> {
		if (!this.backend) {
			this.log('debug', `${command.type}: no media backend available, ignoring`)
			return
		}
		await this.backend.run(command)
	}

	/** Sets or clears (`null`) the runtime player override set by the "select player" action. */
	setPlayerOverride(player: string | null): void {
		this.playerOverride = player
		this.backend?.refresh()
	}

	private connect(): void {
		const selection = selectBackendKind(this.config.backend ?? 'auto', process.platform)
		if (selection.kind === 'error') {
			this.updateStatus(InstanceStatus.ConnectionFailure, selection.message)
			return
		}

		const host: BackendHost = {
			getConfiguredPlayer: () => this.playerOverride ?? this.config.player ?? 'auto',
			onSnapshot: (snapshot) => this.handleSnapshot(snapshot),
			onStatus: (status) => this.handleBackendStatus(status),
			log: (level: LogLevel, message: string) => this.log(level, message),
		}

		this.backend =
			selection.kind === 'mpris'
				? new MprisBackend({ busAddress: this.config.busAddress, host })
				: new MacOsBackend({
						host,
						osascriptPath: this.config.osascriptPath ?? '',
						pollMs: this.config.pollMs ?? DEFAULT_POLL_MS,
					})
		this.backend.start()
	}

	private disconnect(): void {
		this.backend?.stop()
		this.backend = null
	}

	private handleBackendStatus(status: BackendStatus): void {
		if (status === 'connecting') this.updateStatus(InstanceStatus.Connecting)
		else if (status === 'ok') this.updateStatus(InstanceStatus.Ok)
		else this.updateStatus(InstanceStatus.ConnectionFailure, status.error)
	}

	private handleSnapshot(snapshot: MediaSnapshot): void {
		this.snapshot = snapshot
		this.updateVariableValues(snapshot)
		this.checkAllFeedbacks()
	}
}
