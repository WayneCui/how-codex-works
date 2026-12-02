# 第 9 章 工具契约：ToolDefinition / ToolSpec / ToolRouter

## 本章目标

理解 Codex 如何把「模型可见的工具描述」与「本地可执行实现」绑在一起：工具具备 `name`、`description`、JSON Schema 参数与 `execute(args)`；注册表把名字映射到运行时；模型返回 `function_call` 后由 `ToolRouter` 分发，再把 `tool_result` 喂回对话。

## 问题动机

若工具只有「能跑的函数」而没有结构化契约，模型无法可靠地选择参数；若只有 JSON Schema 而没有统一路由，每个 handler 都要自己解析 `function_call`。Codex 在 `codex-tools` 层定义 **ToolDefinition → ToolSpec** 的序列化形态，在 `core/src/tools/` 层用 **Registry + Router** 把 Responses API 的 function call 落到具体 runtime。

## 核心概念讲解

### ToolDefinition 与 ToolSpec

- **ToolDefinition**（`tool_definition.rs`）：Rust 侧的元数据容器——`name`、`description`、`input_schema`、`output_schema`、是否延迟加载。
- **ToolSpec**（`tool_spec.rs`）：发给模型的 JSON 形态，例如 `type: "function"` 的 Responses API tool；还可包含 namespace、web_search 等变体。
- 教学版用 TypeScript 的 `ToolDefinition` + `toToolSpec()` 模拟这一层转换。

### ToolExecutor 与 Registry

- **ToolExecutor** trait（`tool_executor.rs`）：每个工具 runtime 必须提供 `tool_name()`、`spec()`、`handle(invocation)`。
- **ToolRegistry**（`core/src/tools/registry.rs`）：`HashMap<ToolName, Arc<dyn CoreToolRuntime>>`，负责 hooks、telemetry、并行策略等 orchestration 之前的「名字 → 实现」查找。
- 教学版 `ToolRegistry` 简化为 `Map<string, Tool>`，只保留注册与查找。

### ToolRouter 与 function_call 循环

1. 会话启动时，Router 收集 `model_visible_specs` 发给模型。
2. 模型响应中出现 `function_call`（教学版称 `FunctionCall`）。
3. Router 按 `name` 查 Registry，调用 `execute(args)`。
4. 把结果包装为 `ToolResult`，追加到 messages，进入下一轮。

```
model ← tool specs
  ↓ function_call { name, arguments }
ToolRouter.dispatch
  ↓
Registry.lookup(name).execute(args)
  ↓ tool_result
model ← 继续推理
```

### 教学工具：`echo` 与 `add`

- `echo`：原样返回 `message` 字符串，演示单字段 schema。
- `add`：两数相加，演示数值参数与错误处理。

Mock 模型：若用户消息含 `"echo"` 或 `"add"`，第一轮返回对应 `function_call`；见到 `toolResult` 后返回最终文本。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/tools/src/tool_definition.rs:7](../../../../codex/codex-rs/tools/src/tool_definition.rs#L7) | [codex/codex-rs/tools/src/tool_definition.rs:13](../../../../codex/codex-rs/tools/src/tool_definition.rs#L13) | `ToolDefinition`：名字、描述、输入 schema。`defer_loading` 今天不读 |
| [codex/codex-rs/tools/src/tool_spec.rs:19](../../../../codex/codex-rs/tools/src/tool_spec.rs#L19) | [codex/codex-rs/tools/src/tool_spec.rs:29](../../../../codex/codex-rs/tools/src/tool_spec.rs#L29) | `ToolSpec`：`Function`、`Namespace`、`ToolSearch`。后面的 `WebSearch` 今天不读 |
| [codex/codex-rs/tools/src/tool_executor.rs:15](../../../../codex/codex-rs/tools/src/tool_executor.rs#L15) | [codex/codex-rs/tools/src/tool_executor.rs:20](../../../../codex/codex-rs/tools/src/tool_executor.rs#L20) | `ToolExposure::Direct`：一开始就放进模型可见列表 |
| [codex/codex-rs/tools/src/tool_executor.rs:49](../../../../codex/codex-rs/tools/src/tool_executor.rs#L49) | [codex/codex-rs/tools/src/tool_executor.rs:53](../../../../codex/codex-rs/tools/src/tool_executor.rs#L53) | `ToolExecutor`：`tool_name` 和 `spec` |
| [codex/codex-rs/core/src/tools/registry.rs:326](../../../../codex/codex-rs/core/src/tools/registry.rs#L326) | [codex/codex-rs/core/src/tools/registry.rs:333](../../../../codex/codex-rs/core/src/tools/registry.rs#L333) | `ToolRegistry`：名字到 runtime 的表 |
| [codex/codex-rs/core/src/tools/router.rs:38](../../../../codex/codex-rs/core/src/tools/router.rs#L38) | [codex/codex-rs/core/src/tools/router.rs:41](../../../../codex/codex-rs/core/src/tools/router.rs#L41) | `ToolRouter`：registry 加上模型可见的 specs |
| [codex/codex-rs/core/src/tools/router.rs:128](../../../../codex/codex-rs/core/src/tools/router.rs#L128) | [codex/codex-rs/core/src/tools/router.rs:143](../../../../codex/codex-rs/core/src/tools/router.rs#L143) | `build_tool_call` 把 `FunctionCall` 收成一次 `ToolCall`。`ToolSearchCall` 今天不读 |
| [codex/codex-rs/core/src/tools/spec_plan.rs:158](../../../../codex/codex-rs/core/src/tools/spec_plan.rs#L158) | [codex/codex-rs/core/src/tools/spec_plan.rs:165](../../../../codex/codex-rs/core/src/tools/spec_plan.rs#L165) | `build_tool_router` 从这一步的上下文装出可见列表。函数体今天不读 |

真实 Router 还处理 ToolSearch、并行调用、extension tools；本章只保留 **function 工具的最小闭环**。

## 教学代码导读

`code/src/index.ts` 分层：

1. **`ToolDefinition` / `toToolSpec`** — 对照 `tool_definition.rs` + `tool_spec.rs`
2. **`ToolRegistry`** — `register` / `get` / `listSpecs`
3. **`Tool` 接口** — `execute(args) => ToolResult`
4. **`ToolRouter.dispatch`** — 解析 `FunctionCall`，捕获未知工具与执行错误
5. **`mockModelTurn`** — 无 API key 的 faux 模型
6. **`runToolLoop`** — assistant → tool → assistant 直到 `stop`

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

预期输出：partial 无关；先看到 `function_call add`，再看到 `tool_result 42`，最后 assistant 文本总结。

## 动手练习

1. 新增 `uppercase` 工具：参数 `{ text: string }`，Mock 在用户说「大写」时调用它。
2. 让 Router 支持一次 assistant 返回多个 `function_call`（并行执行后按 `call_id` 对齐结果）。
3. 对照 `ToolExposure::Deferred`，思考如何把 `get_time` 做成「延迟加载、不在首轮 spec 列表出现」的工具。

## 下一章预告

工具有了名字和契约。下一章看一条命令在进审批之前，怎样被分成允许、询问和禁止。
