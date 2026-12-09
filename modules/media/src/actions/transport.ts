import type { CompanionActionDefinitions } from '@companion-module/base'
import type { ActionModuleContext } from './helpers.js'

export type TransportActionsSchema = {
	play: { options: Record<string, never> }
	pause: { options: Record<string, never> }
	playpause: { options: Record<string, never> }
	stop: { options: Record<string, never> }
	next: { options: Record<string, never> }
	previous: { options: Record<string, never> }
}

type TransportCommand = 'play' | 'pause' | 'playpause' | 'stop' | 'next' | 'previous'

export function TransportActions(self: ActionModuleContext): CompanionActionDefinitions<TransportActionsSchema> {
	const transport = (type: TransportCommand, name: string) => ({
		name,
		options: [],
		callback: async () => {
			await self.runCommand({ type })
		},
	})

	return {
		play: transport('play', 'Play'),
		pause: transport('pause', 'Pause'),
		playpause: transport('playpause', 'Play/Pause'),
		stop: transport('stop', 'Stop'),
		next: transport('next', 'Next'),
		previous: transport('previous', 'Previous'),
	}
}
