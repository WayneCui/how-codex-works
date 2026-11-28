/**
 * ch05 — run_turn 主循环（教学版）
 * 对照：codex/codex-rs/core/src/session/turn.rs
 */

// ── 协议 ──────────────────────────────────────────────────

type EventMsg =
	| { type: "TurnStarted"; turnId: string }
	| { type: "AgentMessage"; delta: string }
	| { type: "TurnComplete"; text: string }
	| { type: "TurnAborted" }
	| { type: "Error"; message: string };

type Event = { id: string; msg: EventMsg };

type ResponseItem =
	| { kind: "message"; role: "user" | "assistant"; text: string }
	| { kind: "function_call"; name: string; arguments: string }
	| { kind: "function_output"; callId: string; output: string };

type ResponseEvent =
	| { type: "OutputTextDelta"; delta: string; phase: "reasoning" | "assistant" }
	| {
			type: "OutputItemDone";
			item: ResponseItem;
	  }
	| { type: "Completed"; responseId: string };

type Prompt = { input: ResponseItem[]; tools: string[] };

type TurnContext = { subId: string; model: string };

// ── Thread façade（精简）──────────────────────────────────

class CodexThread {
	private eq: Event[] = [];
	private eqWaiters: Array<(e: Event) => void> = [];

	constructor(readonly model: string) {}

	emit(ev: Event): void {
		const w = this.eqWaiters.shift();
		if (w) w(ev);
		else this.eq.push(ev);
	}

	async nextEvent(): Promise<Event> {
		if (this.eq.length > 0) return this.eq.shift()!;
		return new Promise((r) => this.eqWaiters.push(r));
	}
}

async function sleep(ms: number) {
	await new Promise((r) => setTimeout(r, ms));
}

// ── FauxModel：多步 sampling mock ─────────────────────────

class FauxModel {
	async *stream(prompt: Prompt): AsyncIterable<ResponseEvent> {
		const lastUser = [...prompt.input].reverse().find((i) => i.kind === "message" && i.role === "user");
		const question = lastUser?.kind === "message" ? lastUser.text : "";

		// 阶段 1：reasoning（对应 AgentReasoning delta）
		const think = "分析用户问题…";
		for (const ch of think) {
			await sleep(15);
			yield { type: "OutputTextDelta", delta: ch, phase: "reasoning" };
		}

		// 已有 tool 结果 → 第二轮 sampling 给出最终 assistant 消息
		const hasToolOutput = prompt.input.some((i) => i.kind === "function_output");
		if (hasToolOutput) {
			const answer = `已执行 read_file，结果：(stub) README.md 内容。`;
			for (const ch of answer) {
				await sleep(18);
				yield { type: "OutputTextDelta", delta: ch, phase: "assistant" };
			}
			yield {
				type: "OutputItemDone",
				item: { kind: "message", role: "assistant", text: answer },
			};
			yield { type: "Completed", responseId: "resp-after-tool" };
			return;
		}

		// stub：若用户问 "tool" 则首轮返回 function_call
		if (question.includes("tool")) {
			yield {
				type: "OutputItemDone",
				item: { kind: "function_call", name: "read_file", arguments: '{"path":"README.md"}' },
			};
			yield { type: "Completed", responseId: "resp-tool" };
			return;
		}

		// 阶段 2：assistant 正文
		const answer = `（${prompt.input.length} 条 history）回答：${question} → run_turn 循环完成。`;
		for (const ch of answer) {
			await sleep(18);
			yield { type: "OutputTextDelta", delta: ch, phase: "assistant" };
		}
		yield {
			type: "OutputItemDone",
			item: { kind: "message", role: "assistant", text: answer },
		};
		yield { type: "Completed", responseId: "resp-text" };
	}
}

function buildPrompt(history: ResponseItem[], tools: string[]): Prompt {
	return { input: history, tools };
}

// ── run_turn：核心 loop ───────────────────────────────────

async function runTurn(
	thread: CodexThread,
	ctx: TurnContext,
	userText: string,
): Promise<void> {
	const history: ResponseItem[] = [{ kind: "message", role: "user", text: userText }];
	const tools = ["read_file", "shell"];
	let samplingRound = 0;
	const maxRounds = 4;

	thread.emit({ id: ctx.subId, msg: { type: "TurnStarted", turnId: ctx.subId } });

	while (samplingRound < maxRounds) {
		samplingRound++;
		const prompt = buildPrompt(history, tools);
		let assistantText = "";
		let doneItem: ResponseItem | null = null;

		for await (const ev of new FauxModel().stream(prompt)) {
			if (ev.type === "OutputTextDelta") {
				// reasoning delta 也可映射为 AgentReasoning；此处统一为 AgentMessage 便于演示
				if (ev.phase === "assistant") {
					thread.emit({ id: ctx.subId, msg: { type: "AgentMessage", delta: ev.delta } });
					assistantText += ev.delta;
				} else {
					process.stdout.write(ev.delta); // reasoning 仅打印，不 emit
				}
			} else if (ev.type === "OutputItemDone") {
				doneItem = ev.item;
			} else if (ev.type === "Completed") {
				break;
			}
		}

		if (!doneItem) {
			thread.emit({ id: ctx.subId, msg: { type: "Error", message: "无 OutputItemDone" } });
			return;
		}

		if (doneItem.kind === "function_call") {
			// ── tool 分支（stub）────────────────────────────
			console.log(`\n  [round ${samplingRound}] function_call:`, doneItem.name, doneItem.arguments);
			history.push(doneItem);
			// 真实代码：ToolRouter 执行 → FunctionCallOutput
			const stubOutput = `{ "content": "(stub) 已读取 README.md" }`;
			history.push({
				kind: "function_output",
				callId: "call-1",
				output: stubOutput,
			});
			console.log("  [stub] tool 结果已 append，继续下一轮 sampling…");
			continue;
		}

		if (doneItem.kind === "message" && doneItem.role === "assistant") {
			history.push(doneItem);
			thread.emit({
				id: ctx.subId,
				msg: { type: "TurnComplete", text: assistantText || doneItem.text },
			});
			return;
		}
	}

	thread.emit({ id: ctx.subId, msg: { type: "Error", message: "超过 maxRounds" } });
}

// ── 演示 ──────────────────────────────────────────────────

async function drain(thread: CodexThread, subId: string) {
	for (;;) {
		const ev = await thread.nextEvent();
		const extra = "delta" in ev.msg ? ` "${ev.msg.delta}"` : "";
		console.log(" event:", ev.msg.type + extra);
		if (ev.id !== subId) continue;
		const t = ev.msg.type;
		if (t === "TurnComplete" || t === "Error" || t === "TurnAborted") break;
	}
}

async function main() {
	console.log("=== runTurn：纯文本 turn ===");
	const thread = new CodexThread("gpt-5-codex");
	const subId = "sub-turn-1";
	void runTurn(thread, { subId, model: thread.model }, "SQ/EQ 和 run_turn 什么关系？");
	console.log(" reasoning:", "");
	await drain(thread, subId);

	console.log("\n=== runTurn：触发 function_call stub ===");
	const thread2 = new CodexThread("gpt-5-codex");
	const subId2 = "sub-turn-2";
	void runTurn(thread2, { subId: subId2, model: thread2.model }, "请用 tool 读文件");
	await drain(thread2, subId2);
}

await main();
