# 第 4 章 ModelClient 与 ResponseStream

## 本章目标

实现 **`FauxModel.stream(prompt)`**，产出 Responses API 风格的 `ResponseEvent` 流（`OutputTextDelta`、`OutputItemDone`、`Completed`），并演示如何将其**映射**为 SQ/EQ 的 `EventMsg.AgentMessage` delta。

## 问题动机

Turn 引擎不直接读 HTTP/SSE 字节流。Codex 在 `client.rs` / `client_common.rs` 中把 provider 响应规范化为 `ResponseEvent` 枚举，再通过 `ResponseStream`（基于 `mpsc::Receiver`）交给 turn loop 消费。

好处：

1. **Provider 无关**：OpenAI Responses、WebSocket、fallback 都收敛到同一事件类型；
2. **背压与取消**：消费者 drop `ResponseStream` 时通过 `CancellationToken` 通知 mapper 停止；
3. **分层测试**：可以用 `FauxModel` 替代真实 API，无需 API key。

## 核心概念讲解

### `ResponseEvent`（摘自 codex-api）

真实枚举包含 `Created`、`OutputTextDelta`、`OutputItemDone`、`Completed`、`ToolCallInputDelta` 等。本章关注文本 turn：

```
Created → OutputTextDelta* → OutputItemDone → Completed
```

### `ResponseStream`

`client_common.rs` 中 `ResponseStream` 实现 `Stream<Item = Result<ResponseEvent>>`。教学版用 `AsyncIterable<ResponseEvent>` 代替。

### 映射到 `EventMsg`

Turn 层（`stream_events_utils`）把 `OutputTextDelta` 转成 `AgentMessageContentDeltaEvent`，最终 wire 格式为 `EventMsg::AgentMessage`。教学版直接 emit `{ type: "AgentMessage", delta }`。

### `ModelClient` 生命周期

真实 `ModelClient` 活整个 Session；每 turn 创建 `ModelClientSession` 复用 WebSocket。本章只有一个 `FauxModel` 实例，足够说明 stream 契约。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/client.rs:253](../../../../codex/codex-rs/core/src/client.rs#L253) | [codex/codex-rs/core/src/client.rs:258](../../../../codex/codex-rs/core/src/client.rs#L258) | `ModelClient`。字段今天只看名字 |
| [codex/codex-rs/core/src/client.rs:273](../../../../codex/codex-rs/core/src/client.rs#L273) | [codex/codex-rs/core/src/client.rs:276](../../../../codex/codex-rs/core/src/client.rs#L276) | `ModelClientSession`：一次 turn 一条，里面复用 websocket |
| [codex/codex-rs/core/src/client.rs:1794](../../../../codex/codex-rs/core/src/client.rs#L1794) | [codex/codex-rs/core/src/client.rs:1827](../../../../codex/codex-rs/core/src/client.rs#L1827) | `stream`：`WireApi::Responses`，先走 websocket，失败再换 HTTP |
| [codex/codex-rs/core/src/client_common.rs:18](../../../../codex/codex-rs/core/src/client_common.rs#L18) | [codex/codex-rs/core/src/client_common.rs:36](../../../../codex/codex-rs/core/src/client_common.rs#L36) | `Prompt`：`input`、`tools`、`base_instructions`。`output_schema` 今天不读 |
| [codex/codex-rs/core/src/client_common.rs:104](../../../../codex/codex-rs/core/src/client_common.rs#L104) | [codex/codex-rs/core/src/client_common.rs:109](../../../../codex/codex-rs/core/src/client_common.rs#L109) | `ResponseStream` 是一条 `mpsc` 接收端 |
| [codex/codex-rs/codex-api/src/common.rs:76](../../../../codex/codex-rs/codex-api/src/common.rs#L76) | [codex/codex-rs/codex-api/src/common.rs:99](../../../../codex/codex-rs/codex-api/src/common.rs#L99) | `ResponseEvent`：`Created`、`OutputItemDone`、`Completed`、`OutputTextDelta`。后面的 reasoning 变体今天不读 |
| [codex/codex-rs/codex-api/src/sse/responses.rs:327](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L327) | [codex/codex-rs/codex-api/src/sse/responses.rs:342](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L342) | `process_responses_event` 按 `kind` 分发。先看 `output_item.done` 和 `output_text.delta` |

## 教学代码导读

`code/src/index.ts` 实现：

1. `ResponseEvent` 简化枚举；
2. `FauxModel.stream(prompt)`：先 reasoning 占位 delta，再 assistant 文本 delta，最后 `Completed`；
3. `mapResponseStreamToEvents(subId, stream)`：AsyncIterable → `Event[]` 演示映射。

## 运行方式

```bash
cd code
npm install
npx tsx src/index.ts
```

## 动手练习

1. 在 stream 中插入 `OutputItemDone`，打印完整 message item——对照 `handle_output_item_done`。
2. 消费者提前 `break` 出 async iterator，观察 generator 是否应检查 AbortSignal。
3. 增加 `ToolCallInputDelta` 事件，思考 turn loop 如何区分文本与 tool 参数流。

## 下一章预告

有了 Thread façade 与 Model stream，下一章拼装 **`run_turn`**：build prompt → stream →（stub）tool 分支 → 完成。
