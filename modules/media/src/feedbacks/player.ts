import type { CompanionFeedbackDefinitions } from '@companion-module/base'
import type { FeedbackModuleContext } from './helpers.js'

export type PlayerFeedbacksSchema = {
	player_available: { type: 'boolean'; options: Record<string, never> }
	player_is: { type: 'boolean'; options: { player: string } }
}

/** True when `name` matches `query` exactly, or as an instance of it (e.g. `mpv` matches `mpv.instance123`). */
function matchesPlayerName(name: string, query: string): boolean {
	const wanted = query.trim().toLowerCase()
	if (wanted === '') return false
	const lower = name.toLowerCase()
	return lower === wanted || lower.startsWith(`${wanted}.`)
}

export function PlayerFeedbacks(self: FeedbackModuleContext): CompanionFeedbackDefinitions<PlayerFeedbacksSchema> {
	return {
		player_available: {
			type: 'boolean',
			name: 'Player available',
			defaultStyle: { bgcolor: 0x00cc00, color: 0xffffff },
			options: [],
			callback: () => self.getSnapshot().selected !== null,
		},
		player_is: {
			type: 'boolean',
			name: 'Player is',
			defaultStyle: { bgcolor: 0xff00ff, color: 0xffffff },
			options: [
				{
					id: 'player',
					type: 'textinput',
					label: 'Player (name, e.g. spotify or Music)',
					default: '',
				},
			],
			callback: (feedback) => {
				const selected = self.getSnapshot().selected
				return selected !== null && matchesPlayerName(selected.name, feedback.options.player)
			},
		},
	}
}
