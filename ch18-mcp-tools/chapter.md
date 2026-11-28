# 第 18 章 MCP 工具接入

## 本章目标

看清 MCP（Model Context Protocol）server 提供的工具，怎样被命名、注册，并和内置工具走同一个分发路径，最后变成 `function_call_output` 进历史。

## 问题动机

第 5 章讲了内置工具的契约和分发。但 codex 还支持外部 MCP server，比如 filesystem、fetch。这些工具不是 Rust 代码写的，是独立进程提供的。它们怎样被模型看见、被调用、结果怎样回来？

## 核心概念讲解

### MCP 工具怎样命名

MCP 工具的全名是三段拼出来的：

```
mcp__<namespace>__<tool_name>
```

`mcp.rs` 里的 `ensure_mcp_prefix` 加 `mcp__` 前缀，`join_tool_name` 用双下划线把 namespace 和 tool name 连起来。比如 filesystem server 的 `read_file` 变成 `mcp__filesystem__read_file`。这样模型一眼能看出这是 MCP 工具，不会和内置工具重名。

### `McpHandler` 把 MCP 工具变成 ToolSpec

`McpHandler::new` 接收 MCP server 返回的工具定义，通过 `mcp_tool_to_responses_api_tool` 转成 `ToolSpec`。这个 spec 和内置工具的 spec 是同一个类型，所以模型看不见区别。

### 合并进 ToolRouter

`turn.rs` 的 `built_tools` 在每次采样前，把 `step_context.mcp_tools()` 和内置工具合并进同一个 `ToolRouter`。`ToolRouter::build_tool_call` 不区分来源，只看名字。所以 `mcp__filesystem__read_file` 和 `shell` 走的是同一个 `dispatch`。

### 执行结果同样是 `function_call_output`

MCP 工具执行完，结果和内置工具一样：按 `call_id` 写成 `function_call_output` 进历史。`needs_follow_up` 为真，外层循环再采样一次。MCP 只是工具来源不同，回路完全相同。

### `McpManager` 管 server 生命周期

`mcp.rs` 的 `McpManager` 负责启动配置里的 MCP server、保持连接、转发调用。它把「外部进程」包装成「可以调用的工具」，对上层透明。

## 对照真实源码

| 路径 | 符号 |
|------|------|
| `codex/codex-rs/core/src/tools/handlers/mcp.rs:33` | `McpHandler` |
| `codex/codex-rs/core/src/tools/handlers/mcp.rs:48` | `join_tool_name` |
| `codex/codex-rs/core/src/tools/handlers/mcp.rs:59` | `ensure_mcp_prefix` |
| `codex/codex-rs/core/src/tools/handlers/mcp.rs:67` | `ToolExecutor` 实现 |
| `codex/codex-rs/core/src/session/turn.rs:1230` | `built_tools` 合并 mcp_tools |
| `codex/codex-rs/core/src/tools/router.rs:111` | `build_tool_call` 统一入口 |
| `codex/codex-rs/core/src/mcp.rs:53` | `McpManager` |

## 教学代码导读

`code/src/index.ts`：

1. `joinToolName` — `mcp__filesystem__read_file` 命名规则
2. `ToolRegistry` — 内置和 MCP 工具混注册
3. `handleOutputItemDone` — 同一条分发路径
4. 演示：shell 和 MCP read_file 都变成 `function_call_output`

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 再加一个 MCP server（比如 `fetch`），注册 `fetch_url` 工具，看命名和调用。
2. 让模型同时调用内置 shell 和 MCP 工具，确认历史里两对 call/output 相邻。
3. 把 MCP 工具的名字改成和内置工具一样（比如 `shell`），看 registry 覆盖还是报错。

## 系列收尾

到这里，一条用户输入从 CLI 出发，经过 app server、Session、Prompt 组装、模型流式解析、工具执行、结果回注、重试恢复，直到 MCP 外部工具，已经走完了 codex 的主干。剩下的细节都在 `codex-rs` 里等你。
