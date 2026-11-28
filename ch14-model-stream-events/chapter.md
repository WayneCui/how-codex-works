# 第 14 章 模型字节流到事件

## 本章目标

看清 `ModelClientSession.stream` 回来的那串字节，怎样在到达 `run_turn` 之前变成结构化的 `ResponseEvent`：哪些是逐段的文本，哪些是一次性交出的完整条目，哪一条收尾。

## 问题动机

Provider 给的是一条 SSE 流，不是现成的 Rust 枚举。turn 循环只认 `ResponseEvent`：文本 delta 用来刷新界面，`output_item.done` 用来触发工具，`completed` 用来记 token。中间这一步解析决定后面每一站拿到什么。

## 核心概念讲解

### 解析器的位置

`codex-api/src/sse/responses.rs` 的 `process_responses_event` 是真正的映射点。一条 SSE 事件进来，按 `kind` 分发。turn 循环在第 3 章已经讲过，它只消费 `ResponseEvent`。没认出来的 `kind` 返回 `None`，由上层忽略。

### turn 循环真正用到的几种

| kind | 变成 | 上层拿去做什么 |
|------|------|--------------|
| `response.created` | `Created` | 标记一次响应开始 |
| `response.output_text.delta` | `OutputTextDelta(String)` | 拼进 assistant 文本，刷新界面 |
| `response.output_item.done` | `OutputItemDone(ResponseItem)` | 完整条目。是 `function_call` 就进工具分发 |
| `response.completed` | `Completed { response_id, token_usage, end_turn }` | 记 token 用量，结束这次采样 |

第 3 章已经讲过 `ResponseStream` 是 `mpsc::Receiver<Result<ResponseEvent>>`。本章补上的是：receiver 里每一项是怎样从字节里长出来的。

### delta 和 done 的分工

文本是逐段来的，所以 `OutputTextDelta` 只带一小段字符串。工具调用的参数也是逐段来的（`ToolCallInputDelta`），但 turn 循环要等整条参数齐了才分发，所以它认的是 `output_item.done` 交出的完整 `ResponseItem`。一条 `function_call` 进来时参数已经完整。

### `completed` 的两个用处

`Completed` 里带 `token_usage` 和 `end_turn`。`token_usage` 交给第十一章的预算。`end_turn` 是模型自己说「我这一轮说完了」；它要是 `false`，`run_turn` 的外层循环会再采样一次。

## 对照真实源码

| 路径 | 符号 |
|------|------|
| `codex/codex-rs/codex-api/src/sse/responses.rs:327` | `process_responses_event` |
| `codex/codex-rs/codex-api/src/sse/responses.rs:339` | `output_text.delta` 臂 |
| `codex/codex-rs/codex-api/src/sse/responses.rs:331` | `output_item.done` 臂 |
| `codex/codex-rs/codex-api/src/sse/responses.rs:434` | `response.completed` 臂 |
| `codex/codex-rs/codex-api/src/common.rs:74` | `ResponseEvent` 枚举 |
| `codex/codex-rs/core/src/session/turn.rs:2287` | `Completed` 在循环里的处理 |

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

`output_item.done` 交出一个 `function_call` 之后，工具开始执行。下一章看执行结果怎样变回 `function_call_output`，再喂进下一次采样。
