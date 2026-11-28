/**
 * ch12 — 迷你 Coding Agent CLI（教学版 · 全书汇总）
 *
 * 分层：
 *   入口 = argv / readline
 *   循环 = turn（submit → events → tools）
 *   审批 = shell 命令是否执行
 *   账本 = rollout JSONL
 *
 * 对照：codex-rs/cli/src/main.rs, tui/, exec/
 *
 * 为何自包含、不 import 前章 code/？
 *   每章都要能单独打开运行；依赖其他章会破坏「打开即跑」。
 *   本文件刻意复刻 ch01/ch07/ch10 的最小子集，换取零跨目录依赖。
 *
 * 用法：
 *   npx tsx src/index.ts --yes "list files"   # 一次性 + 自动批准
 *   npx tsx src/index.ts "list files"         # 一次性（会问审批）
 *   npx tsx src/index.ts                      # 交互 readline
 */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import readline from "node:readline/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

// ── 协议子集（自包含，不依赖其他章节包）────────────────────────────

type SessionMeta = { session_id: string; id: string; cwd: string; originator: string };
type ChatMessage = { role: "user" | "assistant" | "system"; content: string };
type AgentEvent =
	| { type: "turn_started"; turn: number }
	| { type: "agent_message_delta"; text: string }
	| { type: "agent_message"; text: string }
	| { type: "tool_call"; name: string; args: Record<string, unknown> }
	| { type: "tool_result"; output: string }
	| { type: "turn_complete" }
	| { type: "error"; message: string };

type RolloutItem =
	| { type: "session_meta"; payload: SessionMeta }
	| { type: "response_item"; payload: ChatMessage }
	| { type: "event_msg"; payload: AgentEvent };

// ── Rollout 账本 ──────────────────────────────────────────────────

class RolloutLogger {
	constructor(private filePath: string) {}

	async writeMeta(meta: SessionMeta) {
		await fs.mkdir(path.dirname(this.filePath), { recursive: true });
		await this.append({ type: "session_meta", payload: meta });
	}

	async logMessage(msg: ChatMessage) {
		await this.append({ type: "response_item", payload: msg });
	}

	async logEvent(ev: AgentEvent) {
		await this.append({ type: "event_msg", payload: ev });
	}

	private async append(item: RolloutItem) {
		const line = JSON.stringify({ timestamp: new Date().toISOString(), item });
		await fs.appendFile(this.filePath, `${line}\n`);
	}
}

// ── 审批：命令是否执行 ────────────────────────────────────────────

type ApprovalDecision = "approved" | "denied";

async function requestApproval(cmd: string, autoApprove: boolean): Promise<ApprovalDecision> {
	if (autoApprove) return "approved";
	process.stdout.write(`\n⚠️  Approve shell command? [y/N] ${cmd}\n> `);
	const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
	try {
		const answer = (await rl.question("")).trim().toLowerCase();
		return answer === "y" || answer === "yes" ? "approved" : "denied";
	} finally {
		rl.close();
	}
}

async function runShell(cmd: string): Promise<string> {
	const { stdout, stderr } = await execFileAsync("sh", ["-c", cmd], {
		cwd: process.cwd(),
		timeout: 10_000,
		maxBuffer: 64 * 1024,
	});
	return (stdout + stderr).trim() || "(empty output)";
}

// ── Turn 循环 ─────────────────────────────────────────────────────

/** 把 history 渲染成简易 prompt（对照 ch09/ch11：上下文增量、有界）。 */
function buildPrompt(history: ChatMessage[]): string {
	return history.map((m) => `[${m.role}] ${m.content}`).join("\n");
}

class MiniAgent {
	private turn = 0;
	private history: ChatMessage[] = [];
	private readonly logger: RolloutLogger;
	/** 流式输出中：delta 已写到 stdout，agent_message 只负责收尾换行。 */
	private streaming = false;

	constructor(
		_meta: SessionMeta,
		logger: RolloutLogger,
		private autoApprove: boolean,
	) {
		this.logger = logger;
		this.history.push({
			role: "system",
			content: "You are a minimal coding agent. Use shell tool when asked to list or inspect files.",
		});
	}

	private async *runTurn(userText: string): AsyncGenerator<AgentEvent> {
		this.turn += 1;
		yield { type: "turn_started", turn: this.turn };

		this.history.push({ role: "user", content: userText });
		await this.logger.logMessage({ role: "user", content: userText });

		// history → prompt：演示「上下文增量」；本 demo 的意图识别仍以最新 user 为主
		const prompt = buildPrompt(this.history);
		const wantsList = /\blist\b|\bls\b|files/i.test(userText);

		if (wantsList) {
			const cmd = "ls -la";
			yield { type: "tool_call", name: "shell", args: { cmd } };

			const decision = await requestApproval(cmd, this.autoApprove);
			if (decision === "denied") {
				const msg = "Shell command denied by user.";
				yield { type: "tool_result", output: msg };
				yield { type: "agent_message", text: msg };
				this.history.push({ role: "assistant", content: msg });
				await this.logger.logMessage({ role: "assistant", content: msg });
				yield { type: "turn_complete" };
				return;
			}

			let output: string;
			try {
				output = await runShell(cmd);
			} catch (e) {
				output = `Error: ${e instanceof Error ? e.message : String(e)}`;
			}
			yield { type: "tool_result", output };

			const reply = `Here are the files:\n${output}`;
			for (const word of reply.split(/(\s+)/)) {
				yield { type: "agent_message_delta", text: word };
			}
			yield { type: "agent_message", text: reply };
			this.history.push({ role: "assistant", content: reply });
			await this.logger.logMessage({ role: "assistant", content: reply });
		} else {
			const reply = `Echo (demo): ${userText}  [prompt=${prompt.length} chars, history=${this.history.length} msgs]`;
			yield { type: "agent_message_delta", text: reply };
			yield { type: "agent_message", text: reply };
			this.history.push({ role: "assistant", content: reply });
			await this.logger.logMessage({ role: "assistant", content: reply });
		}

		yield { type: "turn_complete" };
	}

	async submit(userText: string): Promise<void> {
		for await (const ev of this.runTurn(userText)) {
			await this.logger.logEvent(ev);
			this.printEvent(ev);
		}
	}

	private printEvent(ev: AgentEvent) {
		switch (ev.type) {
			case "turn_started":
				this.streaming = false;
				console.log(`\n── turn ${ev.turn} ──`);
				break;
			case "agent_message_delta":
				this.streaming = true;
				process.stdout.write(ev.text);
				break;
			case "agent_message":
				// delta 已流式写出全文；此处只收尾换行，避免重复打印
				if (this.streaming) {
					process.stdout.write("\n");
					this.streaming = false;
				} else {
					console.log(ev.text);
				}
				break;
			case "tool_call":
				console.log(`\n🔧 tool ${ev.name}(${JSON.stringify(ev.args)})`);
				break;
			case "tool_result":
				console.log(`📤 ${ev.output.split("\n").slice(0, 5).join("\n")}`);
				break;
			case "turn_complete":
				console.log("\n✓ turn complete");
				break;
			case "error":
				console.error("✗", ev.message);
				break;
		}
	}
}

// ── CLI 入口 ──────────────────────────────────────────────────────

async function main() {
	const args = process.argv.slice(2);
	const autoApprove = args.includes("--yes") || args.includes("-y");
	const oneShot = args.filter((a) => !a.startsWith("-")).join(" ").trim();

	const sessionId = `sess-${Date.now()}`;
	const threadId = `thread-${Date.now()}`;
	const rolloutDir = path.join(os.tmpdir(), "how-codex-ch12");
	const rolloutPath = path.join(rolloutDir, `${threadId}.jsonl`);

	const meta: SessionMeta = {
		session_id: sessionId,
		id: threadId,
		cwd: process.cwd(),
		originator: "how-codex-ch12",
	};

	const logger = new RolloutLogger(rolloutPath);
	await logger.writeMeta(meta);

	const agent = new MiniAgent(meta, logger, autoApprove);

	console.log("Mini Codex CLI (ch12)");
	console.log("rollout:", rolloutPath);

	if (oneShot) {
		await agent.submit(oneShot);
		console.log("\n(session saved to rollout)");
		return;
	}

	console.log('Interactive mode. Type "exit" to quit.\n');
	const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
	try {
		while (true) {
			const line = (await rl.question("you> ")).trim();
			if (!line) continue;
			if (line === "exit" || line === "quit") break;
			await agent.submit(line);
		}
	} finally {
		rl.close();
	}
	console.log("\nGoodbye. Rollout at:", rolloutPath);
}

await main();
