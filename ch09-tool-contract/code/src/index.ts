/**
 * ch09 — ToolDefinition / ToolSpec / ToolRouter（教学版）
 * 对照：codex-rs/tools/src/tool_definition.rs, tool_spec.rs, tool_executor.rs
 *       codex-rs/core/src/tools/registry.rs, router.rs
 */

// --- ToolDefinition & ToolSpec（对照 tool_definition.rs / tool_spec.rs）---

type JsonSchema = {
	type: "object";
	properties: Record<string, { type: string; description?: string }>;
	required?: string[];
};

type ToolDefinition = {
	name: string;
	description: string;
	inputSchema: JsonSchema;
};

type ToolSpec = {
	type: "function";
	name: string;
	description: string;
	parameters: JsonSchema;
};

function toToolSpec(def: ToolDefinition): ToolSpec {
	return {
		type: "function",
		name: def.name,
		description: def.description,
		parameters: def.inputSchema,
	};
}

// --- Tool runtime ---

type ToolResult = {
	callId: string;
	toolName: string;
	output: string;
	isError: boolean;
};

type Tool = {
	definition: ToolDefinition;
	execute: (args: Record<string, unknown>) => string;
};

const ECHO_DEF: ToolDefinition = {
	name: "echo",
	description: "Echo a message back to the caller",
	inputSchema: {
		type: "object",
		properties: { message: { type: "string", description: "Text to echo" } },
		required: ["message"],
	},
};

const ADD_DEF: ToolDefinition = {
	name: "add",
	description: "Add two numbers",
	inputSchema: {
		type: "object",
		properties: {
			a: { type: "number" },
			b: { type: "number" },
		},
		required: ["a", "b"],
	},
};

const TOOL_IMPLS: Tool[] = [
	{
		definition: ECHO_DEF,
		execute: (args) => {
			const message = args.message;
			if (typeof message !== "string") throw new Error("message must be a string");
			return message;
		},
	},
	{
		definition: ADD_DEF,
		execute: (args) => {
			const a = Number(args.a);
			const b = Number(args.b);
			if (Number.isNaN(a) || Number.isNaN(b)) throw new Error("a and b must be numbers");
			return String(a + b);
		},
	},
];

// --- ToolRegistry（对照 registry.rs）---

class ToolRegistry {
	private tools = new Map<string, Tool>();

	constructor(tools: Tool[]) {
		for (const t of tools) this.tools.set(t.definition.name, t);
	}

	register(tool: Tool): void {
		this.tools.set(tool.definition.name, tool);
	}

	get(name: string): Tool | undefined {
		return this.tools.get(name);
	}

	listSpecs(): ToolSpec[] {
		return [...this.tools.values()].map((t) => toToolSpec(t.definition));
	}
}

// --- FunctionCall & Router（对照 router.rs）---

type FunctionCall = {
	type: "function_call";
	callId: string;
	name: string;
	arguments: Record<string, unknown>;
};

type TextBlock = { type: "text"; text: string };

type AssistantMessage = {
	role: "assistant";
	content: Array<TextBlock | FunctionCall>;
	stopReason: "stop" | "toolUse";
};

type ToolResultMessage = {
	role: "toolResult";
	callId: string;
	toolName: string;
	output: string;
	isError: boolean;
};

type UserMessage = { role: "user"; content: string };

type Message = UserMessage | AssistantMessage | ToolResultMessage;

class ToolRouter {
	constructor(private registry: ToolRegistry) {}

	modelVisibleSpecs(): ToolSpec[] {
		return this.registry.listSpecs();
	}

	dispatch(call: FunctionCall): ToolResult {
		const tool = this.registry.get(call.name);
		if (!tool) {
			return {
				callId: call.callId,
				toolName: call.name,
				output: `unknown tool: ${call.name}`,
				isError: true,
			};
		}
		try {
			const output = tool.execute(call.arguments);
			return { callId: call.callId, toolName: call.name, output, isError: false };
		} catch (e) {
			return {
				callId: call.callId,
				toolName: call.name,
				output: e instanceof Error ? e.message : String(e),
				isError: true,
			};
		}
	}
}

// --- Mock model（无 API key）---

function mockModelTurn(messages: Message[]): AssistantMessage {
	const hasToolResult = messages.some((m) => m.role === "toolResult");
	const lastUser = [...messages].reverse().find((m): m is UserMessage => m.role === "user");
	const prompt = lastUser?.content ?? "";

	if (!hasToolResult) {
		if (/echo/i.test(prompt)) {
			return {
				role: "assistant",
				content: [
					{
						type: "function_call",
						callId: "call_echo_1",
						name: "echo",
						arguments: { message: prompt.replace(/echo\s*/i, "").trim() || "hello" },
					},
				],
				stopReason: "toolUse",
			};
		}
		const addMatch = prompt.match(/(\d+)\s*\+\s*(\d+)/);
		if (addMatch) {
			return {
				role: "assistant",
				content: [
					{
						type: "function_call",
						callId: "call_add_1",
						name: "add",
						arguments: { a: Number(addMatch[1]), b: Number(addMatch[2]) },
					},
				],
				stopReason: "toolUse",
			};
		}
	}

	const lastResult = [...messages].reverse().find((m): m is ToolResultMessage => m.role === "toolResult");
	const value = lastResult?.output ?? "(none)";
	return {
		role: "assistant",
		content: [{ type: "text", text: `Tool returned: ${value}` }],
		stopReason: "stop",
	};
}

async function runToolLoop(
	router: ToolRouter,
	messages: Message[],
	maxSteps = 4,
): Promise<Message[]> {
	const ctx = [...messages];

	for (let step = 0; step < maxSteps; step++) {
		const assistant = mockModelTurn(ctx);
		ctx.push(assistant);
		console.log(`\n--- step ${step + 1}: stopReason=${assistant.stopReason} ---`);

		if (assistant.stopReason !== "toolUse") {
			for (const block of assistant.content) {
				if (block.type === "text") console.log("assistant:", block.text);
			}
			break;
		}

		for (const block of assistant.content) {
			if (block.type !== "function_call") continue;
			console.log(`function_call: ${block.name}(${JSON.stringify(block.arguments)})`);
			const result = router.dispatch(block);
			const msg: ToolResultMessage = {
				role: "toolResult",
				callId: result.callId,
				toolName: result.toolName,
				output: result.output,
				isError: result.isError,
			};
			ctx.push(msg);
			console.log(`tool_result: ${result.isError ? "ERROR" : "ok"} → ${result.output}`);
		}
	}

	return ctx;
}

// --- main ---

console.log("=== model-visible tool specs ===");
const registry = new ToolRegistry(TOOL_IMPLS);
const router = new ToolRouter(registry);
console.log(JSON.stringify(router.modelVisibleSpecs(), null, 2));

console.log("\n=== tool loop (add) ===");
await runToolLoop(router, [{ role: "user", content: "Please compute 19 + 23" }]);

console.log("\n=== tool loop (echo) ===");
await runToolLoop(router, [{ role: "user", content: "echo from codex teaching demo" }]);
