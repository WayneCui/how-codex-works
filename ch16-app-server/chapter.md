# 第 16 章 app server：CLI 和 core 之间的接缝

## 本章目标

看清 `exec` 和 TUI 怎样通过 app server 和 core 里的 Session 说话：发什么请求、收什么通知、审批请求怎样走回头路。

## 问题动机

前面章节都在 core 内部。真正的二进制（`codex-exec`、`codex-tui`）不直接调 `Session::run_turn`，而是连上一个 app server。这一层决定「一次 turn 开始」「一条 delta 到达」「一次命令要审批」长什么样。

## 核心概念讲解

### 三个方向的消息

协议在 `app-server-protocol` crate。三种消息：

| 方向 | 类型 | 例子 |
|------|------|------|
| client → server | `ClientRequest` | `turn/start`、`turn/interrupt` |
| server → client | `ServerNotification` | `turn/started`、`agent_message/delta`、`turn/completed` |
| server → client → server | `ServerRequest` + client 应答 | `CommandExecutionRequestApproval` |

请求-响应用 `id` 配对，通知是单向的。审批之所以是 `ServerRequest`，是 server 等 client 一个答复。

### exec 里的循环

`exec` 用 `InProcessAppServerClient`，不走 socket，直接内存里收发。主循环是：

1. 发 `turn/start`，带上用户 prompt
2. 循环 `next_event`：
   - `ServerNotification` → 交给 `EventProcessor` 打印
   - `ServerRequest` → 一般是审批，exec 非交互模式下直接拒绝
3. `turn/completed` 到了就退出

### TUI 里的同一协议

TUI 走 `AppServerSession`。`submit_op` 把用户输入变成 `turn/start` 发出去；事件循环里收到通知就刷新界面。同一份协议，两种前端。

### `turn/interrupt` 打断

用户按 Esc 或 Ctrl-C，client 发 `turn/interrupt`。server 里的 turn 有 cancellation token，收到就停。这解释了为什么打断是即时生效的，不是等当前工具跑完。

## 对照真实源码

| 路径 | 符号 |
|------|------|
| `codex/codex-rs/app-server-protocol/src/protocol/common.rs:215` | `ClientRequest` |
| `codex/codex-rs/app-server-protocol/src/protocol/common.rs:822` | `turn/start` 方法名 |
| `codex/codex-rs/app-server-protocol/src/protocol/common.rs:1412` | `ServerNotification` |
| `codex/codex-rs/app-server-protocol/src/protocol/v2/turn.rs:71` | `TurnStartParams` |
| `codex/codex-rs/exec/src/lib.rs:796` | `InProcessAppServerClient` 用法 |
| `codex/codex-rs/exec/src/lib.rs:889` | 发 `turn/start` |
| `codex/codex-rs/exec/src/lib.rs:962` | `next_event` 主循环 |
| `codex/codex-rs/tui/src/app_server_session.rs:500` | TUI 侧 session |

## 教学代码导读

`code/src/index.ts`：

1. 两个信箱 `toServer`、`toClient`
2. `fakeServer` — 收到 `turn/start` 就发通知，中间插入一次审批
3. `fakeClient` — 发请求、收通知、答审批
4. `turn/interrupt` 打断

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 把审批改成拒绝，看 server 收到 `approved=false` 后的分支。
2. 在 `agent_message/delta` 之间插一个 `item/started` 是 `function_call` 的通知。
3. 让 client 在 `turn/completed` 之前发 `turn/interrupt`，看 server 提前停。

## 下一章预告

app server 这一层让前端和 core 解耦。下一章回到 core 内部，看流断了怎么办：重试和错误恢复。
