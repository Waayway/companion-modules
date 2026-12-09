import dbus from '@particle/dbus-next'
import type { LogLevel } from '@companion-module/base'
import type { MediaCommand } from '../../backend/types.js'
import { errorMessage } from '../../errorMessage.js'
import { nextLoopStatus } from './loop.js'
import { MPRIS_PLAYER_INTERFACE, type PlayerConnection } from './player.js'
import { resolveShuffleValue } from './shuffle.js'
import { secondsToMicroseconds } from './seek.js'
import type { MprisTracker } from './tracker.js'
import { unwrapVariant } from './variant.js'
import { percentToVolume, stepVolumePercent, volumeToPercent } from './volume.js'

type Log = (level: LogLevel, message: string) => void

function describeCommand(command: MediaCommand): string {
	switch (command.type) {
		case 'playpause':
			return 'play/pause'
		case 'volume':
			return command.op === 'up' ? 'volume up' : command.op === 'down' ? 'volume down' : 'volume set'
		default:
			return command.type
	}
}

async function currentVolumePercent(connection: PlayerConnection): Promise<number> {
	const current = unwrapVariant(await connection.properties.Get(MPRIS_PLAYER_INTERFACE, 'Volume'))
	return typeof current === 'number' ? volumeToPercent(current) : 0
}

async function dispatch(connection: PlayerConnection, command: MediaCommand): Promise<void> {
	switch (command.type) {
		case 'play':
			return connection.player.Play()
		case 'pause':
			return connection.player.Pause()
		case 'playpause':
			return connection.player.PlayPause()
		case 'stop':
			return connection.player.Stop()
		case 'next':
			return connection.player.Next()
		case 'previous':
			return connection.player.Previous()
		case 'shuffle': {
			const current = unwrapVariant(await connection.properties.Get(MPRIS_PLAYER_INTERFACE, 'Shuffle'))
			const next = resolveShuffleValue(typeof current === 'boolean' ? current : null, command.mode)
			await connection.properties.Set(MPRIS_PLAYER_INTERFACE, 'Shuffle', new dbus.Variant('b', next))
			return
		}
		case 'loop': {
			let next: string
			if (command.mode === 'cycle') {
				const current = unwrapVariant(await connection.properties.Get(MPRIS_PLAYER_INTERFACE, 'LoopStatus'))
				next = nextLoopStatus(typeof current === 'string' ? current : null)
			} else {
				next = command.mode
			}
			await connection.properties.Set(MPRIS_PLAYER_INTERFACE, 'LoopStatus', new dbus.Variant('s', next))
			return
		}
		case 'volume': {
			const nextPercent =
				command.op === 'set'
					? command.value
					: stepVolumePercent(await currentVolumePercent(connection), command.value, command.op === 'up' ? 1 : -1)
			await connection.properties.Set(
				MPRIS_PLAYER_INTERFACE,
				'Volume',
				new dbus.Variant('d', percentToVolume(nextPercent)),
			)
			return
		}
		case 'seek':
			await connection.player.Seek(secondsToMicroseconds(command.seconds))
			return
	}
}

/**
 * Runs `command` against the tracker's currently selected player. No player selected: debug log, no
 * throw. A player that rejects the call (e.g. one without volume control) cannot crash the module: the
 * error is caught and logged at warn level, same as every other D-Bus failure here.
 */
export async function runMprisCommand(tracker: MprisTracker | null, command: MediaCommand, log: Log): Promise<void> {
	const connection = tracker?.getSelectedConnection() ?? null
	if (!connection) {
		log('debug', `${describeCommand(command)}: no player selected, ignoring`)
		return
	}
	try {
		await dispatch(connection, command)
	} catch (err) {
		log('warn', `${describeCommand(command)} failed: ${errorMessage(err)}`)
	}
}
