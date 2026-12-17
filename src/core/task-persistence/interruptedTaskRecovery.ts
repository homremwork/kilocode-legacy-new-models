// kilocode_change: restore a startup-only task without fabricating a lost conversation.
import * as fs from "fs/promises"

import type { ClineMessage } from "@roo-code/types"

import type { ApiMessage } from "./apiMessages"

/**
 * Only the initial user message, optional pre-request indicators and resume prompts
 * are safe to replay. Assistant output, tool activity or completed request metrics
 * indicate that the API history may contain information that cannot be reconstructed.
 */
export function getInterruptedInitialMessage(messages: ClineMessage[]): ClineMessage | undefined {
	if (!Array.isArray(messages)) return undefined
	const initial = messages[0]
	if (
		!initial ||
		initial.type !== "say" ||
		initial.say !== "text" ||
		(!initial.text?.trim() && !initial.images?.length)
	) {
		return undefined
	}

	let started = false
	for (const message of messages.slice(1)) {
		if (message.type === "ask" && message.ask === "resume_task") continue
		if (message.type === "say" && message.say === "api_req_rate_limit_wait") continue
		if (message.type !== "say" || message.say !== "api_req_started" || started) return undefined
		started = true
		try {
			const data = JSON.parse(message.text || "{}")
			// Startup writes only apiProtocol; a populated request or any result/usage is not recoverable this way.
			if (!data || typeof data !== "object" || Array.isArray(data)) return undefined
			if (Object.keys(data).some((key) => key !== "apiProtocol")) return undefined
		} catch {
			return undefined
		}
	}
	return initial
}

/** Exclusive creation prevents a concurrent normal history write from being overwritten. */
export async function recoverInterruptedTaskApiHistory(
	apiHistoryPath: string,
	uiMessages: ClineMessage[],
): Promise<ApiMessage[] | undefined> {
	if (!getInterruptedInitialMessage(uiMessages)) return undefined
	try {
		await fs.writeFile(apiHistoryPath, "[]\n", { encoding: "utf8", flag: "wx" })
		return []
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
		const history: unknown = JSON.parse(await fs.readFile(apiHistoryPath, "utf8"))
		if (!Array.isArray(history)) throw new Error("Invalid API conversation history")
		return history as ApiMessage[]
	}
}
