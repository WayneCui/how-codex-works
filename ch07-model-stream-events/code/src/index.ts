/**
 * ch07 — 模型字节流到事件（教学版）
 * 对照：codex-rs/codex-api/src/sse/responses.rs process_responses_event
 *       codex-rs/codex-api/src/common.rs ResponseEvent
 *
 * 真源消费的是 HTTP SSE 字节流。教学版把一段手写的事件文本当作输入，
 * 只保留 turn 循环真正用到的几种事件。
 */

// --- ResponseEvent：turn 循环消费的形状 ---

type ResponseEvent =
	| { type: "created" }
	| { type: "output_text.delta"; delta: string }
	| {
			type: "output_item.done";
			item:
				| { kind: "message"; role: string; text: string }
				| { kind: "function_call"; name: string; arguments: string; call_id: string };
	  }
	| { type: "completed"; responseId: string; totalTokens: number };

// --- 一段手写的 provider 事件流（JSON 行，代替 SSE 字节） ---

const rawEvents: string[] = [
	JSON.stringify({ kind: "response.created", response: { id: "resp_1" } }),
	JSON.stringify({ kind: "response.output_text.delta", delta: "I'll check " }),
	JSON.stringify({ kind: "response.output_text.delta", delta: "the files." }),
	JSON.stringify({
		kind: "response.output_item.done",
		item: {
			type: "function_call",
			name: "shell",
			arguments: '{"cmd":"ls src"}',
			call_id: "call_1",
		},
	}),
	JSON.stringify({
		kind: "response.completed",
		response: { id: "resp_1", usage: { total_tokens: 812 } },
	}),
];

// --- process_responses_event：一条原始事件 → 一个 ResponseEvent 或 null ---
// 对应 responses.rs:327。没认出来的 kind 返回 null，让上层忽略。

function processResponsesEvent(raw: string): ResponseEvent | null {
	const event = JSON.parse(raw) as Record<string, unknown>;
	const kind = event.kind as string;

	switch (kind) {
		case "response.created":
			return { type: "created" };

		case "response.output_text.delta":
			if (typeof event.delta === "string") {
				return { type: "output_text.delta", delta: event.delta };
			}
			return null;

		case "response.output_item.done": {
			const item = event.item as Record<string, unknown> | undefined;
			if (!item) return null;
			if (item.type === "function_call") {
				return {
					type: "output_item.done",
					item: {
						kind: "function_call",
						name: item.name as string,
						arguments: item.arguments as string,
						call_id: item.call_id as string,
					},
				};
			}
			return null;
		}

		case "response.completed": {
			const resp = event.response as
				| { id?: string; usage?: { total_tokens?: number } }
				| undefined;
			if (!resp?.id) return null;
			return {
				type: "completed",
				responseId: resp.id,
				totalTokens: resp.usage?.total_tokens ?? 0,
			};
		}

		default:
			return null;
	}
}

// --- 演示：逐条喂进去，把文本 delta 拼起来 ---

console.log("=== 逐条事件 ===");
let assistantText = "";

for (const raw of rawEvents) {
	const event = processResponsesEvent(raw);
	if (!event) {
		console.log("  (ignored)");
		continue;
	}
	switch (event.type) {
		case "created":
			console.log("  created");
			break;
		case "output_text.delta":
			assistantText += event.delta;
			console.log(`  text delta: ${JSON.stringify(event.delta)}`);
			break;
		case "output_item.done":
			if (event.item.kind === "function_call") {
				console.log(
					`  tool call: ${event.item.name} ${event.item.arguments} (${event.item.call_id})`,
				);
			}
			break;
		case "completed":
			console.log(`  completed: ${event.responseId}, ${event.totalTokens} tokens`);
			break;
	}
}

console.log("\n=== 拼出的 assistant 文本 ===");
console.log(assistantText);
