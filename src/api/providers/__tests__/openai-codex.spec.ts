// npx vitest run api/providers/__tests__/openai-codex.spec.ts

import { OpenAiCodexHandler } from "../openai-codex"
import { openAiCodexOAuthManager } from "../../../integrations/openai-codex/oauth"
import type { ApiHandlerOptions } from "../../../shared/api"

describe("OpenAiCodexHandler.getModel", () => {
	it.each([
		// kilocode_change start
		["gpt-6.3-astra", "low"],
		["gpt-6.2-sol", "low"],
		["gpt-6.2-astra", "low"],
		["gpt-6.1-terra", "low"],
		["gpt-6.1-sol", "low"],
		// kilocode_change end
		["gpt-6-astra", "low"],
		["gpt-6-sol", "medium"],
		["gpt-6-luna", "medium"],
		["gpt-5.5", "medium"],
		["gpt-5.1", "medium"],
		["gpt-5", "medium"],
		["gpt-5.1-codex", "medium"],
		["gpt-5-codex", "medium"],
		["gpt-5-codex-mini", "medium"],
		["gpt-5.6-sol", "low"],
		["gpt-5.6-terra", "medium"],
		["gpt-5.6-luna", "medium"],
	])("should return specified model and its default effort: %s", (apiModelId, reasoningEffort) => {
		const handler = new OpenAiCodexHandler({ apiModelId })
		const model = handler.getModel()

		expect(model.id).toBe(apiModelId)
		expect(model.info).toBeDefined()
		expect(model.info.reasoningEffort).toBe(reasoningEffort)
	})

	// kilocode_change start
	it("should expose GPT-6.3 Astra Codex capabilities", () => {
		const model = new OpenAiCodexHandler({ apiModelId: "gpt-6.3-astra" }).getModel()

		expect(model.id).toBe("gpt-6.3-astra")
		expect(model.info.contextWindow).toBe(372000)
		expect(model.info.maxTokens).toBe(128000)
		expect(model.info.supportsNativeTools).toBe(true)
		expect(model.info.defaultToolProtocol).toBe("native")
		expect(model.info.includedTools).toEqual(["apply_patch"])
		expect(model.info.excludedTools).toEqual(["apply_diff", "write_to_file"])
		expect(model.info.supportsImages).toBe(true)
		expect(model.info.supportsPromptCache).toBe(true)
		expect(model.info.supportsVerbosity).toBe(true)
		expect(model.info.supportsTemperature).toBe(false)
		expect(model.info.supportsReasoningEffort).toEqual([
			"low",
			"medium",
			"high",
			"xhigh",
			"max",
			"ultra",
			"persistent",
		])
	})

	it.each([
		["gpt-6.2-sol", 500000],
		["gpt-6.2-astra", 372000],
		["gpt-6.1-terra", 500000],
		["gpt-6.1-sol", 500000],
	])("should expose newer Codex model capabilities: %s", (apiModelId, contextWindow) => {
		const model = new OpenAiCodexHandler({ apiModelId }).getModel()

		expect(model.id).toBe(apiModelId)
		expect(model.info.contextWindow).toBe(contextWindow)
		expect(model.info.maxTokens).toBe(128000)
		expect(model.info.supportsNativeTools).toBe(true)
		expect(model.info.defaultToolProtocol).toBe("native")
		expect(model.info.includedTools).toEqual(["apply_patch"])
		expect(model.info.excludedTools).toEqual(["apply_diff", "write_to_file"])
		expect(model.info.supportsImages).toBe(true)
		expect(model.info.supportsPromptCache).toBe(true)
		expect(model.info.supportsVerbosity).toBe(true)
		expect(model.info.supportsTemperature).toBe(false)
		expect(model.info.supportsReasoningEffort).toEqual(["low", "medium", "high", "xhigh", "max", "ultra"])
	})
	// kilocode_change end

	it.each([
		["gpt-6-astra", ["low", "medium", "high", "xhigh", "max", "ultra"]],
		["gpt-6-sol", ["low", "medium", "high", "xhigh", "max", "ultra"]],
		["gpt-6-luna", ["low", "medium", "high", "xhigh", "max"]],
	])("should expose the GPT-6 Codex capabilities: %s", (apiModelId, supportedEfforts) => {
		const model = new OpenAiCodexHandler({ apiModelId }).getModel()

		expect(model.id).toBe(apiModelId)
		expect(model.info.contextWindow).toBe(372000)
		expect(model.info.maxTokens).toBe(128000)
		expect(model.info.supportsNativeTools).toBe(true)
		expect(model.info.defaultToolProtocol).toBe("native")
		expect(model.info.includedTools).toEqual(["apply_patch"])
		expect(model.info.excludedTools).toEqual(["apply_diff", "write_to_file"])
		expect(model.info.supportsImages).toBe(true)
		expect(model.info.supportsPromptCache).toBe(true)
		expect(model.info.supportsVerbosity).toBe(true)
		expect(model.info.supportsTemperature).toBe(false)
		expect(model.info.supportsReasoningEffort).toEqual(supportedEfforts)
	})

	it("should expose the GPT-5.6 Codex capabilities", () => {
		const sol = new OpenAiCodexHandler({ apiModelId: "gpt-5.6-sol" }).getModel().info
		const terra = new OpenAiCodexHandler({ apiModelId: "gpt-5.6-terra" }).getModel().info
		const luna = new OpenAiCodexHandler({ apiModelId: "gpt-5.6-luna" }).getModel().info

		for (const model of [sol, terra, luna]) {
			expect(model.contextWindow).toBe(372000)
			expect(model.maxTokens).toBe(128000)
			expect(model.supportsImages).toBe(true)
			expect(model.supportsVerbosity).toBe(true)
		}

		expect(sol.supportsReasoningEffort).toEqual(["low", "medium", "high", "xhigh", "max", "ultra"])
		expect(terra.supportsReasoningEffort).toEqual(["low", "medium", "high", "xhigh", "max", "ultra"])
		expect(luna.supportsReasoningEffort).toEqual(["low", "medium", "high", "xhigh", "max"])
	})

	it("should fall back to default model when an invalid model id is provided", () => {
		const handler = new OpenAiCodexHandler({ apiModelId: "not-a-real-model" })
		const model = handler.getModel()

		expect(model.id).toBe("gpt-5.5")
		expect(model.info).toBeDefined()
	})
})


describe("OpenAiCodexHandler request reasoning effort", () => {
	beforeEach(() => {
		vi.spyOn(openAiCodexOAuthManager, "getAccessToken").mockResolvedValue("test-token")
		vi.spyOn(openAiCodexOAuthManager, "getAccountId").mockResolvedValue("test-account")
	})

	afterEach(() => {
		vi.restoreAllMocks()
		vi.unstubAllGlobals()
	})

	it.each([
		["gpt-6.3-astra", "none", "low"],
		["gpt-6.3-astra", "minimal", "low"],
		["gpt-6.3-astra", "persistent", "persistent"],
		["gpt-6.2-sol", "persistent", "low"],
		["gpt-6.3-astra", "ultra", "ultra"],
		["gpt-6.3-astra", "disable", undefined],
		["gpt-5.1", "none", undefined],
	] as const)("normalizes %s / %s on the wire", async (apiModelId, reasoningEffort, expected) => {
		const options: ApiHandlerOptions = { apiModelId, reasoningEffort }
		const handler = new OpenAiCodexHandler(options)
		const event = {
			type: "response.output_item.done",
			item: { type: "message", content: [{ type: "output_text", text: "test" }] },
		}
		const create = vi.fn().mockResolvedValueOnce({
			[Symbol.asyncIterator]: async function* () {
				yield event
			},
		})
		;(handler as any).client = { responses: { create } }

		const sdkChunks = []
		for await (const chunk of handler.createMessage("system", [{ role: "user", content: "test" }])) {
			sdkChunks.push(chunk)
		}
		expect(create).toHaveBeenCalledTimes(1)
		const sdkBody = create.mock.calls[0][0]
		expect(sdkBody.stream).toBe(true)
		expect(sdkBody.reasoning?.effort).toBe(expected)
		expect(sdkChunks).toContainEqual({ type: "text", text: "test" })

		// Codex requires streaming. Exercise its real manual SSE fallback instead
		// of the deliberately disabled non-streaming completePrompt method.
		create.mockRejectedValueOnce(new Error("SDK not available"))
		const fetchMock = vi.fn().mockResolvedValue({
			ok: true,
			body: new ReadableStream<Uint8Array>({
				start(controller) {
					controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`))
					controller.close()
				},
			}),
		})
		vi.stubGlobal("fetch", fetchMock)
		const fallbackChunks = []
		for await (const chunk of handler.createMessage("system", [{ role: "user", content: "test" }])) {
			fallbackChunks.push(chunk)
		}
		expect(create).toHaveBeenCalledTimes(2)
		expect(fetchMock).toHaveBeenCalledTimes(1)
		const fallbackBody = JSON.parse(fetchMock.mock.calls[0][1].body)
		expect(fallbackBody.stream).toBe(true)
		expect(fallbackBody.reasoning?.effort).toBe(expected)
		expect(fallbackChunks).toContainEqual({ type: "text", text: "test" })
	})
})
