import type { Anthropic } from "@anthropic-ai/sdk"
import { providerSettingsSchema, providerSettingsSchemaDiscriminated } from "@roo-code/types"

import { OpenAiHandler } from "../openai"
import { convertToOpenAiMessages } from "../../transform/openai-format"
import { applyOpenAiCustomParams } from "../utils/openai-custom-params"
import { normalizeOpenAiReasoningEffort } from "../utils/openai-reasoning-effort"

describe("OpenAI compatible custom request settings", () => {
	it.each(["openai", "openai-responses"] as const)("round-trips JSON parameters for %s", (apiProvider) => {
		const config = {
			apiProvider,
			openAiCustomParams: { enable_thinking: true, extra_body: { value: null, options: [1, false] } },
			...(apiProvider === "openai" && { openAiIncludeReasoningContent: true }),
		}
		expect(providerSettingsSchema.parse(config)).toMatchObject(config)
		expect(providerSettingsSchemaDiscriminated.parse(config)).toMatchObject(config)
	})

	it("applies extra parameters but protects the request envelope and tool policy", () => {
		const body = { model: "configured", messages: [], stream: true, parallel_tool_calls: false, temperature: 0 }
		const params = JSON.parse(
			'{"model":"other","messages":[1],"stream":false,"tools":[1],"parallel_tool_calls":true,"__proto__":{"bad":true},"temperature":0.5,"kwargs":{"enable_thinking":true}}',
		)
		expect(applyOpenAiCustomParams(body, params)).toEqual({
			...body,
			temperature: 0.5,
			kwargs: { enable_thinking: true },
		})
		expect(body.temperature).toBe(0)
		expect(Object.prototype).not.toHaveProperty("bad")
	})

	it("omits reasoning when the capability does not support it", () => {
		expect(normalizeOpenAiReasoningEffort({ supportsReasoningEffort: false }, "high")).toBeUndefined()
		expect(normalizeOpenAiReasoningEffort({}, "high")).toBeUndefined()
		expect(normalizeOpenAiReasoningEffort({ supportsReasoningEffort: true }, "high")).toBe("high")
		expect(normalizeOpenAiReasoningEffort({ supportsReasoningEffort: ["disable"] }, "high")).toBeUndefined()
	})

	describe.each([
		{ modelId: "test-model", streaming: true },
		{ modelId: "test-model", streaming: false },
		{ modelId: "o3", streaming: true },
		{ modelId: "o3", streaming: false },
		{ modelId: "deepseek-reasoner", streaming: true },
		{ modelId: "deepseek-reasoner", streaming: false },
	])("$modelId (streaming=$streaming)", ({ modelId, streaming }) => {
		it("sends custom params and replays reasoning without changing the tool-call identity", async () => {
			const handler = new OpenAiHandler({
				openAiApiKey: "test-key",
				openAiBaseUrl: "https://example.com/v1",
				openAiModelId: modelId,
				openAiStreamingEnabled: streaming,
				openAiIncludeReasoningContent: true,
				openAiCustomParams: { enable_thinking: true, model: "wrong", parallel_tool_calls: true },
				openAiCustomModelInfo: {
					contextWindow: 128000,
					maxTokens: 4096,
					supportsPromptCache: false,
					supportsReasoningEffort: ["low", "medium"],
					reasoningEffort: "medium",
				},
				reasoningEffort: "minimal",
			})
			const create = vi.fn().mockResolvedValue(
				streaming
					? {
							[Symbol.asyncIterator]: async function* () {
								yield { choices: [{ delta: { reasoning_content: "next thought", content: "test" } }] }
							},
						}
					: { choices: [{ message: { reasoning_content: "next thought", content: "test" } }] },
			)
			;(handler as any).client = { chat: { completions: { create } } }
			const history: Anthropic.Messages.MessageParam[] = [
				{
					role: "assistant",
					content: [
						{ type: "thinking", thinking: "prior thought", signature: "" },
						{ type: "text", text: "checking" },
						{ type: "tool_use", id: "call_1", name: "test_tool", input: {} },
					],
				},
				{
					role: "user",
					content: [
						{ type: "tool_result", tool_use_id: "call_1", content: "result" },
						{ type: "text", text: "environment details" },
					],
				},
			]
			const chunks = []
			for await (const chunk of handler.createMessage("system", history, {
				taskId: "test-task",
				toolProtocol: "native",
				parallelToolCalls: false,
				tools: [{ type: "function", function: { name: "test_tool", parameters: { type: "object" } } }],
			})) {
				chunks.push(chunk)
			}
			const body = create.mock.calls[0][0]
			expect(body).toMatchObject({ model: modelId, enable_thinking: true, reasoning_effort: "low", parallel_tool_calls: false })
			expect(handler.getModel().info.preserveReasoning).toBe(true)
			expect(body.messages.find((message: any) => message.role === "assistant")).toMatchObject({
				content: "checking",
				reasoning_content: "prior thought",
				tool_calls: [{ id: "call_1", function: { name: "test_tool" } }],
			})
			expect(body.messages[body.messages.length - 1]).toMatchObject({
				role: "tool",
				tool_call_id: "call_1",
				content: "result\n\nenvironment details",
			})
			expect(chunks).toContainEqual({ type: "reasoning", text: "next thought" })
		})
	})

	it("preserves reasoning_details and extracts legacy tags only when requested", () => {
		const history: (Anthropic.Messages.MessageParam & {
			reasoning_details: { type: string; text: string }[]
		})[] = [
			{
				role: "assistant",
				content: "<think>first\nsecond</think>answer",
				reasoning_details: [{ type: "reasoning.text", text: "detail" }],
			},
		]
		expect(convertToOpenAiMessages(history, { includeReasoningContent: true })[0]).toMatchObject({
			content: "answer",
			reasoning_content: "first\nsecond",
			reasoning_details: [{ type: "reasoning.text", text: "detail" }],
		})
		const original = convertToOpenAiMessages(history)[0]
		expect(original.content).toBe("<think>first\nsecond</think>answer")
		expect(original).not.toHaveProperty("reasoning_content")
	})

	it("applies custom parameters to completePrompt and does not enable reasoning replay by default", async () => {
		const handler = new OpenAiHandler({
			openAiApiKey: "test-key",
			openAiModelId: "test-model",
			openAiCustomParams: { enable_thinking: false, stream: true },
		})
		const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: "test" } }] })
		;(handler as any).client = { chat: { completions: { create } } }
		expect(await handler.completePrompt("test")).toBe("test")
		expect(create.mock.calls[0][0]).toMatchObject({ enable_thinking: false, messages: [{ role: "user", content: "test" }] })
		expect(create.mock.calls[0][0].stream).toBeUndefined()
		expect(handler.getModel().info.preserveReasoning).not.toBe(true)
	})
})
