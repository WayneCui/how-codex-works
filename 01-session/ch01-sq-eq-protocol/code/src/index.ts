/**
 * ch01 — 最小 SQ/EQ 异步总线（教学版）
 * 对照：codex/codex-rs/protocol/src/protocol.rs
 */

// ── 简化协议类型 ──────────────────────────────────────────

type Op =
	| { type: "UserInput"; text: string }
	| { type: "Interrupt" };

type EventMsg =
	| { type: "TurnStarted"; turnId: string }
	| { type: "AgentMessage"; delta: string }
	| { type: "TurnComplete"; text: string }
	| { type: "Error"; message: string }
	| { type: "TurnAborted" };

type Submission = { id: string; op: Op };
type Event = { id: string; msg: EventMsg };

// ── SQ/EQ 双队列总线 ──────────────────────────────────────

class SqEqBus {
	private sq: Submission[] = [];
	private eq: Event[] = [];
	private sqWaiters: Array<(s: Submission) => void> = [];
	private eqWaiters: Array<(e: Event) => void> = [];

	submit(sub: Submission): void {
		const waiter = this.sqWaiters.shift();
		if (waiter) waiter(sub);
		else this.sq.push(sub);
	}

	async takeSubmission(): Promise<Submission> {
		if (this.sq.length > 0) return this.sq.shift()!;
		return new Promise((resolve) => this.sqWaiters.push(resolve));
	}

	emit(ev: Event): void {
		const waiter = this.eqWaiters.shift();
		if (waiter) waiter(ev);
		else this.eq.push(ev);
	}

	async nextEvent(): Promise<Event> {
		if (this.eq.length > 0) return this.eq.shift()!;
		return new Promise((resolve) => this.eqWaiters.push(resolve));
	}
}

function newId(): string {
	return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function sleep(ms: number) {
	await new Promise((r) => setTimeout(r, ms));
}

// ── 后台 Agent：消费 Submission，产出 Event ───────────────

async function runAgent(bus: SqEqBus, opts?: { failOn?: string }) {
	while (true) {
		const sub = await bus.takeSubmission();

		if (sub.op.type === "Interrupt") {
			bus.emit({ id: sub.id, msg: { type: "TurnAborted" } });
			continue;
		}

		const { text } = sub.op;
		bus.emit({ id: sub.id, msg: { type: "TurnStarted", turnId: sub.id } });

		if (opts?.failOn && text.includes(opts.failOn)) {
			// 失败走 Event，不 throw
			bus.emit({
				id: sub.id,
				msg: { type: "Error", message: `模拟上游错误：含 "${opts.failOn}"` },
			});
			continue;
		}

		const reply = `收到：${text}`;
		for (const ch of reply) {
			await sleep(25);
			bus.emit({ id: sub.id, msg: { type: "AgentMessage", delta: ch } });
		}
		bus.emit({ id: sub.id, msg: { type: "TurnComplete", text: reply } });
	}
}

// ── 客户端：submit + 消费 Event ───────────────────────────

async function consumeEvents(bus: SqEqBus, subId: string) {
	for (;;) {
		const ev = await bus.nextEvent();
		console.log("  event:", ev.msg.type, ev.id === subId ? "" : `(id=${ev.id})`, ev.msg);
		if (ev.id !== subId) continue;
		const t = ev.msg.type;
		if (t === "TurnComplete" || t === "Error" || t === "TurnAborted") break;
	}
}

async function demoOk() {
	console.log("=== demo: 正常 UserInput turn ===");
	const bus = new SqEqBus();
	void runAgent(bus);

	const id = newId();
	bus.submit({ id, op: { type: "UserInput", text: "你好 Codex" } });
	await consumeEvents(bus, id);
}

async function demoError() {
	console.log("\n=== demo: Error 事件（不 throw）===");
	const bus = new SqEqBus();
	void runAgent(bus, { failOn: "BOOM" });

	const id = newId();
	bus.submit({ id, op: { type: "UserInput", text: "触发 BOOM" } });

	try {
		await consumeEvents(bus, id);
		console.log("  iterator 正常结束，无 throw");
	} catch (e) {
		console.log("  意外 throw:", e);
	}
}

await demoOk();
await demoError();
