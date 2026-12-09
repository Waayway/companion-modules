import { execFile } from 'node:child_process'

export const DEFAULT_OSASCRIPT_PATH = '/usr/bin/osascript'

/** A runner failure: never thrown further than the backend, always classified (see `parse.ts`). */
export type RunError = Error & {
	code?: string | number | null
	killed?: boolean
	stderr?: string
	aborted?: boolean
}

export type OsascriptRunner = {
	run(args: string[], signal: AbortSignal): Promise<string>
}

const TIMEOUT_MS = 5000
const MAX_BUFFER = 1_000_000

/**
 * Spawns the configured `osascript` with `execFile`: never a shell, args are passed as an array so
 * nothing is ever string-concatenated into a command line. Rejects with a `RunError`, never throws
 * synchronously.
 */
export class ExecFileOsascriptRunner implements OsascriptRunner {
	private readonly osascriptPath: string

	constructor(osascriptPath: string) {
		this.osascriptPath = osascriptPath
	}

	async run(args: string[], signal: AbortSignal): Promise<string> {
		return new Promise((resolve, reject) => {
			execFile(
				this.osascriptPath,
				args,
				{ timeout: TIMEOUT_MS, maxBuffer: MAX_BUFFER, signal },
				(err, stdout, stderr) => {
					if (err) {
						reject(toRunError(err, stderr))
						return
					}
					resolve(stdout)
				},
			)
		})
	}
}

type ExecFileError = Error & { code?: string | number | null; killed?: boolean }

function toRunError(err: ExecFileError, stderr: string): RunError {
	const aborted = err.name === 'AbortError'
	return Object.assign(new Error(err.message), { code: err.code ?? null, killed: err.killed, stderr, aborted })
}
