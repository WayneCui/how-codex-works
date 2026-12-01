# 第 22 章 迷你 CLI

## 本章目标

用约 200 行 TypeScript 实现一个 **自包含** 的 coding agent CLI，串联全书核心概念：事件流 turn 循环、shell 工具与审批、rollout 持久化。理解 Codex 多种「表面」（CLI / TUI / exec）如何共享同一协议。

## 问题动机

前面各章分别讲了协议、session、工具、AGENTS.md、rollout、compact。真实 Codex 把这些挂在不同 **入口** 上：

| 表面 | 路径 | 角色 |
|------|------|------|
| CLI 路由 | `codex-rs/cli/src/main.rs` | 子命令分发（tui / exec / mcp…） |
| TUI | `codex-rs/tui/` | 交互终端、resume picker |
| Exec | `codex-rs/exec/` | 非交互 / CI 一次性执行 |

它们共享 **同一套 thread 协议**（submit → events → tools → rollout）。本章把入口、循环、审批和账本拆开。

## 核心概念讲解

### 四层

```
入口  ─  argv / readline 读用户输入
循环  ─  MiniAgent.submit → turn 循环 → 事件流
审批  ─  shell 命令审批（y/N）
账本  ─  RolloutLogger 写 JSONL
```

真实 Codex 还多了：sandbox、MCP、compaction、AGENTS.md world state——教学版刻意省略，留接口形状。

### Turn 循环

```
user message
  → turn_started
  → (optional) tool_call → approval → tool_result
  → agent_message_delta* → agent_message
  → turn_complete
  → rollout append
```

### 两种运行模式

- **One-shot**：`npx tsx src/index.ts "list files"` — 适合脚本
- **Interactive**：无参数启动 readline REPL
- **`-y`**：自动批准 shell（演示用，生产环境慎用）

## 对照真实源码

| 路径 | 符号 |
|------|------|
| `codex-rs/cli/src/main.rs` | `clap` 子命令、`ExecCli` / `TuiCli` 分发 |
| `codex-rs/tui/` | 全屏 UI、事件渲染、`session_resume` |
| `codex-rs/exec/` | headless exec、JSON 事件输出 |
| `codex-rs/rollout/src/recorder.rs` | 真实 RolloutRecorder |
| `codex-rs/core/src/` | Session、compact、agents_md 等引擎逻辑 |

## 教学代码导读

`code/src/index.ts` 单文件包含：

1. **RolloutLogger** — session_meta + response_item + event_msg
2. **requestApproval / runShell** — 审批
3. **MiniAgent** — 识别 list/ls 意图 → shell 工具 → 流式 delta 输出
4. **main** — argv 一次性 vs readline 交互

所有类型与逻辑 **重新实现**，不 import 其他章节代码，便于单独阅读——这是「每章独立可跑」的取舍，不是疏忽。`buildPrompt(history)` 会把会话历史拼进 prompt（呼应 ch19/ch21）；流式 `agent_message_delta` 写出后，`agent_message` 只收尾换行，避免重复打印。

## 运行方式

```bash
cd code
npm install

# 一次性模式（推荐先试）
npx tsx src/index.ts --yes "list files"

# 交互模式
npx tsx src/index.ts
```

Rollout 写入 `$TMPDIR/how-codex-ch22/thread-*.jsonl`，可用 `jq` 查看。

## 动手练习

1. 接入 ch19 的 `buildPrompt`，在 turn 开始前注入 fixture AGENTS.md。
2. 在 token 超限时调用 ch21 的 `maybeCompact` 再 submit。
3. 读 `codex-rs/exec/src/lib.rs` 入口，对比 exec 与 TUI 的事件消费差异。

## 下一章预告

这一章把协议、turn、工具和 rollout 收成一个不联网的 CLI。下一章用同一条链打到真实模型：装配请求、解析 SSE、执行工具，再把结果送回下一次采样。
