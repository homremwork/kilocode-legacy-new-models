import * as fs from "fs/promises"
import * as os from "os"
import * as path from "path"

import type { ClineMessage } from "@roo-code/types"
import { afterEach, beforeEach, describe, expect, it } from "vitest"

import { getInterruptedInitialMessage, recoverInterruptedTaskApiHistory } from "../interruptedTaskRecovery"

describe("interrupted task API history recovery", () => {
	let directory: string
	let historyPath: string
	const initial: ClineMessage = { ts: 1, type: "say", say: "text", text: "original prompt", images: ["data:image/png;base64,AA=="] }
	const placeholder: ClineMessage = { ts: 2, type: "say", say: "api_req_started", text: '{"apiProtocol":"openai"}' }

	beforeEach(async () => {
		directory = await fs.mkdtemp(path.join(os.tmpdir(), "kilo-interrupted-task-"))
		historyPath = path.join(directory, "api_conversation_history.json")
	})
	afterEach(async () => {
		await fs.rm(directory, { recursive: true, force: true })
	})

	it("recognizes the initial text and images before request preparation completes", async () => {
		expect(getInterruptedInitialMessage([initial, placeholder])).toEqual(initial)
		expect(await recoverInterruptedTaskApiHistory(historyPath, [initial, placeholder])).toEqual([])
		expect(JSON.parse(await fs.readFile(historyPath, "utf8"))).toEqual([])
	})

	it("does not recover a mature task or an ambiguous request", async () => {
		for (const later of [
			{ ts: 3, type: "say", say: "text", text: "assistant output" },
			{ ts: 3, type: "say", say: "api_req_started", text: '{"cost":0}' },
			{ ts: 3, type: "say", say: "api_req_started", text: '{"request":"already prepared"}' },
			{ ts: 3, type: "say", say: "api_req_started", text: "invalid json" },
		] as ClineMessage[]) {
			expect(await recoverInterruptedTaskApiHistory(historyPath, [initial, later])).toBeUndefined()
		}
		await expect(fs.stat(historyPath)).rejects.toMatchObject({ code: "ENOENT" })
	})

	it("never overwrites a history created by another writer", async () => {
		const realHistory = [{ role: "user", content: "already saved" }]
		await fs.writeFile(historyPath, JSON.stringify(realHistory))
		expect(await recoverInterruptedTaskApiHistory(historyPath, [initial])).toEqual(realHistory)
		expect(JSON.parse(await fs.readFile(historyPath, "utf8"))).toEqual(realHistory)
	})

	it("does not create history for a missing prompt", async () => {
		expect(await recoverInterruptedTaskApiHistory(historyPath, [])).toBeUndefined()
		await expect(fs.stat(historyPath)).rejects.toMatchObject({ code: "ENOENT" })
	})
})
