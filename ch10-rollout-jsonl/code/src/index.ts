/**
 * ch10 — Rollout JSONL 持久化与恢复（教学版）
 * 对照：codex-rs/rollout/src/recorder.rs, protocol RolloutItem / SessionMeta
 */
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

// --- 协议子集 ---

export type SessionMeta = {
	session_id: string;
	id: string;
	timestamp: string;
	cwd: string;
	originator: string;
};

export type ResponseItem =
	| { type: "message"; role: "user" | "assistant"; content: string }
	| { type: "function_call"; name: string; arguments: string }
	| { type: "function_call_output"; call_id: string; output: string };

export type RolloutItem =
	| { type: "session_meta"; payload: SessionMeta }
	| { type: "response_item"; payload: ResponseItem }
	| { type: "event_msg"; payload: { kind: string; detail?: string } };

type RolloutLine = { timestamp: string; item: RolloutItem };

export type MessageHistory = Array<{ role: "user" | "assistant"; content: string }>;

/** append-only JSONL 写入器 */
export class RolloutRecorder {
	private readonly filePath: string;
	private metaWritten = false;

	constructor(filePath: string) {
		this.filePath = filePath;
	}

	async init(meta: SessionMeta): Promise<void> {
		await fs.mkdir(path.dirname(this.filePath), { recursive: true });
		await this.append({ type: "session_meta", payload: meta });
		this.metaWritten = true;
	}

	async append(item: RolloutItem): Promise<void> {
		const line: RolloutLine = {
			timestamp: new Date().toISOString(),
			item,
		};
		await fs.appendFile(this.filePath, `${JSON.stringify(line)}\n`, "utf8");
	}

	get path(): string {
		return this.filePath;
	}

	get ready(): boolean {
		return this.metaWritten;
	}
}

/** 逐行解析 JSONL，重建消息历史 */
export async function loadRollout(filePath: string): Promise<{
	meta: SessionMeta | null;
	items: RolloutItem[];
	messages: MessageHistory;
}> {
	const raw = await fs.readFile(filePath, "utf8");
	const items: RolloutItem[] = [];
	let meta: SessionMeta | null = null;
	const messages: MessageHistory = [];

	for (const line of raw.split("\n")) {
		if (!line.trim()) continue;
		let parsed: RolloutLine;
		try {
			parsed = JSON.parse(line) as RolloutLine;
		} catch {
			continue;
		}
		const item = parsed.item;
		items.push(item);

		if (item.type === "session_meta" && !meta) {
			meta = item.payload;
		}
		if (item.type === "response_item" && item.payload.type === "message") {
			messages.push({ role: item.payload.role, content: item.payload.content });
		}
	}

	return { meta, items, messages };
}

/** 从 rollout 恢复后追加新 turn */
export async function resumeAndContinue(
	filePath: string,
	newUserMessage: string,
): Promise<MessageHistory> {
	const loaded = await loadRollout(filePath);
	const recorder = new RolloutRecorder(filePath);

	await recorder.append({
		type: "response_item",
		payload: { type: "message", role: "user", content: newUserMessage },
	});
	await recorder.append({
		type: "response_item",
		payload: {
			type: "message",
			role: "assistant",
			content: `(resumed) Acknowledged: ${newUserMessage}`,
		},
	});
	await recorder.append({
		type: "event_msg",
		payload: { kind: "turn_complete" },
	});

	const after = await loadRollout(filePath);
	return after.messages;
}

async function main() {
	const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "codex-rollout-"));
	const rolloutPath = path.join(tmp, "session.jsonl");

	console.log("=== write rollout ===");
	const recorder = new RolloutRecorder(rolloutPath);
	await recorder.init({
		session_id: "sess-demo-001",
		id: "thread-demo-001",
		timestamp: new Date().toISOString(),
		cwd: process.cwd(),
		originator: "how-codex-ch10",
	});

	await recorder.append({
		type: "response_item",
		payload: { type: "message", role: "user", content: "List files in src/" },
	});
	await recorder.append({
		type: "response_item",
		payload: { type: "function_call", name: "shell", arguments: '{"cmd":"ls src"}' },
	});
	await recorder.append({
		type: "response_item",
		payload: {
			type: "function_call_output",
			call_id: "call_1",
			output: "index.ts\nutils.ts",
		},
	});
	await recorder.append({
		type: "response_item",
		payload: { type: "message", role: "assistant", content: "Found index.ts and utils.ts." },
	});
	await recorder.append({ type: "event_msg", payload: { kind: "turn_complete" } });

	console.log("file:", rolloutPath);
	const lines = (await fs.readFile(rolloutPath, "utf8")).trim().split("\n");
	console.log(`lines: ${lines.length}`);
	console.log("first line:", lines[0]!.slice(0, 100), "…");
	console.log(lines);

	console.log("\n=== loadRollout (replay) ===");
	const loaded = await loadRollout(rolloutPath);
	console.log("thread id:", loaded.meta?.id);
	console.log("items:", loaded.items.length);
	console.log("messages:");
	for (const m of loaded.messages) {
		console.log(`  [${m.role}] ${m.content}`);
	}

	console.log("\n=== resume session ===");
	const resumed = await resumeAndContinue(rolloutPath, "Now refactor utils.ts");
	console.log("after resume, message count:", resumed.length);
	for (const m of resumed) {
		console.log(`  [${m.role}] ${m.content}`);
	}

	console.log("\n(tmp dir kept for inspection:", tmp, ")");
}

await main();
