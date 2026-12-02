# 第 3 章 app server：CLI 和 core 之间的接缝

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

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/app-server-protocol/src/protocol/common.rs:215](../../../../codex/codex-rs/app-server-protocol/src/protocol/common.rs#L215) | [codex/codex-rs/app-server-protocol/src/protocol/common.rs:224](../../../../codex/codex-rs/app-server-protocol/src/protocol/common.rs#L224) | `ClientRequest`：标签是 `method`，带 `id` 和 `params` |
| [codex/codex-rs/app-server-protocol/src/protocol/common.rs:831](../../../../codex/codex-rs/app-server-protocol/src/protocol/common.rs#L831) | [codex/codex-rs/app-server-protocol/src/protocol/common.rs:835](../../../../codex/codex-rs/app-server-protocol/src/protocol/common.rs#L835) | 方法名 `turn/start`，参数类型是 `TurnStartParams` |
| [codex/codex-rs/app-server-protocol/src/protocol/common.rs:1426](../../../../codex/codex-rs/app-server-protocol/src/protocol/common.rs#L1426) | [codex/codex-rs/app-server-protocol/src/protocol/common.rs:1430](../../../../codex/codex-rs/app-server-protocol/src/protocol/common.rs#L1430) | `ServerNotification`：服务端主动推的事件。变体列表很长，先看这个枚举头 |
| [codex/codex-rs/app-server-protocol/src/protocol/v2/turn.rs:71](../../../../codex/codex-rs/app-server-protocol/src/protocol/v2/turn.rs#L71) | [codex/codex-rs/app-server-protocol/src/protocol/v2/turn.rs:75](../../../../codex/codex-rs/app-server-protocol/src/protocol/v2/turn.rs#L75) | `TurnStartParams`：`thread_id` 和 `input`。后面的 metadata 今天不读 |
| [codex/codex-rs/exec/src/lib.rs:801](../../../../codex/codex-rs/exec/src/lib.rs#L801) | [codex/codex-rs/exec/src/lib.rs:804](../../../../codex/codex-rs/exec/src/lib.rs#L804) | headless exec 启动 `InProcessAppServerClient` |
| [codex/codex-rs/exec/src/lib.rs:925](../../../../codex/codex-rs/exec/src/lib.rs#L925) | [codex/codex-rs/exec/src/lib.rs:928](../../../../codex/codex-rs/exec/src/lib.rs#L928) | 发出 `turn/start` |
| [codex/codex-rs/exec/src/lib.rs:991](../../../../codex/codex-rs/exec/src/lib.rs#L991) | [codex/codex-rs/exec/src/lib.rs:991](../../../../codex/codex-rs/exec/src/lib.rs#L991) | 主循环里的 `next_event` |
| [codex/codex-rs/tui/src/app_server_session.rs:500](../../../../codex/codex-rs/tui/src/app_server_session.rs#L500) | [codex/codex-rs/tui/src/app_server_session.rs:502](../../../../codex/codex-rs/tui/src/app_server_session.rs#L502) | TUI 侧同样是 `next_event`，转手给自己的 client |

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

请求已经能从 CLI 送到 core。下一章看 core 里的模型流长什么样：增量事件，而不是一次性的最终答案。
