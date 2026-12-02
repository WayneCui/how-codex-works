# 第 18 章 MCP 工具接入

对照 `rust-v0.146.0`（`e363b08`）。

## 本章目标

看清外部 MCP server 的工具怎样先被发布成一份冻结目录，再以 `mcp__` 名字和内置工具走同一条分发；调用前按服务器决定要不要审批。

## 问题动机

第 9 章的工具是进程内的。MCP 工具来自独立 server。模型看见的必须是某一刻已经连上的目录，不能一边刷新连接、一边拿着半份名单去采样。调用时，有的 server 可以直接跑，有的要先问人。

## 核心概念讲解

### 名字仍是 `mcp__` 加两段

`join_tool_name` 用 `__` 把 namespace 和工具名接上，`ensure_mcp_prefix` 在前面补 `mcp__`。filesystem 的 `read_file` 变成 `mcp__filesystem__read_file`。有一个特性开关可以去掉这段旧前缀；本章按默认前缀讲。

### 线程上的状态在 `McpRuntime`，不在 `McpManager`

`core/src/mcp.rs` 的 `McpManager` 解析配置、插件贡献和工具目录缓存。一个线程里会变的连接和目录在 `codex-mcp` 的 `McpRuntime`。

`McpRuntimeInput` 装齐这一次要物化的配置。`replace` 在能复用旧连接时复用，然后 `publish` 用一次原子替换写下最新快照。已经发出去的 `McpBinding` 继续握着自己那份连接和目录，直到这次采样用完。

### 采样看到的是冻结目录

`McpBinding::tools()` 是这一次采样广告出去的目录。`turn.rs` 的 `built_tools` 读 `mcp.tools()`，每个 `ToolInfo` 交给 `McpHandler::new`，转成和内置工具同一个 `ToolSpec`，放进同一个 `ToolRouter`。分发只看名字。

目录过期时，session 调用 `mark_mcp_runtime_dirty`。`refresh_mcp_if_dirty` 等正在进行的刷新结束，再发布下一份快照。正在用的那次绑定看不到这次刷新。

### 调用前按服务器审批

`handle_mcp_tool_call` 解析参数，再按 `McpToolApprovalPolicy` 决定。普通 server 的策略可以记住；选中的插件不能持久记住。拒绝则返回错误结果，不打到 server。放行之后，结果仍按 `call_id` 写成 `function_call_output`。

启动失败、OAuth、预热 worker 和 elicitation 都挂在同一条发布链上，本章不展开。

```
McpRuntimeInput
  → replace / publish          原子替换最新快照
    → McpBinding.tools()       这一次采样的冻结目录
      → McpHandler → ToolRouter
        → handle_mcp_tool_call  先审批，再调用
          → function_call_output
```

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/tools/handlers/mcp.rs:32](../../../../codex/codex-rs/core/src/tools/handlers/mcp.rs#L32) | [codex/codex-rs/core/src/tools/handlers/mcp.rs:35](../../../../codex/codex-rs/core/src/tools/handlers/mcp.rs#L35) | `McpHandler`：一份 `ToolInfo` 加一份 `ToolSpec` |
| [codex/codex-rs/core/src/tools/handlers/mcp.rs:48](../../../../codex/codex-rs/core/src/tools/handlers/mcp.rs#L48) | [codex/codex-rs/core/src/tools/handlers/mcp.rs:57](../../../../codex/codex-rs/core/src/tools/handlers/mcp.rs#L57) | `join_tool_name`：命名空间和工具名用分隔符接起来 |
| [codex/codex-rs/core/src/tools/handlers/mcp.rs:59](../../../../codex/codex-rs/core/src/tools/handlers/mcp.rs#L59) | [codex/codex-rs/core/src/tools/handlers/mcp.rs:65](../../../../codex/codex-rs/core/src/tools/handlers/mcp.rs#L65) | `ensure_mcp_prefix`：名字前面补上 `mcp__` |
| [codex/codex-rs/codex-mcp/src/runtime.rs:50](../../../../codex/codex-rs/codex-mcp/src/runtime.rs#L50) | [codex/codex-rs/codex-mcp/src/runtime.rs:57](../../../../codex/codex-rs/codex-mcp/src/runtime.rs#L57) | `McpRuntimeInput` 开头：配置和选中的能力根。后面的事件通道今天不读 |
| [codex/codex-rs/codex-mcp/src/runtime.rs:73](../../../../codex/codex-rs/codex-mcp/src/runtime.rs#L73) | [codex/codex-rs/codex-mcp/src/runtime.rs:77](../../../../codex/codex-rs/codex-mcp/src/runtime.rs#L77) | `McpRuntime` 握着当前已发布的连接 |
| [codex/codex-rs/codex-mcp/src/runtime.rs:163](../../../../codex/codex-rs/codex-mcp/src/runtime.rs#L163) | [codex/codex-rs/codex-mcp/src/runtime.rs:171](../../../../codex/codex-rs/codex-mcp/src/runtime.rs#L171) | `replace` 换一套连接，然后 `publish` |
| [codex/codex-rs/codex-mcp/src/runtime.rs:183](../../../../codex/codex-rs/codex-mcp/src/runtime.rs#L183) | [codex/codex-rs/codex-mcp/src/runtime.rs:189](../../../../codex/codex-rs/codex-mcp/src/runtime.rs#L189) | `publish` 的签名。发布过程今天不读 |
| [codex/codex-rs/codex-mcp/src/binding.rs:30](../../../../codex/codex-rs/codex-mcp/src/binding.rs#L30) | [codex/codex-rs/codex-mcp/src/binding.rs:35](../../../../codex/codex-rs/codex-mcp/src/binding.rs#L35) | `McpBinding`：连接、客户端、工具目录 |
| [codex/codex-rs/codex-mcp/src/binding.rs:79](../../../../codex/codex-rs/codex-mcp/src/binding.rs#L79) | [codex/codex-rs/codex-mcp/src/binding.rs:81](../../../../codex/codex-rs/codex-mcp/src/binding.rs#L81) | `tools` 返回这一份冻结的目录 |
| [codex/codex-rs/core/src/session/turn.rs:1278](../../../../codex/codex-rs/core/src/session/turn.rs#L1278) | [codex/codex-rs/core/src/session/turn.rs:1285](../../../../codex/codex-rs/core/src/session/turn.rs#L1285) | `built_tools` 读 `mcp.tools()`，和内置工具放进同一个 router |
| [codex/codex-rs/core/src/session/mcp.rs:135](../../../../codex/codex-rs/core/src/session/mcp.rs#L135) | [codex/codex-rs/core/src/session/mcp.rs:139](../../../../codex/codex-rs/core/src/session/mcp.rs#L139) | 脏了就 `refresh_mcp_if_dirty`。循环体今天不读 |
| [codex/codex-rs/core/src/session/mcp.rs:254](../../../../codex/codex-rs/core/src/session/mcp.rs#L254) | [codex/codex-rs/core/src/session/mcp.rs:256](../../../../codex/codex-rs/core/src/session/mcp.rs#L256) | `mark_mcp_runtime_dirty` 只做一次失效标记 |
| [codex/codex-rs/core/src/mcp_tool_call.rs:110](../../../../codex/codex-rs/core/src/mcp_tool_call.rs#L110) | [codex/codex-rs/core/src/mcp_tool_call.rs:119](../../../../codex/codex-rs/core/src/mcp_tool_call.rs#L119) | `handle_mcp_tool_call` 的签名：服务器名、工具名、参数 |
| [codex/codex-rs/core/src/mcp_tool_call.rs:1017](../../../../codex/codex-rs/core/src/mcp_tool_call.rs#L1017) | [codex/codex-rs/core/src/mcp_tool_call.rs:1020](../../../../codex/codex-rs/core/src/mcp_tool_call.rs#L1020) | `McpToolApprovalPolicy`：审批模式，以及能不能记住这次允许 |
| [codex/codex-rs/core/src/mcp.rs:54](../../../../codex/codex-rs/core/src/mcp.rs#L54) | [codex/codex-rs/core/src/mcp.rs:59](../../../../codex/codex-rs/core/src/mcp.rs#L59) | `McpManager`：插件、扩展、工具目录缓存 |

## 教学代码导读

`code/src/index.ts`：

1. `joinToolName` — 默认 `mcp__` 前缀
2. `publish` — 发布后目录才可见；旧绑定保持旧目录
3. `refreshIfDirty` — 标脏之后才换下一份快照
4. `handleMcpCall` — `prompt` 的 server 被拒绝时不执行
5. 内置 `shell` 与放行后的 MCP 工具都写成 `function_call_output`

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 再发布一个 `fetch` server 的 `fetch_url`，看名字和冻结目录。
2. 在刷新之后用旧绑定再调用，确认它仍走旧目录。
3. 把 `notes` 的审批从 `prompt` 改成 `allow`，看 `write_note` 会真正执行。

## 下一章预告

外部工具到这里能发布、能审批、能写回历史。下一章看 `AGENTS.md` 怎样被发现，并有界地注进上下文。
