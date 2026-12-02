# 第 8 章 重试与错误恢复

## 本章目标

看清流式请求失败后，codex 按什么策略重试，哪些错误直接放弃，以及重试时前端看到什么。

## 问题动机

网络不是永远通的。模型 provider 可能瞬断、限流、返回 5xx。codex 不是一失败就退出，而是按错误类型决定：重试、换 transport、还是直接报错。这一章把这条决策链拆开。

## 核心概念讲解

### 错误分类决定走哪条路

`CodexErr` 的 `is_retryable` 是关键开关：

| 错误 | 重试吗 | 为什么 |
|------|--------|--------|
| `Stream`、`Timeout`、`ConnectionFailed` | 是 | 瞬态网络问题 |
| `UnexpectedStatus`、`Io`、`Json` | 是 | 可能是 provider 侧临时故障 |
| `ContextWindowExceeded` | 否 | 输入太长，重试没用 |
| `UsageLimitReached`、`QuotaExceeded` | 否 | 额度问题，重试没用 |
| `TurnAborted` | 否 | 用户主动打断 |
| `Fatal` | 否 | 不可恢复 |

### `run_sampling_request` 的 max_retries 循环

每次 `run_turn` 里调 `stream` 时，外面套一层 `max_retries` 循环。`stream_max_retries` 来自 provider 配置。失败后：

1. `ContextWindowExceeded` 和 `UsageLimitReached` 直接返回
2. 其他不可重试错误也直接返回
3. 可重试错误交给 `handle_retryable_response_stream_error`：算 backoff、sleep、通知前端「正在重连」，然后 continue

### `handle_retryable_response_stream_error` 的两个分支

`responses_retry.rs` 里这个函数做两件事：

1. 如果支持 WebSocket transport 且当前是 WS，且重试次数用完，尝试切到 HTTPS fallback，重置重试计数。这是「transport 级降级」。
2. 否则按指数 backoff + jitter sleep，通过 `notify_stream_error` 告诉前端「Reconnecting... N/max」。

release 构建里第一次 WS 重试的通知会被抑制，避免界面闪一下。

### 工具执行失败不进这个循环

工具错误走另一条路：`FunctionCallError::RespondToModel` 变成 `function_call_output` 写进历史，让模型自己看到失败并决定下一步。`Fatal` 才中断 turn。所以「工具失败」和「采样失败」是两套恢复机制。

### compact 是 context 超限的恢复

`ContextWindowExceeded` 在采样层不重试，但在更高层会触发 compact：删掉历史里最早的条目，把 prompt 压短，再试一次。这是「恢复」不是「重试」。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/protocol/src/error.rs:358](../../../../codex/codex-rs/protocol/src/error.rs#L358) | [codex/codex-rs/protocol/src/error.rs:396](../../../../codex/codex-rs/protocol/src/error.rs#L396) | `is_retryable`：窗口超限、配额、沙箱、Fatal 是 `false`；流、超时、连接失败是 `true` |
| [codex/codex-rs/core/src/responses_retry.rs:22](../../../../codex/codex-rs/core/src/responses_retry.rs#L22) | [codex/codex-rs/core/src/responses_retry.rs:69](../../../../codex/codex-rs/core/src/responses_retry.rs#L69) | 次数用尽先换传输，否则退避，并打出 `Reconnecting...` |
| [codex/codex-rs/core/src/session/turn.rs:1171](../../../../codex/codex-rs/core/src/session/turn.rs#L1171) | [codex/codex-rs/core/src/session/turn.rs:1180](../../../../codex/codex-rs/core/src/session/turn.rs#L1180) | `run_sampling_request` 的签名。重试循环在函数体里 |
| [codex/codex-rs/core/src/session/turn.rs:1233](../../../../codex/codex-rs/core/src/session/turn.rs#L1233) | [codex/codex-rs/core/src/session/turn.rs:1243](../../../../codex/codex-rs/core/src/session/turn.rs#L1243) | `ContextWindowExceeded` 和 `UsageLimitReached` 直接返回，不再试 |
| [codex/codex-rs/core/src/client.rs:1853](../../../../codex/codex-rs/core/src/client.rs#L1853) | [codex/codex-rs/core/src/client.rs:1863](../../../../codex/codex-rs/core/src/client.rs#L1863) | `try_switch_fallback_transport`：websocket 换成 HTTP |
| [codex/codex-rs/core/src/compact.rs:309](../../../../codex/codex-rs/core/src/compact.rs#L309) | [codex/codex-rs/core/src/compact.rs:317](../../../../codex/codex-rs/core/src/compact.rs#L317) | compact 自己撞上窗口超限时，丢掉最老的一条历史再试 |
| [codex/codex-rs/core/src/stream_events_utils.rs:361](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L361) | [codex/codex-rs/core/src/stream_events_utils.rs:367](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L367) | 工具的 `RespondToModel` 写成 `FunctionCallOutput`。这是另一条路，不进上面的重试 |

## 教学代码导读

`code/src/index.ts`：

1. `fauxStreamRequest` — 前两次失败，第三次成功
2. `runSamplingRequest` — max_retries 循环，可重试错误 backoff 后继续
3. 场景 2：`ContextWindowExceeded` 直接抛
4. 场景 3：重试次数用完

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 把 `isRetryable` 改成把 `UsageLimitReached` 也当可重试，看场景 2 的行为变化。
2. 给 backoff 加上 jitter（随机 ±20%），打印每次实际等待时间。
3. 模拟一次「工具失败」：让工具返回 `RespondToModel`，看历史里写进 `function_call_output` 而不是抛异常。

## 下一章预告

重试保住的是这一次采样。下一章进入工具：名字、契约和分发怎样接在 turn 循环上。
