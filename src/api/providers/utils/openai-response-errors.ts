/**
 * Preserve useful provider metadata across the SDK and manual Responses SSE paths.
 * A Responses event's status ("failed", etc.) is not an HTTP status code.
 */
function asRecord(value: unknown): Record<string, unknown> | undefined {
	return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined
}

function errorRecords(error: unknown): Record<string, unknown>[] {
	const records: Record<string, unknown>[] = []
	const visited = new Set<object>()
	let value = asRecord(error)
	while (value && !visited.has(value) && visited.size < 8) {
		visited.add(value)
		records.push(value)
		const details = asRecord(value.error)
		const response = asRecord(value.response)
		if (details) records.push(details)
		const responseError = asRecord(response?.error)
		if (responseError) records.push(responseError)
		if (response) records.push(response)
		value = asRecord(value.cause)
	}
	return records
}

export function getOpenAiErrorStatus(error: unknown): number | undefined {
	for (const record of errorRecords(error)) {
		for (const value of [record.status, record.statusCode, record.code]) {
			const status = typeof value === "string" && /^\d{3}$/.test(value) ? Number(value) : value
			if (typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599) {
				return status
			}
		}
	}
	return undefined
}

export function getOpenAiErrorCode(error: unknown): string | number | undefined {
	for (const record of errorRecords(error)) {
		if (typeof record.code === "string" || typeof record.code === "number") return record.code
	}
	return undefined
}

export function wrapOpenAiError(message: string, cause: unknown, status?: number): Error {
	const error = new Error(message, { cause })
	const httpStatus = status ?? getOpenAiErrorStatus(cause)
	const code = getOpenAiErrorCode(cause)
	if (httpStatus !== undefined) Object.assign(error, { status: httpStatus })
	if (code !== undefined) Object.assign(error, { code })
	const errorDetails = asRecord(cause)?.errorDetails
	if (errorDetails !== undefined) Object.assign(error, { errorDetails })
	return error
}

export function createOpenAiHttpError(message: string, status: number, body: string): Error {
	let cause: unknown = body
	try {
		cause = JSON.parse(body)
	} catch {
		// Some proxies return a plain-text error body.
	}
	return wrapOpenAiError(message, cause, status)
}

/** Called for both SDK events and manually decoded SSE events. */
export function throwIfOpenAiResponseError(event: unknown): void {
	const record = asRecord(event)
	if (!record || !["error", "response.error", "response.failed"].includes(String(record.type))) return

	const details = asRecord(record.error) ?? asRecord(asRecord(record.response)?.error)
	const message = details?.message ?? record.message ?? details?.code ?? record.code ?? "Unknown failure"
	throw wrapOpenAiError(`Responses API error: ${String(message)}`, event)
}

/**
 * Do not replay an established response stream, a cancelled request, or a known
 * HTTP/provider rejection using another transport. Keep the compatibility
 * fallback when the SDK fails before opening a stream without such metadata.
 */
export function canFallbackToResponsesSse(error: unknown, streamOpened: boolean, aborted: boolean): boolean {
	return !streamOpened && !aborted && getOpenAiErrorStatus(error) === undefined && getOpenAiErrorCode(error) === undefined
}
