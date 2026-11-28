/**
 * ch15 — 工具结果回注（教学版）
 * 对照：codex-rs/core/src/stream_events_utils.rs handle_output_item_done
 *       codex-rs/core/src/session/turn.rs needs_follow_up 外层循环
 */

// --- 模型可见条目 ---

type ResponseItem =
	| { type: "message"; role: "user" | "assistant"; text: string }
	| { type: "function_call"; name: string; arguments: string; call_id: string }
	| { type: "function_call_output"; call_id: string; output: string };

// --- 一次采样返回什么 ---

type SamplingResult = {
	items: ResponseItem[];
	needsFollowUp: boolean;
};

// --- 一个很小的工具表 ---

const toolImpls: Record<string, (args: Record<string, unknown>) => string> = {
	shell: (args) => {
		if (args.cmd === "ls src") return "index.ts\nutils.ts";
		return "(empty)";
	},
};

// --- handle_output_item_done 的教学形状 ---
// 真源里这一步把 function_call 交给 router 执行，把 output 写成
// function_call_output 进历史，并把 needs_follow_up 置真。

function handleOutputItemDone(
	history: ResponseItem[],
	item: ResponseItem,
): { needsFollowUp: boolean } {
	if (item.type !== "function_call") {
		return { needsFollowUp: false };
	}

	history.push(item);

	const impl = toolImpls[item.name];
	const output = impl
		? impl(JSON.parse(item.arguments) as Record<string, unknown>)
		: `unknown tool: ${item.name}`;

	history.push({
		type: "function_call_output",
		call_id: item.call_id,
		output,
	});

	return { needsFollowUp: true };
}

// --- faux 模型：第一轮发工具调用，第二轮看到 output 后收尾 ---

let sampleCount = 0;

function fauxModelSample(history: ResponseItem[]): SamplingResult {
	sampleCount += 1;

	const sawToolOutput = history.some((i) => i.type === "function_call_output");

	if (!sawToolOutput) {
		return {
			items: [
				{ type: "message", role: "assistant", text: "Let me check." },
				{
					type: "function_call",
					name: "shell",
					arguments: '{"cmd":"ls src"}',
					call_id: "call_1",
				},
			],
			needsFollowUp: true,
		};
	}

	const output = history.find((i) => i.type === "function_call_output") as
		| Extract<ResponseItem, { type: "function_call_output" }>
		| undefined;

	return {
		items: [
			{
				type: "message",
				role: "assistant",
				text: `src contains: ${output?.output.replace("\n", ", ")}`,
			},
		],
		needsFollowUp: false,
	};
}

// --- run_turn 的教学形状 ---

function runTurn(history: ResponseItem[], userText: string): void {
	history.push({ type: "message", role: "user", text: userText });

	for (;;) {
		const result = fauxModelSample(history);
		console.log(`\n-- sample #${sampleCount} --`);

		let followUp = result.needsFollowUp;
		for (const item of result.items) {
			if (item.type === "message") {
				console.log(`  ${item.role}: ${item.text}`);
				history.push(item);
				followUp = false;
			} else if (item.type === "function_call") {
				console.log(`  tool call: ${item.name} ${item.arguments}`);
				const { needsFollowUp } = handleOutputItemDone(history, item);
				followUp = needsFollowUp;
			}
		}

		if (!followUp) break;
	}
}

// --- 演示 ---

const history: ResponseItem[] = [];
runTurn(history, "list files in src/");

console.log("\n=== 最终历史 ===");
for (const item of history) {
	if (item.type === "message") console.log(`  ${item.role}: ${item.text}`);
	else if (item.type === "function_call") console.log(`  call ${item.name} (${item.call_id})`);
	else console.log(`  output (${item.call_id}): ${item.output.replace("\n", " | ")}`);
}
