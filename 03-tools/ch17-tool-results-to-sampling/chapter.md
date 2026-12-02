# 第 17 章 工具结果回注：output 怎样进下一次采样

## 本章目标

看清一次工具调用的完整回路：模型交出 `function_call`，工具执行，结果写成 `function_call_output` 进历史，`needs_follow_up` 为真，外层循环再采样一次。这是 turn 循环的另一半。

## 问题动机

第 9 章讲了工具契约和分发，第 14 章讲了 shell 怎么跑。但「跑完之后，结果怎样回到模型」还没合上。没有这一步，工具就是单向的：模型叫了一次，再也看不到结果。

## 核心概念讲解

### `output_item.done` 是入口

`stream_events_utils.rs` 的 `handle_output_item_done` 处理第 7 章交出的完整条目。先问 `ToolRouter::build_tool_call`：这条目是不是工具调用。

- 是 `function_call`：先把它记进历史，再交给 router 执行，把返回的 `tool_future` 排上，并把 `needs_follow_up` 置为 `true`。
- 不是工具调用：作为普通条目完成，可能是 assistant 消息。

### `function_call_output` 进历史

工具执行完，产出一条 `function_call_output`，按 `call_id` 和那次 `function_call` 对上。它也进历史。所以历史里这一对是相邻的：

```
function_call (call_id = c1)
function_call_output (call_id = c1)
```

下一次采样时，`for_prompt` 把这两条一起带进 `input`。模型看到自己的调用和对应的结果，才知道下一步说什么。

### `needs_follow_up` 让循环再转一次

`handle_output_item_done` 返回的 `needs_follow_up` 汇进 `run_turn` 外层循环。为真就说明还有事要做：模型要等工具结果。外层循环于是再调一次 `stream`，把更新过的历史发出去。这就是「模型 → 工具 → 模型」的回路。

### 直接在模型侧回答的情况

`build_tool_call` 也可能返回 `RespondToModel`：这个工具请求不该真的执行，但要给模型一个答复。此时不跑工具，直接把一条 `function_call_output` 写进历史，`needs_follow_up` 照样为真。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/stream_events_utils.rs:287](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L287) | [codex/codex-rs/core/src/stream_events_utils.rs:297](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L297) | `handle_output_item_done` 把条目交给 `build_tool_call` |
| [codex/codex-rs/core/src/stream_events_utils.rs:324](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L324) | [codex/codex-rs/core/src/stream_events_utils.rs:324](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L324) | 这是一次工具调用，`needs_follow_up` 置真 |
| [codex/codex-rs/core/src/stream_events_utils.rs:361](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L361) | [codex/codex-rs/core/src/stream_events_utils.rs:367](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L367) | `RespondToModel` 不执行，直接写成 `FunctionCallOutput` |
| [codex/codex-rs/core/src/tools/router.rs:128](../../../../codex/codex-rs/core/src/tools/router.rs#L128) | [codex/codex-rs/core/src/tools/router.rs:143](../../../../codex/codex-rs/core/src/tools/router.rs#L143) | `build_tool_call`：`FunctionCall` 收成 `ToolCall`。`ToolSearchCall` 今天不读 |
| [codex/codex-rs/core/src/session/turn.rs:348](../../../../codex/codex-rs/core/src/session/turn.rs#L348) | [codex/codex-rs/core/src/session/turn.rs:349](../../../../codex/codex-rs/core/src/session/turn.rs#L349) | 外层循环看见 `needs_follow_up` 就再采样一次 |

## 教学代码导读

`code/src/index.ts`：

1. `handleOutputItemDone` — 教学版入口
2. `fauxModelSample` — 第一轮发工具调用，看到 output 后第二轮收尾
3. `runTurn` — 外层循环按 `needsFollowUp` 再采样
4. 打印最终历史：call 和 output 相邻

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 让 faux 模型第一轮连发两个 `function_call`，看历史里两对 call/output。
2. 把 `handleOutputItemDone` 的 `needsFollowUp` 改成恒为 `false`，看循环提前停，模型再也不知道结果。
3. 加一个未知工具名，看 `function_call_output` 里写进 `unknown tool`。

## 下一章预告

工具结果回到了下一次采样。下一章看 MCP 怎样先发布一份冻结目录，再用同一个名字走进这条分发路径。
