import type { CompanionActionDefinitions } from '@companion-module/base'
import type { ActionModuleContext } from './helpers.js'

export type ShuffleActionsSchema = {
	shuffle: { options: { mode: 'toggle' | 'on' | 'off' } }
}

export function ShuffleActions(self: ActionModuleContext): CompanionActionDefinitions<ShuffleActionsSchema> {
	return {
		shuffle: {
			name: 'Shuffle',
			options: [
				{
					id: 'mode',
					type: 'dropdown',
					label: 'Mode',
					default: 'toggle',
					choices: [
						{ id: 'toggle', label: 'Toggle' },
						{ id: 'on', label: 'On' },
						{ id: 'off', label: 'Off' },
					],
				},
			],
			callback: async (event) => {
				await self.runCommand({ type: 'shuffle', mode: event.options.mode })
			},
		},
	}
}
