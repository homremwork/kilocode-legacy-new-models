import { OPENAI_RESERVED_REQUEST_PARAMS } from "@roo-code/types"

const reserved = new Set<string>(OPENAI_RESERVED_REQUEST_PARAMS)

/** Apply provider-specific top-level fields after ordinary request defaults. */
export function applyOpenAiCustomParams<T extends object>(
	request: T,
	params: Record<string, unknown> | undefined,
): T {
	if (!params || typeof params !== "object" || Array.isArray(params)) return request

	// Do not mutate profiles or let additional fields replace the request
	// envelope, conversation, tool permissions, or streaming mode.
	return {
		...request,
		...Object.fromEntries(Object.entries(params).filter(([key]) => !reserved.has(key))),
	}
}
