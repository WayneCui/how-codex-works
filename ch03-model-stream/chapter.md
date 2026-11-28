# 第 3 章 ModelClient 与 ResponseStream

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

| 路径 | 符号 |
|------|------|
| `codex/codex-rs/core/src/client.rs` | `ModelClient` / `ModelClientSession` |
| `codex/codex-rs/core/src/client_common.rs` | `Prompt` / `ResponseStream` |
| `codex/codex-rs/codex-api/src/common.rs` | `ResponseEvent` |
| `codex/codex-rs/codex-api/src/sse/responses.rs` | SSE 解析 → `ResponseEvent` |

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
