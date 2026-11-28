/**
 * ch17 — 重试与错误恢复（教学版）
 * 对照：codex-rs/core/src/responses_retry.rs handle_retryable_response_stream_error
 *       codex-rs/core/src/session/turn.rs run_sampling_request 的 max_retries 循环
 */

// --- 错误分类 ---

type ApiError =
	| { kind: "Stream"; message: string }
	| { kind: "ContextWindowExceeded" }
	| { kind: "UsageLimitReached" }
	| { kind: "Fatal"; message: string };

function isRetryable(err: ApiError): boolean {
	return err.kind === "Stream";
}

// --- faux provider：前两次失败，第三次成功 ---

let attempt = 0;

async function fauxStreamRequest(): Promise<
	{ ok: true; events: string[] } | { ok: false; error: ApiError }
> {
	attempt += 1;
	if (attempt <= 2) {
		return { ok: false, error: { kind: "Stream", message: `connection reset (attempt ${attempt})` } };
	}
	return {
		ok: true,
		events: ["text: hello", "text: world", "completed"],
	};
}

// --- run_sampling_request 的教学形状 ---
// 对应 turn.rs 的 max_retries 循环。真源里还会通知前端"正在重连"。

const streamMaxRetries = 3;

async function runSamplingRequest(): Promise<string[]> {
	for (let retry = 0; retry <= streamMaxRetries; retry++) {
		const result = await fauxStreamRequest();

		if (result.ok) {
			return result.events;
		}

		const err = result.error;

		if (err.kind === "ContextWindowExceeded") {
			throw new Error("context window exceeded");
		}
		if (err.kind === "UsageLimitReached") {
			throw new Error("usage limit reached");
		}
		if (!isRetryable(err)) {
			throw new Error(`fatal: ${err.kind}`);
		}
		if (retry === streamMaxRetries) {
			throw new Error(`stream retries exhausted: ${err.message}`);
		}

		// 教学版：固定 backoff。真源里是指数 + jitter。
		const delayMs = 100 * (retry + 1);
		console.log(`  retry ${retry + 1}/${streamMaxRetries} after ${delayMs}ms: ${err.message}`);
		await new Promise((resolve) => setTimeout(resolve, delayMs));
	}
	throw new Error("unreachable");
}

// --- 演示 ---

console.log("=== 场景 1：重试后成功 ===");
try {
	const events = await runSamplingRequest();
	console.log(`  got ${events.length} events: ${events.join(", ")}`);
} catch (e) {
	console.log(`  failed: ${(e as Error).message}`);
}

console.log("\n=== 场景 2：ContextWindowExceeded 直接放弃 ===");
attempt = 0;
async function* failingWithCwe(): AsyncGenerator<
	{ ok: true; events: string[] } | { ok: false; error: ApiError }
> {
	yield { ok: false, error: { kind: "ContextWindowExceeded" } };
}
try {
	for await (const r of failingWithCwe()) {
		if (!r.ok && r.error.kind === "ContextWindowExceeded") {
			throw new Error("context window exceeded");
		}
	}
} catch (e) {
	console.log(`  failed immediately: ${(e as Error).message}`);
}

console.log("\n=== 场景 3：重试次数用完 ===");
attempt = 0;
const originalMax = streamMaxRetries;
async function alwaysFail(): Promise<
	{ ok: true; events: string[] } | { ok: false; error: ApiError }
> {
	return { ok: false, error: { kind: "Stream", message: "always fails" } };
}
for (let retry = 0; retry <= originalMax; retry++) {
	const result = await alwaysFail();
	if (result.ok) break;
	if (retry === originalMax) {
		console.log(`  exhausted after ${retry + 1} attempts: ${result.error.message}`);
	} else {
		console.log(`  retry ${retry + 1}/${originalMax}`);
	}
}
