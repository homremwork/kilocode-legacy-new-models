import { describe, expect, it } from "vitest"
import { historyItemSchema, sessionCondensingSettingsSchema } from "../history.js"

describe("session condensing persistence", () => {
	it("retains an explicit empty choice and parses older histories without one", () => {
		const base = { id: "task", number: 1, ts: 1, task: "task", tokensIn: 0, tokensOut: 0, totalCost: 0 }
		expect(historyItemSchema.parse(base).sessionCondensingSettings).toBeUndefined()
		expect(historyItemSchema.parse({ ...base, sessionCondensingSettings: {} }).sessionCondensingSettings).toEqual({})
	})

	it("allows only the profile reference and custom prompt, not credentials", () => {
		expect(
			sessionCondensingSettingsSchema.parse({
				condensingApiConfigId: "profile",
				customCondensingPrompt: "prompt",
				apiConfiguration: { openAiApiKey: "must-not-persist" },
				openAiApiKey: "must-not-persist",
			}),
		).toEqual({ condensingApiConfigId: "profile", customCondensingPrompt: "prompt" })
	})
})
