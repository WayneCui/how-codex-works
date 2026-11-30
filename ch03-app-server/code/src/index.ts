/**
 * ch03 — app server 接缝（教学版）
 * 对照：codex-rs/app-server-protocol/src/protocol/common.rs ClientRequest/ServerNotification
 *       codex-rs/exec/src/lib.rs InProcessAppServerClient / handle_server_request
 */

// --- 协议类型（教学形状） ---

type ClientRequest =
	| { method: "turn/start"; id: number; params: { prompt: string } }
	| { method: "turn/interrupt"; id: number; params: { turn_id: string } };

type ServerRequest = {
	id: number;
	method: "CommandExecutionRequestApproval";
	params: { cmd: string };
};

type ServerNotification =
	| { method: "turn/started"; params: { turn_id: string } }
	| { method: "item/started"; params: { item: string } }
	| { method: "agent_message/delta"; params: { delta: string } }
	| { method: "turn/completed"; params: { turn_id: string } };

// --- 信箱 ---

type Mailbox<T> = {
	push(item: T): void;
	take(): Promise<T>;
};

function makeMailbox<T>(): Mailbox<T> {
	// 信已到、还没人取。push 时没有等待者，消息进这里。
	const queue: T[] = [];
	// 人已在等、信还没到。take 时箱子是空的，把这次调用的 resolve 登记在这里。
	const waiters: ((item: T) => void)[] = [];
	return {
		push(item) {
			const waiter = waiters.shift();
			// 有人等着就当场交给他，不进 queue。任一时刻只有一头有货。
			if (waiter) waiter(item);
			else queue.push(item);
		},
		take() {
			const item = queue.shift();
			if (item !== undefined) return Promise.resolve(item);
			// 空箱：这条 Promise 停住，直到下一次 push 调用对应的 resolve。
			return new Promise((resolve) => waiters.push(resolve));
		},
	};
}

// --- server：收到 turn/start 就演一段 ---

const toServer = makeMailbox<ClientRequest>();
const toClient = makeMailbox<ServerNotification | ServerRequest>();
const toServerApproval = makeMailbox<{ id: number; approved: boolean }>();

async function fakeServer(): Promise<void> {
	for (;;) {
		const req = await toServer.take();

		if (req.method === "turn/start") {
			const turnId = "turn_1";
			console.log(`  [server] got turn/start, prompt=${JSON.stringify(req.params.prompt)}`);

			toClient.push({ method: "turn/started", params: { turn_id: turnId } });
			toClient.push({ method: "item/started", params: { item: "message" } });
			toClient.push({ method: "agent_message/delta", params: { delta: "Let me run " } });

			// 需要一次审批
			const approvalId = 100;
			toClient.push({
				id: approvalId,
				method: "CommandExecutionRequestApproval",
				params: { cmd: "ls src" },
			});
			const answer = await toServerApproval.take();
			console.log(`  [server] approval ${answer.id}: approved=${answer.approved}`);

			toClient.push({ method: "agent_message/delta", params: { delta: "ls src." } });
			toClient.push({ method: "turn/completed", params: { turn_id: turnId } });
		} else if (req.method === "turn/interrupt") {
			console.log(`  [server] got turn/interrupt for ${req.params.turn_id}`);
		}
	}
}

// --- client：发请求、收通知、答审批 ---

async function fakeClient(): Promise<void> {
	let reqId = 0;

	toServer.push({ method: "turn/start", id: ++reqId, params: { prompt: "list src" } });

	let deltas = "";
	for (;;) {
		const msg = await toClient.take();

		if ("method" in msg && msg.method === "agent_message/delta") {
			deltas += msg.params.delta;
			console.log(`  [client] delta: ${JSON.stringify(msg.params.delta)}`);
			continue;
		}
		if (msg.method === "turn/completed") {
			console.log(`  [client] turn completed, full text: ${JSON.stringify(deltas)}`);
			break;
		}
		if (msg.method === "CommandExecutionRequestApproval") {
			console.log(`  [client] approval request: ${msg.params.cmd}`);
			toServerApproval.push({ id: msg.id, approved: true });
			continue;
		}
		console.log(`  [client] ${msg.method}`);
	}

	toServer.push({ method: "turn/interrupt", id: ++reqId, params: { turn_id: "turn_1" } });

	// 给 server 一个机会处理 interrupt
	await new Promise((resolve) => setTimeout(resolve, 10));
}

// --- 演示 ---

console.log("=== turn 生命周期 ===");
const serverTask = fakeServer();
await fakeClient();
await Promise.race([serverTask, new Promise((resolve) => setTimeout(resolve, 50))]);
