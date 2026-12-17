import { describe, expect, it } from "vitest"

import { getModelId, withModelId, type ProviderSettings } from "../provider-settings.js"

describe("provider-aware model selection", () => {
	it.each([
		["openai-native", "apiModelId"],
		["openai-codex", "apiModelId"],
		["openai", "openAiModelId"],
		["openai-responses", "openAiModelId"],
	] as const)("uses the actual %s handler model field", (apiProvider, key) => {
		const original: ProviderSettings = {
			apiProvider,
			apiModelId: "previous-native",
			openAiModelId: "previous-compatible",
			kilocodeModel: "previous-kilo",
			openAiCustomParams: { nested: { value: 1 } },
		}
		expect(getModelId(original)).toBe(original[key])
		const result = withModelId(original, "selected")
		expect(result.ok).toBe(true)
		if (!result.ok) throw new Error(result.error)
		expect(result.modelIdKey).toBe(key)
		expect(getModelId(result.settings)).toBe("selected")
		expect(result.settings[key]).toBe("selected")
		expect(result.settings.kilocodeModel).toBeUndefined()
		expect(result.settings[key === "apiModelId" ? "openAiModelId" : "apiModelId"]).toBeUndefined()
		expect(original.apiModelId).toBe("previous-native")
		expect(original.openAiModelId).toBe("previous-compatible")
		expect(result.settings.openAiCustomParams).toEqual(original.openAiCustomParams)
		expect(result.settings.openAiCustomParams).not.toBe(original.openAiCustomParams)
	})

	it("does not return an unrelated model if the active model field is unset", () => {
		expect(getModelId({ apiProvider: "openai", apiModelId: "stale" })).toBeUndefined()
	})

	it("preserves LM Studio's separate draft model", () => {
		const result = withModelId({ apiProvider: "lmstudio", lmStudioDraftModelId: "draft" }, "target")
		expect(result.ok && result.settings.lmStudioDraftModelId).toBe("draft")
	})

	it("rejects selector-only providers and empty overrides", () => {
		expect(withModelId({ apiProvider: "vscode-lm" }, "selected").ok).toBe(false)
		expect(withModelId({ apiProvider: "openai" }, " ").ok).toBe(false)
		expect(withModelId({}, "selected").ok).toBe(false)
	})
})
