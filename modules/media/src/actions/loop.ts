import type { CompanionActionDefinitions } from '@companion-module/base'
import type { ActionModuleContext } from './helpers.js'

export type LoopActionsSchema = {
	loop: { options: { mode: 'cycle' | 'None' | 'Playlist' | 'Track' } }
}

export function LoopActions(self: ActionModuleContext): CompanionActionDefinitions<LoopActionsSchema> {
	return {
		loop: {
			name: 'Loop',
			options: [
				{
					id: 'mode',
					type: 'dropdown',
					label: 'Mode',
					default: 'cycle',
					choices: [
						{ id: 'cycle', label: 'Cycle (None -> Playlist -> Track)' },
						{ id: 'None', label: 'None' },
						{ id: 'Playlist', label: 'Playlist' },
						{ id: 'Track', label: 'Track' },
					],
				},
			],
			callback: async (event) => {
				await self.runCommand({ type: 'loop', mode: event.options.mode })
			},
		},
	}
}
