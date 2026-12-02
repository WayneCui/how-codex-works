# 第 5 章 run_turn：Turn 引擎主循环

## 本章目标

实现 **`runTurn(thread, input)`**：Turn 引擎的核心循环——**build prompt → stream model → 若 function_call 则执行（stub）否则结束**。演示一次多步 mock：模型先输出 reasoning delta，再给出最终 assistant 消息。

## 问题动机

`CodexThread` 管会话边界，`ResponseStream` 管 provider 事件，但**编排逻辑**在 `run_turn`（`turn.rs`）。真实注释写得很清楚：

> Takes initial turn input and runs a loop where, at each sampling request, the model replies with either requested function calls or an assistant message.

一次 turn 可能多轮 sampling（tool call → 结果回传 → 再采样）。本章先做 **text-only**，但保留 `if function_call { ... }` 分支结构，为后续工具章铺垫。

## 核心概念讲解

### Turn 输入与 Prompt

`TurnInput` 经 hooks、skills 注入后变成 `Prompt { input, tools, base_instructions, … }`（见 `client_common.rs`）。教学版直接用 `{ input: ResponseItem[] }`。

### 主循环结构

```text
loop:
  prompt = buildPrompt(history, tools)
  for event in model.stream(prompt):
    match event:
      OutputTextDelta → emit AgentMessage delta
      OutputItemDone(function_call) → 执行 tool，append 结果，continue loop
      OutputItemDone(message) → 记入 history，break
      Completed → emit TurnComplete
```

### TurnContext

真实 `TurnContext`（`turn_context.rs`）持有本 turn 的 model info、cwd、sandbox、cancellation token 等。教学版用 `{ subId, model }` 简化。

### 取消与错误

`CancellationToken` 可在 Interrupt 时取消 stream；错误 emit `EventMsg::Error` 而非 panic——与 ch01 一致。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/session/turn.rs:151](../../../../codex/codex-rs/core/src/session/turn.rs#L151) | [codex/codex-rs/core/src/session/turn.rs:175](../../../../codex/codex-rs/core/src/session/turn.rs#L175) | `run_turn` 的签名，以及采样前的 compact。函数体很长，循环在后面 |
| [codex/codex-rs/core/src/session/turn.rs:348](../../../../codex/codex-rs/core/src/session/turn.rs#L348) | [codex/codex-rs/core/src/session/turn.rs:349](../../../../codex/codex-rs/core/src/session/turn.rs#L349) | 一轮采样结束后看 `needs_follow_up`，为真就再采样 |
| [codex/codex-rs/core/src/session/turn_context.rs:115](../../../../codex/codex-rs/core/src/session/turn_context.rs#L115) | [codex/codex-rs/core/src/session/turn_context.rs:132](../../../../codex/codex-rs/core/src/session/turn_context.rs#L132) | `TurnContext` 开头：`sub_id`、`config`、`model_info`。cwd 在后面，今天先不读 |
| [codex/codex-rs/core/src/stream_events_utils.rs:287](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L287) | [codex/codex-rs/core/src/stream_events_utils.rs:297](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L297) | `handle_output_item_done` 把一条模型输出交给 `build_tool_call` |

## 教学代码导读

`code/src/index.ts` 实现：

1. 精简 `CodexThread` + event emitter；
2. `FauxModel` 支持两阶段：reasoning deltas → assistant message（无 tool）；
3. `runTurn`：while 循环 + function_call stub + 向 thread emit 事件；
4. 演示完整 `submit → runTurn → nextEvent` 路径。

## 运行方式

```bash
cd code
npm install
npx tsx src/index.ts
```

## 动手练习

1. 让 `FauxModel` 在特定 prompt 下返回 `function_call`，实现 stub 执行并把结果 append 到 history 后再采样一次。
2. 对照 `run_turn` 中的 `run_pre_sampling_compact`，思考 compaction 应插在 loop 的哪一步。
3. 给 `runTurn` 传入 `CancellationToken`，Interrupt 时停止 stream 并 emit `TurnAborted`。

## 下一章预告

Turn 的骨架有了。下一章看每一次采样之前，历史、工具契约和 base instructions 怎样装进一份 Prompt。

## 心智模型

**类比**：`run_turn` 更像一场「来回传话的谈判」，不是一次问答——主持人（引擎）先把发言权交给模型，模型可能只是提个要求（`function_call`，比如"帮我查一下这个文件"），主持人就让干活的人（工具）去执行，把结果重新念给模型听，再把发言权交回模型；直到模型说完（普通 assistant message）或不再提要求，这场谈判才结束，主持人才对外宣布 `TurnComplete`。同一个 turn 内 sampling 可能发生很多次，不是"问一次、答一次"。

**心理图像**：

```
┌─> buildPrompt(history, tools) ──> model.stream(prompt)
│                                          │
│    OutputTextDelta ────────────────────> emit AgentMessage(delta)
│    OutputItemDone(function_call) ──────> 执行 tool → append 结果 ─┐
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
    OutputItemDone(message) / Completed ──> emit TurnComplete，跳出循环
```

**与其他章节的关系**：它是 ch01 的 EQ 在 Agent 内部真正的"填表人"；同时也是 ch09 工具契约、ch11 审批、ch13 沙箱三章共同挂载的宿主循环——那几章不是替换 `run_turn`，而是往它的 `function_call` 分支里层层叠加逻辑。

**常见误解**：以为一次 turn 等于一次模型调用 → 正确理解是只要模型持续吐出 `function_call`，`model.stream` 就会被反复调用，直到出现最终 assistant message 或 `Completed` 才收尾。

**自检**：如果模型连续两次都只返回 `function_call` 而不给出文本消息，`run_turn` 里的 `model.stream` 至少会被调用几次？
