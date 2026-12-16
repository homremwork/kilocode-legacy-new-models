import { APIError } from "openai"
import { getOpenAiErrorStatus } from "../../../api/providers/utils/openai-response-errors"

export function checkContextWindowExceededError(error: unknown): boolean {
	return (
		checkIsOpenAIContextWindowError(error) ||
		checkIsOpenRouterContextWindowError(error) ||
		checkIsAnthropicContextWindowError(error) ||
		checkIsCerebrasContextWindowError(error) ||
		checkIsStreamWrappedContextWindowError(error)
	)
}

function checkIsOpenRouterContextWindowError(error: unknown): boolean {
	try {
		if (!error || typeof error !== "object") {
			return false
		}

		// Use Record<string, any> for proper type narrowing
		const err = error as Record<string, any>
		const status = err.status ?? err.code ?? err.error?.status ?? err.response?.status
		const message: string = String(err.message || err.error?.message || "")

		// Known OpenAI/OpenRouter-style signal (code 400 and message includes "context length")
		const CONTEXT_ERROR_PATTERNS = [
			/\bcontext\s*(?:length|window)\b/i,
			/\bmaximum\s*context\b/i,
			/\b(?:input\s*)?tokens?\s*exceed/i,
			/\btoo\s*many\s*tokens?\b/i,
		] as const

		return String(status) === "400" && CONTEXT_ERROR_PATTERNS.some((pattern) => pattern.test(message))
	} catch {
		return false
	}
}

// Docs: https://platform.openai.com/docs/guides/error-codes/api-errors
function checkIsOpenAIContextWindowError(error: unknown): boolean {
	try {
		// Check for LengthFinishReasonError
		if (error && typeof error === "object" && "name" in error && error.name === "LengthFinishReasonError") {
			return true
		}

		const KNOWN_CONTEXT_ERROR_SUBSTRINGS = ["token", "context length"] as const

		return (
			Boolean(error) &&
			error instanceof APIError &&
			error.code?.toString() === "400" &&
			KNOWN_CONTEXT_ERROR_SUBSTRINGS.some((substring) => error.message.includes(substring))
		)
	} catch {
		return false
	}
}

function checkIsAnthropicContextWindowError(response: unknown): boolean {
	try {
		// Type guard to safely access properties
		if (!response || typeof response !== "object") {
			return false
		}

		// Use type assertions with proper checks
		const res = response as Record<string, any>

		// Check for Anthropic-specific error structure with more specific validation
		if (res.error?.error?.type === "invalid_request_error") {
			const message: string = String(res.error?.error?.message || "")

			// More specific patterns for context window errors
			const contextWindowPatterns = [
				/prompt is too long/i,
				/maximum.*tokens/i,
				/context.*too.*long/i,
				/exceeds.*context/i,
				/token.*limit/i,
				/context_length_exceeded/i,
				/max_tokens_to_sample/i,
			]

			// Additional check for Anthropic-specific error codes
			const errorCode = res.error?.error?.code
			if (errorCode === "context_length_exceeded" || errorCode === "invalid_request_error") {
				return contextWindowPatterns.some((pattern) => pattern.test(message))
			}

			return contextWindowPatterns.some((pattern) => pattern.test(message))
		}

		return false
	} catch {
		return false
	}
}

function checkIsCerebrasContextWindowError(response: unknown): boolean {
	try {
		// Type guard to safely access properties
		if (!response || typeof response !== "object") {
			return false
		}

		// Use type assertions with proper checks
		const res = response as Record<string, any>
		const status = res.status ?? res.code ?? res.error?.status ?? res.response?.status
		const message: string = String(res.message || res.error?.message || "")

		return String(status) === "400" && message.includes("Please reduce the length of the messages or completion")
	} catch {
		return false
	}
}

// Responses failures can arrive inside a successful HTTP SSE connection. Inspect
// the provider error and its cause without treating rate-limit/server failures as
// context overflow. Keep the status-free message test narrower than the 400 test.
function checkIsStreamWrappedContextWindowError(error: unknown): boolean {
	try {
		const status = getOpenAiErrorStatus(error)
		if (status !== undefined && status !== 400) return false

		const seen = new Set<object>()
		let current = error
		while (current && typeof current === "object" && !seen.has(current) && seen.size < 8) {
			seen.add(current)
			const record = current as Record<string, any>
			for (const detail of [record, record.error, record.response?.error]) {
				if (!detail || typeof detail !== "object") continue
				if (detail.code === "context_length_exceeded" || detail.code === "context_window_exceeded") return true
				const message = typeof detail.message === "string" ? detail.message : ""
				if (
					/\bmaximum\s+context\s+(?:length|window)\b/i.test(message) ||
					/\b(?:exceed(?:s|ed)?|too (?:long|large))\b.{0,100}\bcontext\s+(?:length|window)\b/i.test(message) ||
					/\bcontext\s+(?:length|window)\b.{0,100}\b(?:exceed(?:s|ed)?|too (?:long|large))\b/i.test(message) ||
					/\b(?:prompt|input)\s+is\s+too\s+long\b/i.test(message) ||
					/\b(?:input\s+)?tokens?\s+exceed\b/i.test(message)
				) {
					return true
				}
			}
			current = record.cause
		}
		return false
	} catch {
		return false
	}
}
