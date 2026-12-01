/**
 * ch04 — FauxModel 与 ResponseEvent 流（教学版）
 * 对照：codex/codex-rs/core/src/client_common.rs
 *       codex/codex-rs/codex-api/src/common.rs
 */

// ── Responses API 风格事件（简化）──────────────────────────

export type ResponseEvent =
	| { type: "Created" }
	| { type: "OutputTextDelta"; delta: string }
	| { type: "OutputItemDone"; item: { role: "assistant"; text: string } }
	| { type: "Completed"; responseId: string }
	| { type: "ToolCallInputDelta"; callId: string; delta: string };

export type Prompt = {
	input: Array<{ role: "user" | "assistant"; text: string }>;
};

// ── 协议 EventMsg（映射目标）──────────────────────────────

type EventMsg =
	| { type: "TurnStarted"; turnId: string }
	| { type: "AgentMessage"; delta: string }
	| { type: "TurnComplete"; text: string };

type Event = { id: string; msg: EventMsg };

async function sleep(ms: number) {
	await new Promise((r) => setTimeout(r, ms));
}

// ── FauxModel：mock 流式 Responses ─────────────────────────

class FauxModel {
	async *stream(prompt: Prompt): AsyncIterable<ResponseEvent> {
		const userText = prompt.input.filter((i) => i.role === "user").at(-1)?.text ?? "";
		yield { type: "Created" };
		await sleep(20);

		// 模拟 reasoning summary（真实协议有 ReasoningSummaryDelta）
		const reasoning = "（思考中…）";
		for (const ch of reasoning) {
			await sleep(15);
			yield { type: "OutputTextDelta", delta: ch };
		}

		const answer = `关于「${userText}」：Codex 用 ResponseStream 把 provider 事件规范化。`;
		let full = "";
		for (const ch of answer) {
			await sleep(20);
			full += ch;
			yield { type: "OutputTextDelta", delta: ch };
		}

		yield { type: "OutputItemDone", item: { role: "assistant", text: full } };
		yield { type: "Completed", responseId: `resp-${Date.now()}` };
	}
}

// ── 映射：ResponseEvent → EventMsg ─────────────────────────

async function* mapResponseStreamToEvents(
	subId: string,
	stream: AsyncIterable<ResponseEvent>,
): AsyncIterable<Event> {
	yield { id: subId, msg: { type: "TurnStarted", turnId: subId } };

	let finalText = "";

	for await (const ev of stream) {
		switch (ev.type) {
			case "OutputTextDelta":
				yield { id: subId, msg: { type: "AgentMessage", delta: ev.delta } };
				break;
			case "OutputItemDone":
				finalText = ev.item.text;
				break;
			case "Completed":
				yield { id: subId, msg: { type: "TurnComplete", text: finalText } };
				break;
			case "Created":
			case "ToolCallInputDelta":
				break;
		}
	}
}

// ── 演示 ──────────────────────────────────────────────────

async function main() {
	console.log("=== FauxModel.stream → ResponseEvent ===");
	const model = new FauxModel();
	const prompt: Prompt = { input: [{ role: "user", text: "ResponseStream 是什么？" }] };

	for await (const ev of model.stream(prompt)) {
		console.log(" response:", ev.type, "delta" in ev ? ev.delta : "");
	}

	console.log("\n=== 映射为 EventMsg ===");
	const subId = "sub-demo-1";
	for await (const ev of mapResponseStreamToEvents(
		subId,
		model.stream(prompt),
	)) {
		console.log(" event:", ev.msg.type, "delta" in ev.msg ? ev.msg.delta : ev.msg);
	}
}

await main();
