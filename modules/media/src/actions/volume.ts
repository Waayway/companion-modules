import type { CompanionActionDefinitions } from '@companion-module/base'
import type { ActionModuleContext } from './helpers.js'

export type VolumeActionsSchema = {
	volume_up: { options: { step: number } }
	volume_down: { options: { step: number } }
	volume_set: { options: { value: number } }
}

export function VolumeActions(self: ActionModuleContext): CompanionActionDefinitions<VolumeActionsSchema> {
	const stepOption = {
		id: 'step' as const,
		type: 'number' as const,
		label: 'Step (%)',
		default: 5,
		min: 1,
		max: 100,
	}

	return {
		volume_up: {
			name: 'Volume up',
			options: [stepOption],
			callback: async (event) => {
				await self.runCommand({ type: 'volume', op: 'up', value: event.options.step })
			},
		},
		volume_down: {
			name: 'Volume down',
			options: [stepOption],
			callback: async (event) => {
				await self.runCommand({ type: 'volume', op: 'down', value: event.options.step })
			},
		},
		volume_set: {
			name: 'Volume set',
			options: [
				{
					id: 'value',
					type: 'number',
					label: 'Volume (%)',
					default: 100,
					min: 0,
					max: 100,
				},
			],
			callback: async (event) => {
				await self.runCommand({ type: 'volume', op: 'set', value: event.options.value })
			},
		},
	}
}
