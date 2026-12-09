import type { LoopMode, MediaSnapshot, PlaybackStatus, PlayerState } from '../../backend/types.js'
import { getMprisNameSuffix } from './selector.js'
import type { TrackerSnapshot } from './tracker.js'
import type { PlayerState as MprisPlayerState } from './player.js'
import { volumeToPercent } from './volume.js'

const MICROSECONDS_PER_SECOND = 1_000_000

function toSeconds(microseconds: number | null): number | null {
	return microseconds === null ? null : Math.max(0, Math.floor(microseconds / MICROSECONDS_PER_SECOND))
}

function toPlaybackStatus(raw: string): PlaybackStatus {
	return raw === 'Playing' || raw === 'Paused' ? raw : 'Stopped'
}

function toLoopMode(raw: string | null): LoopMode | null {
	return raw === 'None' || raw === 'Playlist' || raw === 'Track' ? raw : null
}

function toPlayerState(state: MprisPlayerState): PlayerState {
	return {
		id: state.busName,
		name: getMprisNameSuffix(state.busName),
		playbackStatus: toPlaybackStatus(state.playbackStatus),
		title: state.metadata.title,
		artist: state.metadata.artist,
		album: state.metadata.album,
		volumePercent: state.volume === null ? null : volumeToPercent(state.volume),
		shuffle: state.shuffle,
		loop: toLoopMode(state.loopStatus),
		positionSeconds: toSeconds(state.positionMicroseconds),
		lengthSeconds: toSeconds(state.metadata.lengthMicroseconds),
		lastActiveAt: state.lastActiveAt,
	}
}

/** Maps the MPRIS-internal tracker snapshot onto the generic, platform-neutral `MediaSnapshot`. */
export function toMediaSnapshot(snapshot: TrackerSnapshot): MediaSnapshot {
	return {
		players: snapshot.players.map(toPlayerState),
		selected: snapshot.selected ? toPlayerState(snapshot.selected) : null,
	}
}
