# 第 7 章 模型字节流到事件

## 本章目标

看清 `ModelClientSession.stream` 回来的那串字节，怎样在到达 `run_turn` 之前变成结构化的 `ResponseEvent`：哪些是逐段的文本，哪些是一次性交出的完整条目，哪一条收尾。

## 问题动机

Provider 给的是一条 SSE 流，不是现成的 Rust 枚举。turn 循环只认 `ResponseEvent`：文本 delta 用来刷新界面，`output_item.done` 用来触发工具，`completed` 用来记 token。中间这一步解析决定后面每一站拿到什么。

## 核心概念讲解

### 解析器的位置

`codex-api/src/sse/responses.rs` 的 `process_responses_event` 是真正的映射点。一条 SSE 事件进来，按 `kind` 分发。turn 循环在第 5 章已经讲过，它只消费 `ResponseEvent`。没认出来的 `kind` 返回 `None`，由上层忽略。

### turn 循环真正用到的几种

| kind | 变成 | 上层拿去做什么 |
|------|------|--------------|
| `response.created` | `Created` | 标记一次响应开始 |
| `response.output_text.delta` | `OutputTextDelta(String)` | 拼进 assistant 文本，刷新界面 |
| `response.output_item.done` | `OutputItemDone(ResponseItem)` | 完整条目。是 `function_call` 就进工具分发 |
| `response.completed` | `Completed { response_id, token_usage, end_turn }` | 记 token 用量，结束这次采样 |

第 4 章已经讲过 `ResponseStream` 是 `mpsc::Receiver<Result<ResponseEvent>>`。本章补上的是：receiver 里每一项是怎样从字节里长出来的。

### delta 和 done 的分工

文本是逐段来的，所以 `OutputTextDelta` 只带一小段字符串。工具调用的参数也是逐段来的（`ToolCallInputDelta`），但 turn 循环要等整条参数齐了才分发，所以它认的是 `output_item.done` 交出的完整 `ResponseItem`。一条 `function_call` 进来时参数已经完整。

### `completed` 的两个用处

`Completed` 里带 `token_usage` 和 `end_turn`。`token_usage` 交给第十一章的预算。`end_turn` 是模型自己说「我这一轮说完了」；它要是 `false`，`run_turn` 的外层循环会再采样一次。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/codex-api/src/sse/responses.rs:327](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L327) | [codex/codex-rs/codex-api/src/sse/responses.rs:342](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L342) | `process_responses_event`：`output_item.done` 和 `output_text.delta` |
| [codex/codex-rs/codex-api/src/sse/responses.rs:387](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L387) | [codex/codex-rs/codex-api/src/sse/responses.rs:389](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L389) | `response.failed` 收成一条流错误。错误分类的后半段今天不读 |
| [codex/codex-rs/codex-api/src/sse/responses.rs:434](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L434) | [codex/codex-rs/codex-api/src/sse/responses.rs:443](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L443) | `response.completed` 收成 `Completed`，带上 token 用量 |
| [codex/codex-rs/codex-api/src/sse/responses.rs:467](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L467) | [codex/codex-rs/codex-api/src/sse/responses.rs:472](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L472) | 不认识的 `kind` 记一条 trace，返回 `None` |
| [codex/codex-rs/codex-api/src/common.rs:76](../../../../codex/codex-rs/codex-api/src/common.rs#L76) | [codex/codex-rs/codex-api/src/common.rs:99](../../../../codex/codex-rs/codex-api/src/common.rs#L99) | `ResponseEvent` 里本章用到的几支。reasoning 变体今天不读 |
| [codex/codex-rs/core/src/session/turn.rs:2341](../../../../codex/codex-rs/core/src/session/turn.rs#L2341) | [codex/codex-rs/core/src/session/turn.rs:2375](../../../../codex/codex-rs/core/src/session/turn.rs#L2375) | 采样循环里的 `Completed`：`end_turn` 为假就把 `needs_follow_up` 置上 |
| [codex/codex-rs/core/src/session/turn.rs:2377](../../../../codex/codex-rs/core/src/session/turn.rs#L2377) | [codex/codex-rs/core/src/session/turn.rs:2384](../../../../codex/codex-rs/core/src/session/turn.rs#L2384) | `OutputTextDelta` 接着往当前条目上写。审查线程那支今天不读 |

## 教学代码导读

`code/src/index.ts`：

1. 一段手写的 JSON 行当作 provider 事件流
2. `processResponsesEvent` — kind → `ResponseEvent` 或 `null`
3. 逐条喂进去，把 `output_text.delta` 拼成完整 assistant 文本
4. 打印 `function_call` 和 `completed` 的收尾

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 在手写流里加一条 `response.output_item.done` 是 `message` 的事件，让解析器也交出 `message`。
2. 把 `completed` 的 `end_turn` 改成 `false`，看上层会怎样再来一次采样。
3. 给 `processResponsesEvent` 加一个没认出来的 kind，确认它被忽略而不是报错。

## 下一章预告

字节流能解析成事件了。下一章看这次采样的流断了以后，哪些错误会重试，哪些会直接停。
