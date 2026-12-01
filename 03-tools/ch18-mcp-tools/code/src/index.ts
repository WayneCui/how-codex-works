/**
 * ch18 — MCP 工具接入（教学版）
 * 对照：codex-rs/core/src/tools/handlers/mcp.rs McpHandler
 *       codex-rs/core/src/tools/router.rs ToolRouter::build_tool_call
 *       codex-rs/core/src/session/turn.rs built_tools 合并 mcp_tools
 */

// --- 模型可见条目（简化） ---

type ResponseItem =
	| { type: "message"; role: "user" | "assistant"; text: string }
	| { type: "function_call"; name: string; arguments: string; call_id: string }
	| { type: "function_call_output"; call_id: string; output: string };

// --- 工具 spec ---

type ToolSpec = {
	name: string;
	description: string;
	parameters: Record<string, unknown>;
};

// --- 工具实现签名 ---

type ToolImpl = (args: Record<string, unknown>) => string;

// --- MCP 命名规则 ---
// 真源：ensure_mcp_prefix + join_tool_name(namespace, name, "__")

function joinToolName(namespace: string, name: string): string {
	return `mcp__${namespace}__${name}`;
}

// --- faux MCP server ---

type McpServerConfig = {
	namespace: string;
	tools: { name: string; description: string; impl: ToolImpl }[];
};

const mcpServers: McpServerConfig[] = [
	{
		namespace: "filesystem",
		tools: [
			{
				name: "read_file",
				description: "Read a file",
				impl: (args) => `contents of ${args.path}`,
			},
			{
				name: "write_file",
				description: "Write a file",
				impl: (args) => `wrote ${args.path}`,
			},
		],
	},
];

// --- ToolRegistry：内置 + MCP 混在一起 ---

class ToolRegistry {
	private impls = new Map<string, ToolImpl>();
	private specs: ToolSpec[] = [];

	register(spec: ToolSpec, impl: ToolImpl): void {
		this.impls.set(spec.name, impl);
		this.specs.push(spec);
	}

	dispatch(name: string, args: Record<string, unknown>): string {
		const impl = this.impls.get(name);
		if (!impl) return `unknown tool: ${name}`;
		return impl(args);
	}

	modelVisibleSpecs(): ToolSpec[] {
		return this.specs;
	}
}

const registry = new ToolRegistry();

// 内置工具
registry.register(
	{
		name: "shell",
		description: "Run a shell command",
		parameters: { type: "object", properties: { cmd: { type: "string" } } },
	},
	(args) => `ran: ${args.cmd}`,
);

// MCP 工具
for (const server of mcpServers) {
	for (const tool of server.tools) {
		registry.register(
			{
				name: joinToolName(server.namespace, tool.name),
				description: tool.description,
				parameters: { type: "object" },
			},
			tool.impl,
		);
	}
}

// --- handle_output_item_done：MCP 和内置走同一条路 ---

function handleOutputItemDone(history: ResponseItem[], item: ResponseItem): boolean {
	if (item.type !== "function_call") return false;

	history.push(item);
	const output = registry.dispatch(
		item.name,
		JSON.parse(item.arguments) as Record<string, unknown>,
	);
	history.push({ type: "function_call_output", call_id: item.call_id, output });
	return true;
}

// --- 演示 ---

const history: ResponseItem[] = [];

console.log("=== 模型可见的工具 ===");
for (const spec of registry.modelVisibleSpecs()) {
	console.log(`  ${spec.name}: ${spec.description}`);
}

console.log("\n=== 调用内置 shell ===");
handleOutputItemDone(history, {
	type: "function_call",
	name: "shell",
	arguments: '{"cmd":"ls"}',
	call_id: "c1",
});

console.log("=== 调用 MCP filesystem__read_file ===");
handleOutputItemDone(history, {
	type: "function_call",
	name: "mcp__filesystem__read_file",
	arguments: '{"path":"/etc/hosts"}',
	call_id: "c2",
});

console.log("\n=== 历史 ===");
for (const item of history) {
	if (item.type === "function_call") console.log(`  call ${item.name} (${item.call_id})`);
	else if (item.type === "function_call_output") console.log(`  output (${item.call_id}): ${item.output}`);
}
