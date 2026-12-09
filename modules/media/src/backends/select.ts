export type BackendSelection = { kind: 'mpris' } | { kind: 'macos' } | { kind: 'error'; message: string }

/**
 * `mpris` and `macos` are always honoured as an explicit override; `auto` (or anything else) picks by
 * platform, with a clear error for a platform neither backend supports.
 */
export function selectBackendKind(configuredBackend: string, platform: string): BackendSelection {
	if (configuredBackend === 'mpris') return { kind: 'mpris' }
	if (configuredBackend === 'macos') return { kind: 'macos' }
	if (platform === 'linux') return { kind: 'mpris' }
	if (platform === 'darwin') return { kind: 'macos' }
	return { kind: 'error', message: 'No media backend for this platform' }
}
