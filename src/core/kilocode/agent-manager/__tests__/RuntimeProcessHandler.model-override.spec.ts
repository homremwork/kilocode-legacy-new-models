import { beforeEach, describe, expect, it, vi } from "vitest"

import { buildApiHandler } from "../../../../api"
import { RuntimeProcessHandler } from "../RuntimeProcessHandler"

vi.mock("../../../../api", () => ({
	buildApiHandler: vi.fn((settings) => ({
		getModel: () => ({ id: settings.apiProvider === "openai" || settings.apiProvider === "openai-responses" ? settings.openAiModelId : settings.apiModelId }),
	})),
}))

describe("Agent Manager model override", () => {
	let handler: RuntimeProcessHandler
	const callbacks = { onLog: vi.fn(), onStartSessionFailed: vi.fn() }

	beforeEach(() => {
		vi.clearAllMocks()
		handler = Object.create(RuntimeProcessHandler.prototype)
		Object.assign(handler, { callbacks })
	})

	it("serializes the chosen compatible model without mutating sidebar settings", () => {
		const original = { apiProvider: "openai", apiModelId: "stale", openAiModelId: "sidebar" }
		const config = (handler as any).buildAgentConfig("/workspace", "prompt", {
			apiConfiguration: original,
			model: "session-model",
		})
		expect(config.providerSettings).toEqual({ apiProvider: "openai", openAiModelId: "session-model" })
		expect(original.openAiModelId).toBe("sidebar")
		expect(buildApiHandler).toHaveBeenCalledWith(config.providerSettings)
	})

	it("rejects a resolved fallback before creating registry state or spawning a process", () => {
		vi.mocked(buildApiHandler).mockReturnValueOnce({ getModel: () => ({ id: "fallback" }) } as any)
		handler.spawnProcess("", "/workspace", "prompt", {
			apiConfiguration: { apiProvider: "openai-codex", apiModelId: "sidebar" },
			model: "unavailable-model",
		}, vi.fn())
		expect(callbacks.onStartSessionFailed).toHaveBeenCalledWith(
			expect.objectContaining({ type: "spawn_error", message: expect.stringContaining("fallback") }),
		)
	})
})
