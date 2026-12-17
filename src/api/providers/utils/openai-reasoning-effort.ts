import type { ModelInfo, ReasoningEffortExtended } from "@roo-code/types"

/**
 * Profiles can retain a reasoning effort from a previously selected model.
 * Never send an effort excluded by the current model's capability list.
 * "disable" is a local omission control, not an API effort.
 */
export function normalizeOpenAiReasoningEffort(
	model: Pick<ModelInfo, "supportsReasoningEffort" | "reasoningEffort">,
	selected?: ReasoningEffortExtended | "disable",
): ReasoningEffortExtended | undefined {
	if (selected === "disable" || model.supportsReasoningEffort === false) {
		return undefined
	}

	const effort = selected ?? model.reasoningEffort
	if (!effort) return undefined

	const supported = model.supportsReasoningEffort
	if (!Array.isArray(supported)) {
		// Compatible endpoints may only describe a boolean capability or a default.
		return supported === true || model.reasoningEffort !== undefined ? effort : undefined
	}

	if (supported.includes(effort)) return effort

	// Preserve the intent of a low-cost selection when switching to a model
	// that does not support "none" or "minimal".
	if ((effort === "none" || effort === "minimal") && supported.includes("low")) {
		return "low"
	}

	if (model.reasoningEffort && supported.includes(model.reasoningEffort)) {
		return model.reasoningEffort
	}

	return supported.find((value): value is ReasoningEffortExtended => value !== "disable")
}
