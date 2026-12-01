/**
 * ch06 — Prompt 装配（教学版）
 * 对照：codex-rs/core/src/client_common.rs Prompt
 *       codex-rs/core/src/session/turn.rs build_prompt
 *       codex-rs/core/src/context_manager/history.rs for_prompt
 */

// --- 模型可见条目（ResponseItem 的教学形状） ---

type ResponseItem =
	| { type: "message"; role: "user" | "assistant" | "developer"; text: string }
	| { type: "function_call"; name: string; arguments: string; call_id: string }
	| { type: "function_call_output"; call_id: string; output: string };

type ToolSpec = {
	type: "function";
	name: string;
	description: string;
	parameters: Record<string, unknown>;
};

// --- Prompt：一次采样请求的全部载荷 ---

type Prompt = {
	input: ResponseItem[];
	tools: ToolSpec[];
	baseInstructions: string;
	parallelToolCalls: boolean;
};

const BYTES_PER_TOKEN = 4;

function approxTokenCount(text: string): number {
	return Math.ceil(text.length / BYTES_PER_TOKEN);
}

// --- for_prompt：把会话历史变成这次请求的 input ---
// 真源里这一步会按模型支持的模态剥掉图像、规整条目。教学版只保留文本，
// 并把 developer 片段排在它进入历史的原位置。

function forPrompt(history: ResponseItem[]): ResponseItem[] {
	return history.filter(
		(item) => !(item.type === "message" && item.text.trim() === ""),
	);
}

// --- AGENTS.md 片段：一个 developer 角色的注入 ---

function agentsMdFragment(text: string, maxBytes: number): ResponseItem {
	const clipped = text.slice(0, maxBytes);
	const body = `# AGENTS.md instructions\n\n<INSTRUCTIONS>\n${clipped}\n</INSTRUCTIONS>`;
	return { type: "message", role: "developer", text: body };
}

// --- build_prompt：对照 turn.rs:1097 ---

function buildPrompt(
	history: ResponseItem[],
	tools: ToolSpec[],
	baseInstructions: string,
): Prompt {
	return {
		input: forPrompt(history),
		tools,
		baseInstructions,
		parallelToolCalls: false,
	};
}

// --- 估算：base instructions 也计入上下文 ---

function estimateTokens(prompt: Prompt): number {
	const base = approxTokenCount(prompt.baseInstructions);
	const items = prompt.input.reduce(
		(sum, item) =>
			sum + approxTokenCount(item.type === "message" ? item.text : JSON.stringify(item)),
		0,
	);
	return base + items;
}

// --- 演示 ---

const baseInstructions = [
	"You are Codex, a coding agent.",
	"Follow the AGENTS.md instructions in the workspace.",
].join("\n");

const tools: ToolSpec[] = [
	{
		type: "function",
		name: "shell",
		description: "Run a shell command",
		parameters: {
			type: "object",
			properties: { cmd: { type: "string" } },
			required: ["cmd"],
		},
	},
];

const agentsMd = [
	"# Rust/codex-rs",
	"- Crate names are prefixed with codex-",
	"- Always inline format! args",
	"- Make match statements exhaustive",
].join("\n");

const history: ResponseItem[] = [
	{ type: "message", role: "user", text: "list files in src/" },
	{ type: "message", role: "assistant", text: "I'll check." },
	{ type: "function_call", name: "shell", arguments: '{"cmd":"ls src"}', call_id: "c1" },
	{ type: "function_call_output", call_id: "c1", output: "index.ts\nutils.ts" },
	agentsMdFragment(agentsMd, 120),
];

const prompt = buildPrompt(history, tools, baseInstructions);

console.log("=== input（模型可见条目）===");
for (const [i, item] of prompt.input.entries()) {
	const label =
		item.type === "message"
			? `${item.role}: ${item.text.slice(0, 60)}`
			: item.type;
	console.log(`  ${i}. ${label}`);
}

console.log("\n=== tools（只带契约）===");
for (const t of prompt.tools) console.log(`  ${t.name} — ${t.description}`);

console.log("\n=== base instructions（单独成段）===");
console.log(prompt.baseInstructions);

console.log("\n=== 估算 token（bytes/4）===");
console.log(`  total ≈ ${estimateTokens(prompt)}`);
console.log(`  base ≈ ${approxTokenCount(baseInstructions)}`);

console.log("\n=== 超预算的 AGENTS.md 片段 ===");
const tiny = agentsMdFragment(agentsMd, 32);
if (tiny.type === "message") console.log(tiny.text);
