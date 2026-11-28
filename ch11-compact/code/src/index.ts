/**
 * ch11 — 上下文压缩 Context Compaction（教学版）
 * 对照：codex-rs/core/src/compact.rs, compact_remote.rs,
 *       session/context_window.rs, session/token_budget.rs
 */

export type ChatMessage = {
	id: string;
	role: "user" | "assistant" | "system" | "summary";
	content: string;
};

/** char/4 启发式 token 估计 — 对照 approx_token_count */
export function estimateTokens(text: string): number {
	return Math.ceil(text.length / 4);
}

export function historyTokenEstimate(messages: ChatMessage[]): number {
	return messages.reduce((sum, m) => sum + estimateTokens(m.content), 0);
}

export type CompactResult = {
	before: number;
	after: number;
	triggered: boolean;
	messages: ChatMessage[];
};

const SUMMARY_PREFIX = "Summary of earlier conversation:\n";

/** 简化版自动压缩：保留 head + tail，中间替换为 summary */
export function maybeCompact(
	messages: ChatMessage[],
	tokenBudget: number,
	keepTail: number,
): CompactResult {
	const before = historyTokenEstimate(messages);
	if (before <= tokenBudget) {
		return { before, after: before, triggered: false, messages: [...messages] };
	}

	if (messages.length <= keepTail + 1) {
		return { before, after: before, triggered: false, messages: [...messages] };
	}

	const head = messages.slice(0, 1);
	const tail = messages.slice(-keepTail);
	const middle = messages.slice(1, -keepTail);

	const summaryText =
		SUMMARY_PREFIX +
		middle
			.map((m) => `[${m.role}] ${m.content.slice(0, 120)}`)
			.join("\n");

	const summaryMsg: ChatMessage = {
		id: "compact-summary",
		role: "summary",
		content: summaryText,
	};

	const compacted = [...head, summaryMsg, ...tail];
	const after = historyTokenEstimate(compacted);

	return { before, after, triggered: true, messages: compacted };
}

/** 对照 context_window_token_status：判断是否应触发 auto-compact */
export function shouldAutoCompact(usedTokens: number, limit: number, buffer = 0): boolean {
	const effectiveLimit = limit + buffer;
	return usedTokens >= effectiveLimit;
}

function makeHistory(n: number): ChatMessage[] {
	const msgs: ChatMessage[] = [
		{ id: "0", role: "system", content: "You are Codex, a coding agent." },
	];
	for (let i = 1; i <= n; i++) {
		msgs.push({
			id: `u${i}`,
			role: "user",
			content: `User turn ${i}: please explain module ${i} in detail with examples.`,
		});
		msgs.push({
			id: `a${i}`,
			role: "assistant",
			content: `Assistant turn ${i}: Module ${i} handles routing and exports helper functions for the rest of the stack. `.repeat(3),
		});
	}
	return msgs;
}

function printHistory(label: string, messages: ChatMessage[]) {
	console.log(`\n=== ${label} (${messages.length} msgs, ~${historyTokenEstimate(messages)} tokens) ===`);
	for (const m of messages) {
		const preview = m.content.length > 80 ? `${m.content.slice(0, 80)}…` : m.content;
		console.log(`  [${m.role}] ${preview.replace(/\n/g, " ")}`);
	}
}

async function main() {
	const history = makeHistory(8);
	printHistory("before compact", history);

	const used = historyTokenEstimate(history);
	const budget = 400;
	console.log(`\ntoken budget: ${budget}`);
	console.log("shouldAutoCompact?", shouldAutoCompact(used, budget));

	const result = maybeCompact(history, budget, 4);
	printHistory("after compact", result.messages);
	console.log(`\ncompaction triggered: ${result.triggered}`);
	console.log(`tokens: ${result.before} → ${result.after}`);

	// 未超预算时不压缩
	const small = makeHistory(2);
	const noOp = maybeCompact(small, 10_000, 4);
	console.log("\n=== under budget ===");
	console.log("triggered:", noOp.triggered, "| tokens:", noOp.before);
}

await main();
