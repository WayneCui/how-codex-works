# 第 2 章 CodexThread：会话 Façade

## 本章目标

用 **`CodexThread`** 类包装第 1 章的 SQ/EQ 总线，对外提供 `submit(op)`、`next_event()` 与 **settings 快照**。理解 **Thread ≠ Turn**：Thread 持有配置与队列，Turn 是单次模型往返的生命周期。

## 问题动机

若客户端直接操作 SQ/EQ 队列，每个调用方都要自己管理 id 生成、Agent 启动、settings 读取。真实 Codex 把这一切收拢到 `CodexThread`：

- `submit(Op)` → 返回 submission id，写入 Submission Queue；
- `next_event()` → 从 Event Queue 取下一条 `Event`；
- `thread_settings_snapshot()` → 当前 model、approval policy 等配置的只读视图。

`ThreadManager` 负责创建/恢复多个 Thread；每个 Thread 背后是一个 `Session`（最多一个 active turn，可被 Interrupt 打断）。

## 核心概念讲解

### Thread 与 Turn 的分工

| 概念 | 职责 |
|------|------|
| **Thread** | 长生命周期会话：settings、history、SQ/EQ、rollout |
| **Turn** | 一次 `UserInput` 触发的模型采样循环（第 4 章详述） |
| **Submission** | 客户端意图：开始 turn、中断、改 settings… |
| **Event** | Agent 对外广播的进度与终态 |

### `submit` 与 `next_event`

真实 `CodexThread::submit` 委托给 `SessionIo`，把 `Op` 包装成 `Submission` 入队；`next_event` 阻塞直到有 `Event`。两者解耦——你可以先 submit 再慢慢读事件，或多个客户端共享同一 Thread（通过 App Server）。

### Settings 快照

Thread 创建时冻结一份配置（model、provider、cwd…）；`UserInput` 可带 `thread_settings` 覆盖。教学版用 `ThreadSettingsSnapshot { model, approvalPolicy }` 表示。

### Interrupt

`Op::Interrupt` 不终止 Session，只中止当前 turn；Agent 回复 `TurnAborted`。真实代码在 `protocol.rs` 注释中明确：Interrupt 会发 `EventMsg::TurnAborted`。

## 对照真实源码

| 路径 | 符号 |
|------|------|
| `codex/codex-rs/core/src/codex_thread.rs` | `CodexThread` |
| 同上 | `submit` / `next_event` / `ThreadConfigSnapshot` |
| `codex/codex-rs/core/src/thread_manager.rs` | `ThreadManager`（创建/恢复 Thread） |
| `codex/codex-rs/core/src/session/session.rs` | `Session`（active_turn、input_queue、tx_event） |

## 教学代码导读

`code/src/index.ts` 实现：

1. 复用 ch01 风格的 `SqEqBus` 与协议类型；
2. `CodexThread`：`submit()` 生成 id 并入队，`nextEvent()` 出队，`settings()` 返回快照；
3. `UserInput` 启动 faux turn；演示中途 `Interrupt` → `TurnAborted`。

## 运行方式

```bash
cd code
npm install
npx tsx src/index.ts
```

## 动手练习

1. 给 `CodexThread` 增加 `submitWithId(sub: Submission)`，对照 `submit_with_id`。
2. 实现 `ThreadSettings` op：只改 settings、不启动 turn，emit `ThreadSettingsApplied`。
3. 思考：为何 `next_event` 是 pull 而不是 push callback？对照 App Server 的 WebSocket 推送模型。

## 下一章预告

Thread 有了，Turn 还需要**模型流**。下一章实现 `FauxModel.stream(prompt)`，把 Responses API 风格的 `ResponseEvent` 转成 `EventMsg` delta。
