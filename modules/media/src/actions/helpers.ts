import type { LogLevel } from '@companion-module/base'
import type { MediaCommand } from '../backend/types.js'

/**
 * The surface of `ModuleInstance` the action definitions depend on. Kept as a narrow interface (rather
 * than importing the concrete class) so tests can exercise actions against a lightweight fake module.
 */
export interface ActionModuleContext {
	log(level: LogLevel, message: string): void
	runCommand(command: MediaCommand): Promise<void>
	setPlayerOverride(player: string | null): void
}
