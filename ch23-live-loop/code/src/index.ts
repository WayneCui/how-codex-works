/**
 * ch23 — 实况闭环（真实模型调用）
 *
 * 一条用户输入走完这本书的主干接头：
 *   装配请求 → POST 到 OpenAI 兼容接口 → 解析 SSE → 执行工具 → 结果写回历史 → 再采样
 *
 * 和第 13–18 章不同：这里的模型回复来自网络，不是写死的字符串。
 * 协议用的是 Chat Completions 流，不是 Codex 的 Responses API。
 * 事件仍然分成三类：文本 delta、工具调用、完成。
 */

import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";

const MAX_SAMPLES = 6;
const MAX_DIR_ENTRIES = 200;
const MAX_FILE_BYTES = 16_000;
const AGENTS_MAX_BYTES = 2_000;
const REQUEST_TIMEOUT_MS = 120_000;

// --- 模型可见的消息。Chat Completions 用 role，Codex 用 ResponseItem ---

type ToolCall = {
	id: string;
	type: "function";
	function: { name: string; arguments: string };
};

type ChatMessage =
	| { role: "system"; content: string }
	| { role: "user"; content: string }
	| { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
	| { role: "tool"; tool_call_id: string; content: string };

type ToolSpec = {
	type: "function";
	function: {
		name: string;
		description: string;
		parameters: Record<string, unknown>;
	};
};

type LiveEvent =
	| { type: "text.delta"; delta: string }
	| { type: "tool_call"; id: string; name: string; arguments: string }
	| { type: "completed"; finishReason: string | null };

type ProviderConfig = {
	apiKey: string;
	baseUrl: string;
	model: string;
};

type StreamChunk = {
	choices?: Array<{
		delta?: {
			content?: string | null;
			tool_calls?: Array<{
				index: number;
				id?: string;
				function?: { name?: string; arguments?: string };
			}>;
		};
		finish_reason?: string | null;
	}>;
	error?: { message?: string };
};

// --- 配置：缺 key 就停，不发请求 ---

function requireConfig(modelOverride?: string): ProviderConfig {
	const apiKey = process.env.DEEPSEEK_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim();
	if (!apiKey) {
		console.error("缺少 DEEPSEEK_API_KEY。");
		console.error("先导出 DeepSeek 密钥再运行。OPENAI_API_KEY / OPENAI_BASE_URL 只作为可选覆盖：");
		console.error('  export DEEPSEEK_API_KEY="sk-..."');
		console.error('  export OPENAI_BASE_URL="https://api.deepseek.com"   # 可选');
		console.error('  export OPENAI_MODEL="deepseek-chat"                 # 可选');
		process.exit(1);
	}
	const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || "https://api.deepseek.com").replace(
		/\/$/,
		"",
	);
	const model = modelOverride || process.env.OPENAI_MODEL?.trim() || "deepseek-chat";
	return { apiKey, baseUrl, model };
}

function chatEndpoint(baseUrl: string): string {
	return `${baseUrl}/chat/completions`;
}

// --- Prompt 装配：系统指令、AGENTS.md、历史、工具契约 ---

const BASE_INSTRUCTIONS = [
	"You are a small coding assistant demonstrating an agent loop.",
	"You may list directories and read text files inside the working directory.",
	"Use a tool when you need file contents. Do not invent file contents.",
	"When you can answer, reply in the user's language and stop calling tools.",
].join(" ");

function clipBytes(text: string, maxBytes: number): string {
	const buf = Buffer.from(text);
	if (buf.length <= maxBytes) return text;
	let end = maxBytes;
	while (end > 0 && (buf[end - 1]! & 0xc0) === 0x80) end -= 1;
	return `${buf.subarray(0, end).toString("utf8")}\n…(clipped)`;
}

async function loadAgentsMd(cwd: string): Promise<string | null> {
	try {
		const raw = await readFile(path.join(cwd, "AGENTS.md"), "utf8");
		const clipped = clipBytes(raw.trim(), AGENTS_MAX_BYTES);
		if (!clipped) return null;
		return `# AGENTS.md instructions\n\n<INSTRUCTIONS>\n${clipped}\n</INSTRUCTIONS>`;
	} catch {
		return null;
	}
}

function buildSystemMessage(cwd: string, agents: string | null): ChatMessage {
	const parts = [BASE_INSTRUCTIONS, `Working directory: ${cwd}`];
	if (agents) parts.push(agents);
	return { role: "system", content: parts.join("\n\n") };
}

function toolSpecs(): ToolSpec[] {
	return [
		{
			type: "function",
			function: {
				name: "list_dir",
				description: "List entries in a directory inside the working directory.",
				parameters: {
					type: "object",
					properties: {
						path: {
							type: "string",
							description: "Relative directory. Defaults to '.'",
						},
					},
				},
			},
		},
		{
			type: "function",
			function: {
				name: "read_file",
				description: "Read a UTF-8 text file inside the working directory.",
				parameters: {
					type: "object",
					properties: {
						path: { type: "string", description: "Relative file path." },
					},
					required: ["path"],
				},
			},
		},
	];
}

function estimateTokens(messages: ChatMessage[]): number {
	const json = JSON.stringify(messages);
	return Math.ceil(Buffer.byteLength(json) / 4);
}

function buildRequestBody(config: ProviderConfig, messages: ChatMessage[]): string {
	return JSON.stringify({
		model: config.model,
		stream: true,
		parallel_tool_calls: false,
		messages,
		tools: toolSpecs(),
	});
}

// --- SSE：字节流 → LiveEvent ---

async function* readLiveEvents(stream: ReadableStream<Uint8Array>): AsyncGenerator<LiveEvent> {
	const reader = stream.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	const tools = new Map<number, { id: string; name: string; arguments: string }>();
	let finish: string | null = null;
	let sawDone = false;

	try {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split(/\r?\n/);
			buffer = lines.pop() ?? "";

			for (const line of lines) {
				const trimmed = line.trim();
				if (!trimmed.startsWith("data:")) continue;
				const data = trimmed.slice("data:".length).trim();
				if (data === "[DONE]") {
					sawDone = true;
					break;
				}

				let chunk: StreamChunk;
				try {
					chunk = JSON.parse(data) as StreamChunk;
				} catch {
					continue;
				}
				if (chunk.error?.message) {
					throw new Error(chunk.error.message);
				}

				const choice = chunk.choices?.[0];
				if (!choice) continue;
				if (choice.delta?.content) {
					yield { type: "text.delta", delta: choice.delta.content };
				}
				for (const call of choice.delta?.tool_calls ?? []) {
					const current = tools.get(call.index) ?? { id: "", name: "", arguments: "" };
					if (call.id) current.id = call.id;
					if (call.function?.name) current.name += call.function.name;
					if (call.function?.arguments) current.arguments += call.function.arguments;
					tools.set(call.index, current);
				}
				if (choice.finish_reason) finish = choice.finish_reason;
			}

			if (sawDone) break;
		}
	} finally {
		reader.releaseLock();
	}

	const ordered = [...tools.entries()].sort((a, b) => a[0] - b[0]);
	for (const [index, tool] of ordered) {
		yield {
			type: "tool_call",
			id: tool.id || `call_${index}`,
			name: tool.name || "unknown",
			arguments: tool.arguments || "{}",
		};
	}
	yield { type: "completed", finishReason: finish };
}

async function postChat(config: ProviderConfig, body: string): Promise<ReadableStream<Uint8Array>> {
	const response = await fetch(chatEndpoint(config.baseUrl), {
		method: "POST",
		headers: {
			Authorization: `Bearer ${config.apiKey}`,
			"Content-Type": "application/json",
		},
		body,
		signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
	});

	if (!response.ok) {
		const detail = (await response.text()).slice(0, 500);
		throw new Error(`HTTP ${response.status} ${response.statusText}: ${detail}`);
	}
	if (!response.body) {
		throw new Error("响应没有 body");
	}
	return response.body;
}

// --- 工具：只读，路径必须留在 cwd 里面 ---

function resolveInside(cwd: string, rel: string): string {
	const root = path.resolve(cwd);
	const abs = path.resolve(root, rel || ".");
	if (abs !== root && !abs.startsWith(root + path.sep)) {
		throw new Error(`path escapes working directory: ${rel}`);
	}
	return abs;
}

async function listDir(cwd: string, rel: string): Promise<string> {
	const abs = resolveInside(cwd, rel || ".");
	const info = await stat(abs);
	if (!info.isDirectory()) return `${rel} is not a directory`;
	const entries = await readdir(abs, { withFileTypes: true });
	const lines = entries.slice(0, MAX_DIR_ENTRIES).map((entry) => {
		const kind = entry.isDirectory() ? "dir" : "file";
		return `${kind}\t${entry.name}`;
	});
	if (entries.length > MAX_DIR_ENTRIES) {
		lines.push(`… ${entries.length - MAX_DIR_ENTRIES} more`);
	}
	return lines.join("\n") || "(empty)";
}

async function readTextFile(cwd: string, rel: string): Promise<string> {
	if (!rel) return "path is required";
	const abs = resolveInside(cwd, rel);
	const info = await stat(abs);
	if (!info.isFile()) return `${rel} is not a file`;
	const buf = await readFile(abs);
	if (buf.includes(0)) return `${rel} looks binary; not shown`;
	const clipped = clipBytes(buf.toString("utf8"), MAX_FILE_BYTES);
	return clipped || "(empty file)";
}

async function dispatchTool(name: string, argumentsJson: string, cwd: string): Promise<string> {
	let args: Record<string, unknown>;
	try {
		args = argumentsJson ? (JSON.parse(argumentsJson) as Record<string, unknown>) : {};
	} catch {
		return `invalid arguments JSON: ${argumentsJson}`;
	}
	const asString = (value: unknown) => (typeof value === "string" ? value : "");

	try {
		if (name === "list_dir") return await listDir(cwd, asString(args.path));
		if (name === "read_file") return await readTextFile(cwd, asString(args.path));
		return `unknown tool: ${name}`;
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error);
		return `tool error: ${message}`;
	}
}

// --- 采样循环：有工具调用就写回历史，再请求一次 ---

async function sampleUntilDone(
	config: ProviderConfig,
	messages: ChatMessage[],
	cwd: string,
): Promise<void> {
	for (let sample = 1; sample <= MAX_SAMPLES; sample += 1) {
		const body = buildRequestBody(config, messages);
		console.error(
			`[sample ${sample}] model=${config.model} ~${estimateTokens(messages)} tokens → ${chatEndpoint(config.baseUrl)}`,
		);

		const stream = await postChat(config, body);
		let text = "";
		const toolCalls: ToolCall[] = [];
		let finish: string | null = null;

		for await (const event of readLiveEvents(stream)) {
			if (event.type === "text.delta") {
				text += event.delta;
				stdout.write(event.delta);
			} else if (event.type === "tool_call") {
				toolCalls.push({
					id: event.id,
					type: "function",
					function: { name: event.name, arguments: event.arguments },
				});
			} else {
				finish = event.finishReason;
			}
		}

		if (text && !text.endsWith("\n")) stdout.write("\n");
		if (finish === "length") {
			console.error("[warn] finish_reason=length，回复被截断");
		}

		if (toolCalls.length === 0) return;

		messages.push({
			role: "assistant",
			content: text || null,
			tool_calls: toolCalls,
		});

		for (const call of toolCalls) {
			const output = await dispatchTool(call.function.name, call.function.arguments, cwd);
			const preview = output.replaceAll("\n", " | ").slice(0, 180);
			console.error(`[tool] ${call.function.name} ${call.function.arguments}`);
			console.error(`[tool result] ${preview}`);
			messages.push({
				role: "tool",
				tool_call_id: call.id,
				content: output,
			});
		}
	}

	console.error(`[stop] 已采样 ${MAX_SAMPLES} 次，停止以免无限循环`);
}

// --- CLI ---

function printHelp(): void {
	console.error(`用法:
  npx tsx src/index.ts "你的问题"
  npx tsx src/index.ts                 # 交互
  npx tsx src/index.ts --model deepseek-chat "你的问题"

环境变量:
  DEEPSEEK_API_KEY  默认密钥
  OPENAI_API_KEY    可选，DEEPSEEK_API_KEY 未设置时用作密钥
  OPENAI_BASE_URL   可选，默认 https://api.deepseek.com
  OPENAI_MODEL      可选，默认 deepseek-chat`);
}

function parseArgs(argv: string[]): { model?: string; prompt?: string; help: boolean } {
	let model: string | undefined;
	const promptParts: string[] = [];
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i]!;
		if (arg === "--help" || arg === "-h") return { help: true };
		if (arg === "--model") {
			model = argv[i + 1];
			if (!model) {
				console.error("--model 后面需要一个模型名");
				process.exit(1);
			}
			i += 1;
			continue;
		}
		promptParts.push(arg);
	}
	const prompt = promptParts.join(" ").trim();
	return { model, prompt: prompt || undefined, help: false };
}

async function main(): Promise<void> {
	const args = parseArgs(process.argv.slice(2));
	if (args.help) {
		printHelp();
		return;
	}

	const config = requireConfig(args.model);
	const cwd = process.cwd();
	const agents = await loadAgentsMd(cwd);
	const messages: ChatMessage[] = [buildSystemMessage(cwd, agents)];
	console.error(
		`[ready] ${config.model} @ ${config.baseUrl}  cwd=${cwd}  agents.md=${agents ? "yes" : "no"}`,
	);

	if (args.prompt) {
		messages.push({ role: "user", content: args.prompt });
		await sampleUntilDone(config, messages, cwd);
		return;
	}

	const rl = readline.createInterface({ input: stdin, output: stdout });
	console.error("交互模式。输入问题，exit 退出。");
	try {
		for (;;) {
			const line = (await rl.question("> ")).trim();
			if (!line) continue;
			if (line === "exit" || line === "quit") break;
			messages.push({ role: "user", content: line });
			try {
				await sampleUntilDone(config, messages, cwd);
			} catch (error) {
				const message = error instanceof Error ? error.message : String(error);
				console.error(`[error] ${message}`);
			}
		}
	} finally {
		rl.close();
	}
}

main().catch((error: unknown) => {
	const message = error instanceof Error ? error.message : String(error);
	console.error(`[error] ${message}`);
	process.exit(1);
});
