import type { MediaSnapshot } from './backend/types.js'
import type ModuleInstance from './main.js'

export type VariablesSchema = {
	status: string
	player: string
	artist: string
	title: string
	album: string
	volume: number | string
	shuffle: string
	loop: string
	position: number
	length: number
	players: number
}

function toVolumeDisplay(volumePercent: number | null): number | string {
	return volumePercent === null ? '-' : volumePercent
}

function toSecondsDisplay(seconds: number | null): number {
	return seconds === null ? 0 : seconds
}

/** Pure mapping from a backend snapshot to variable values, so the "nothing playing" defaults can be unit tested. */
export function buildVariableValues(snapshot: MediaSnapshot): VariablesSchema {
	const selected = snapshot.selected
	if (!selected) {
		return {
			status: 'Stopped',
			player: '-',
			artist: '-',
			title: 'Nothing playing',
			album: '-',
			volume: '-',
			shuffle: 'off',
			loop: 'None',
			position: 0,
			length: 0,
			players: snapshot.players.length,
		}
	}

	return {
		status: selected.playbackStatus,
		player: selected.name,
		artist: selected.artist ?? '-',
		title: selected.title ?? 'Nothing playing',
		album: selected.album ?? '-',
		volume: toVolumeDisplay(selected.volumePercent),
		shuffle: selected.shuffle ? 'on' : 'off',
		loop: selected.loop ?? 'None',
		position: toSecondsDisplay(selected.positionSeconds),
		length: toSecondsDisplay(selected.lengthSeconds),
		players: snapshot.players.length,
	}
}

export function UpdateVariableDefinitions(self: ModuleInstance): void {
	self.setVariableDefinitions({
		status: { name: 'Playback status' },
		player: { name: 'Selected player' },
		artist: { name: 'Artist' },
		title: { name: 'Title' },
		album: { name: 'Album' },
		volume: { name: 'Volume (%)' },
		shuffle: { name: 'Shuffle' },
		loop: { name: 'Loop mode' },
		position: { name: 'Position (s)' },
		length: { name: 'Length (s)' },
		players: { name: 'Players detected' },
	})
}

export function UpdateVariableValues(self: ModuleInstance, snapshot: MediaSnapshot): void {
	self.setVariableValues(buildVariableValues(snapshot))
}
