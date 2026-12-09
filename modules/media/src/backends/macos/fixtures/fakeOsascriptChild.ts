/**
 * Run by runner.test.ts in place of a real `osascript`, to exercise `ExecFileOsascriptRunner`'s
 * `execFile` wiring (args, timeout, AbortSignal, stderr capture) without a macOS host.
 */
async function main(): Promise<void> {
	const [mode, ...rest] = process.argv.slice(2)

	if (mode === 'echo') {
		process.stdout.write(rest.join('|'))
		return
	}
	if (mode === 'fail') {
		process.stderr.write(rest[0] ?? 'execution error')
		process.exitCode = 1
		return
	}
	if (mode === 'sleep') {
		const ms = Number(rest[0] ?? '1000')
		await new Promise((resolve) => setTimeout(resolve, ms))
		process.stdout.write('done')
		return
	}

	process.stderr.write(`unknown mode: ${mode}`)
	process.exitCode = 1
}

main().catch((err: unknown) => {
	process.stderr.write(`${err instanceof Error ? err.stack : String(err)}\n`)
	process.exitCode = 1
})
