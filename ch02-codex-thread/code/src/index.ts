/**
 * ch02 — CodexThread 会话 façade（教学版）
 * 对照：codex/codex-rs/core/src/codex_thread.rs
 */

// ── 协议类型（与 ch01 一致，略扩展）────────────────────────

type Op =
	| { type: "UserInput"; text: string }
	| { type: "Interrupt" };

type EventMsg =
	| { type: "TurnStarted"; turnId: string }
	| { type: "AgentMessage"; delta: string }
	| { type: "TurnComplete"; text: string }
	| { type: "TurnAborted" }
	| { type: "Error"; message: string };

type Submission = { id: string; op: Op };
type Event = { id: string; msg: EventMsg };

export type ThreadSettingsSnapshot = {
	model: string;
	approvalPolicy: "never" | "on-request" | "untrusted";
};

// ── SQ/EQ 总线 ────────────────────────────────────────────

class SqEqBus {
	private sq: Submission[] = [];
	private eq: Event[] = [];
	private sqWaiters: Array<(s: Submission) => void> = [];
	private eqWaiters: Array<(e: Event) => void> = [];

	submit(sub: Submission): void {
		const w = this.sqWaiters.shift();
		if (w) w(sub);
		else this.sq.push(sub);
	}

	async takeSubmission(): Promise<Submission> {
		if (this.sq.length > 0) return this.sq.shift()!;
		return new Promise((r) => this.sqWaiters.push(r));
	}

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

function newId(): string {
	return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function sleep(ms: number) {
	await new Promise((r) => setTimeout(r, ms));
}

// ── CodexThread：对外 API ─────────────────────────────────

class CodexThread {
	private activeSubId: string | null = null;
	private abortRequested = false;

	constructor(
		private bus: SqEqBus,
		private settingsSnapshot: ThreadSettingsSnapshot,
	) {}

	settings(): ThreadSettingsSnapshot {
		return { ...this.settingsSnapshot };
	}

	/** 对应 CodexThread::submit */
	submit(op: Op): string {
		const id = newId();
		this.bus.submit({ id, op });
		return id;
	}

	/** 对应 CodexThread::next_event */
	nextEvent(): Promise<Event> {
		return this.bus.nextEvent();
	}

	/** Interrupt 须能打断进行中的 turn，不可等 UserInput 跑完再处理 */
	handleInterrupt(): void {
		if (this.activeSubId) {
			this.abortRequested = true;
			this.bus.emit({ id: this.activeSubId, msg: { type: "TurnAborted" } });
			this.activeSubId = null;
		}
	}

	/** 内部：Session loop 调用，处理 UserInput turn */
	async handleUserInput(sub: Submission): Promise<void> {
		if (sub.op.type !== "UserInput") return;

		const { text } = sub.op;
		this.activeSubId = sub.id;
		this.abortRequested = false;

		this.bus.emit({ id: sub.id, msg: { type: "TurnStarted", turnId: sub.id } });

		const reply = `[${this.settingsSnapshot.model}] ${text}`;
		for (const ch of reply) {
			if (this.abortRequested) return;
			await sleep(30);
			this.bus.emit({ id: sub.id, msg: { type: "AgentMessage", delta: ch } });
		}

		if (!this.abortRequested) {
			this.bus.emit({ id: sub.id, msg: { type: "TurnComplete", text: reply } });
		}
		this.activeSubId = null;
	}
}

// ── Session 后台 loop ─────────────────────────────────────

async function runSessionLoop(thread: CodexThread, bus: SqEqBus) {
	while (true) {
		const sub = await bus.takeSubmission();
		if (sub.op.type === "Interrupt") {
			thread.handleInterrupt();
			continue;
		}
		// 不 await turn：Interrupt 可插队设置 abortRequested
		void thread.handleUserInput(sub);
	}
}

// ── 演示 ──────────────────────────────────────────────────

async function drainUntilDone(thread: CodexThread, subId: string) {
	for (;;) {
		const ev = await thread.nextEvent();
		console.log(" ", ev.msg.type, JSON.stringify(ev.msg));
		if (ev.id !== subId) continue;
		const t = ev.msg.type;
		if (t === "TurnComplete" || t === "TurnAborted" || t === "Error") break;
	}
}

async function main() {
	console.log("=== CodexThread settings ===");
	const bus = new SqEqBus();
	const thread = new CodexThread(bus, {
		model: "gpt-5-codex",
		approvalPolicy: "on-request",
	});
	void runSessionLoop(thread, bus);

	console.log("settings:", thread.settings());

	console.log("\n=== submit UserInput ===");
	const subId = thread.submit({ type: "UserInput", text: "解释 SQ/EQ" });
	await drainUntilDone(thread, subId);

	console.log("\n=== UserInput + 中途 Interrupt ===");
	const subId2 = thread.submit({ type: "UserInput", text: "长回答…" });
	// 等几个 delta 后中断
	setTimeout(() => {
		console.log(" >> submit Interrupt");
		thread.submit({ type: "Interrupt" });
	}, 80);
	await drainUntilDone(thread, subId2);
}

await main();
