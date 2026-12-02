/**
 * ch18 — MCP 工具接入（教学版，对照 rust-v0.146.0）
 * 对照：codex-mcp/src/runtime.rs McpRuntime::publish
 *       codex-mcp/src/binding.rs McpBinding::tools
 *       core/src/session/turn.rs built_tools
 *       core/src/mcp_tool_call.rs handle_mcp_tool_call
 */

type ResponseItem =
	| { type: "function_call"; name: string; arguments: string; call_id: string }
	| { type: "function_call_output"; call_id: string; output: string };

type ToolImpl = (args: Record<string, unknown>) => string;

type McpTool = {
	name: string;
	description: string;
	impl: ToolImpl;
};

type Approval = "allow" | "prompt";

type ServerSpec = {
	namespace: string;
	approval: Approval;
	tools: McpTool[];
};

const MCP_PREFIX = "mcp__";

function joinToolName(namespace: string, name: string): string {
	const joined = `${namespace}__${name}`;
	return joined.startsWith(MCP_PREFIX) ? joined : `${MCP_PREFIX}${joined}`;
}

type CatalogEntry = {
	qualifiedName: string;
	description: string;
	namespace: string;
	approval: Approval;
	impl: ToolImpl;
};

/** 一次 publish 冻结的目录。已经发出的绑定不跟着后一次刷新变。 */
class McpBinding {
	constructor(readonly entries: CatalogEntry[]) {}

	tools(): CatalogEntry[] {
		return this.entries;
	}

	prepare(name: string): CatalogEntry | undefined {
		return this.entries.find((entry) => entry.qualifiedName === name);
	}
}

class McpRuntime {
	private published: McpBinding = new McpBinding([]);
	private dirty = false;

	publish(servers: ServerSpec[]): McpBinding {
		const entries = servers.flatMap((server) =>
			server.tools.map((tool) => ({
				qualifiedName: joinToolName(server.namespace, tool.name),
				description: tool.description,
				namespace: server.namespace,
				approval: server.approval,
				impl: tool.impl,
			})),
		);
		this.published = new McpBinding(entries);
		this.dirty = false;
		return this.published;
	}

	current(): McpBinding {
		return this.published;
	}

	markDirty(): void {
		this.dirty = true;
	}

	refreshIfDirty(servers: ServerSpec[]): McpBinding {
		if (!this.dirty) return this.published;
		return this.publish(servers);
	}
}

type DispatchResult = { output: string; ran: boolean };

function handleMcpCall(binding: McpBinding, name: string, args: Record<string, unknown>): DispatchResult {
	const entry = binding.prepare(name);
	if (!entry) return { output: `unknown tool: ${name}`, ran: false };
	if (entry.approval === "prompt") {
		return { output: `declined by approval policy for ${entry.namespace}`, ran: false };
	}
	return { output: entry.impl(args), ran: true };
}

function handleShell(args: Record<string, unknown>): DispatchResult {
	return { output: `ran: ${args.cmd}`, ran: true };
}

function recordCall(
	history: ResponseItem[],
	name: string,
	args: Record<string, unknown>,
	callId: string,
	run: () => DispatchResult,
): void {
	history.push({
		type: "function_call",
		name,
		arguments: JSON.stringify(args),
		call_id: callId,
	});
	const result = run();
	history.push({ type: "function_call_output", call_id: callId, output: result.output });
}

const filesystem: ServerSpec = {
	namespace: "filesystem",
	approval: "allow",
	tools: [
		{
			name: "read_file",
			description: "Read a file",
			impl: (args) => `contents of ${args.path}`,
		},
	],
};

const notes: ServerSpec = {
	namespace: "notes",
	approval: "prompt",
	tools: [
		{
			name: "write_note",
			description: "Write a note",
			impl: (args) => `wrote ${args.text}`,
		},
	],
};

const runtime = new McpRuntime();

console.log("=== 发布前，采样看不见 MCP 工具 ===");
console.log(runtime.current().tools().map((tool) => tool.qualifiedName));

const first = runtime.publish([filesystem]);
console.log("\n=== 第一次发布后的冻结目录 ===");
for (const tool of first.tools()) {
	console.log(`  ${tool.qualifiedName} (${tool.approval})`);
}

runtime.markDirty();
const stillFirst = runtime.current();
console.log("\n=== 标脏但还没刷新，当前绑定不变 ===");
console.log(stillFirst === first, stillFirst.tools().map((tool) => tool.qualifiedName));

const second = runtime.refreshIfDirty([filesystem, notes]);
console.log("\n=== 刷新后是新目录；旧绑定仍是旧目录 ===");
console.log("new", second.tools().map((tool) => tool.qualifiedName));
console.log("old", first.tools().map((tool) => tool.qualifiedName));

const history: ResponseItem[] = [];

console.log("\n=== 内置 shell ===");
recordCall(history, "shell", { cmd: "ls" }, "c1", () => handleShell({ cmd: "ls" }));

console.log("=== 放行的 MCP 读文件 ===");
recordCall(history, "mcp__filesystem__read_file", { path: "/etc/hosts" }, "c2", () =>
	handleMcpCall(second, "mcp__filesystem__read_file", { path: "/etc/hosts" }),
);

console.log("=== 需要审批的 MCP 写笔记：不执行 ===");
recordCall(history, "mcp__notes__write_note", { text: "hi" }, "c3", () =>
	handleMcpCall(second, "mcp__notes__write_note", { text: "hi" }),
);

console.log("=== 旧绑定看不到刷新后才出现的工具 ===");
recordCall(history, "mcp__notes__write_note", { text: "hi" }, "c4", () =>
	handleMcpCall(first, "mcp__notes__write_note", { text: "hi" }),
);

console.log("\n=== 历史 ===");
for (const item of history) {
	if (item.type === "function_call") console.log(`  call ${item.name} (${item.call_id})`);
	else console.log(`  output (${item.call_id}): ${item.output}`);
}
