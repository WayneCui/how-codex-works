# 第 23 章 实况闭环：打到真实模型

## 本章目标

把前面拆开的接头接成一条能跑的链，并且这一次模型是活的：装配请求、发给 OpenAI 兼容接口、解析 SSE、执行工具、把结果写回历史、再采样。

## 问题动机

第 13 到 18 章每一站都用写死的数据把形状演出来。形状对了，但你看不到「模型自己决定要不要调工具」。这一章把同一条链接到网络上。你给一句问题，后面的文本和 `tool_call` 都是接口返回的。

## 核心概念讲解

### 一条链，五个接头

一次提问在这个 CLI 里经过五步：

1. `buildSystemMessage` 加上历史，装进 `messages`。系统指令单独成段，`AGENTS.md` 截断后附在后面，工具只放契约。
2. `buildRequestBody` 把这些变成 JSON，`postChat` 用 `fetch` POST 到 `{OPENAI_BASE_URL}/chat/completions`。
3. `readLiveEvents` 读 SSE。`data:` 后面是一块 JSON。文本增量立刻吐出；工具参数按 index 拼齐，流结束时才交出完整调用。
4. `dispatchTool` 在本地执行。路径必须留在启动时的工作目录里。失败写成一段文字，不把进程打崩。
5. 有工具调用就把 assistant 消息和 `role: "tool"` 的结果推进 `messages`，循环回到第 2 步。没有工具调用就停。

这就好比第 5 章的 turn 循环：模型说完还要工具，这一轮就不结束，结果回来再问一次。

### 协议和 Codex 不一样，接头一样

Codex 走 Responses API，事件名叫 `response.output_text.delta`、`response.output_item.done`。很多兼容服务只稳定提供 Chat Completions 的流：`choices[0].delta.content` 和 `delta.tool_calls`。

本章选后者，所以 `OPENAI_BASE_URL` 指向 OpenAI 或兼容实现都能跑。解析之后仍然只有三类事件：`text.delta`、`tool_call`、`completed`。turn 循环认的就是这三类。

### 工具结果怎样回到下一次请求

Chat Completions 不叫 `function_call_output`。对应物是一条 `role: "tool"` 的消息，用 `tool_call_id` 对上那次调用。下一次 POST 的 `messages` 里，调用和结果相邻。模型看到自己叫过什么、返回了什么，才决定下一句。

未知工具、坏掉的参数、越出工作目录的路径，都变成这段文字返回给模型，相当于真源里的 `RespondToModel`。进程只在缺密钥、HTTP 失败、流本身报错时停下来。

### 这一章刻意没接上的部分

没有 app server，没有审批，没有重试退避，没有 MCP，没有 rollout。采样最多 6 次，避免模型不停调工具。这些在前面的章节里已经分开讲过。这里只让活的模型穿过主干。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/client_common.rs:18](../../../../codex/codex-rs/core/src/client_common.rs#L18) | [codex/codex-rs/core/src/client_common.rs:36](../../../../codex/codex-rs/core/src/client_common.rs#L36) | `Prompt`：`input`、`tools`、`base_instructions`。`output_schema` 今天不读 |
| [codex/codex-rs/core/src/session/turn.rs:1143](../../../../codex/codex-rs/core/src/session/turn.rs#L1143) | [codex/codex-rs/core/src/session/turn.rs:1159](../../../../codex/codex-rs/core/src/session/turn.rs#L1159) | `build_prompt` 把这几段装到一起 |
| [codex/codex-rs/core/src/client.rs:1794](../../../../codex/codex-rs/core/src/client.rs#L1794) | [codex/codex-rs/core/src/client.rs:1827](../../../../codex/codex-rs/core/src/client.rs#L1827) | `stream` 把 Prompt 发给 provider。本章的教学代码走的是 Chat Completions，协议不同，事件仍收成文本和工具调用 |
| [codex/codex-rs/codex-api/src/sse/responses.rs:327](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L327) | [codex/codex-rs/codex-api/src/sse/responses.rs:342](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L342) | `process_responses_event`：文本增量、完成的条目 |
| [codex/codex-rs/codex-api/src/sse/responses.rs:434](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L434) | [codex/codex-rs/codex-api/src/sse/responses.rs:443](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L443) | `response.completed` |
| [codex/codex-rs/codex-api/src/sse/responses.rs:467](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L467) | [codex/codex-rs/codex-api/src/sse/responses.rs:472](../../../../codex/codex-rs/codex-api/src/sse/responses.rs#L472) | 不认识的事件跳过 |
| [codex/codex-rs/core/src/stream_events_utils.rs:287](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L287) | [codex/codex-rs/core/src/stream_events_utils.rs:297](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L297) | `handle_output_item_done` 认出工具调用 |
| [codex/codex-rs/core/src/stream_events_utils.rs:361](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L361) | [codex/codex-rs/core/src/stream_events_utils.rs:367](../../../../codex/codex-rs/core/src/stream_events_utils.rs#L367) | 不能执行的调用写成回给模型的 output |
| [codex/codex-rs/core/src/session/turn.rs:348](../../../../codex/codex-rs/core/src/session/turn.rs#L348) | [codex/codex-rs/core/src/session/turn.rs:349](../../../../codex/codex-rs/core/src/session/turn.rs#L349) | `needs_follow_up` 为真就再采样 |

## 对照本章代码

| 路径 | 符号 |
|------|------|
| `ebooks/how-codex-works/05-assembly/ch23-live-loop/code/src/index.ts:74-90` | `requireConfig`：没有 key 就退出 |
| `ebooks/how-codex-works/05-assembly/ch23-live-loop/code/src/index.ts:113-178` | 系统消息、AGENTS.md、工具契约、请求体 |
| `ebooks/how-codex-works/05-assembly/ch23-live-loop/code/src/index.ts:182-248` | `readLiveEvents`：SSE 字节到三类事件 |
| `ebooks/how-codex-works/05-assembly/ch23-live-loop/code/src/index.ts:250-269` | `postChat`：真正的 HTTP POST |
| `ebooks/how-codex-works/05-assembly/ch23-live-loop/code/src/index.ts:308-325` | `dispatchTool` |
| `ebooks/how-codex-works/05-assembly/ch23-live-loop/code/src/index.ts:329-387` | `sampleUntilDone`：结果写回后再请求 |

## 和模拟章节的差别

| 章 | 模拟时 | 本章 |
|----|--------|------|
| 6 | 在本地拼一个 `Prompt` 并打印 | 同一份材料变成 JSON，POST 出去 |
| 7 | 解析手写的 JSON 行 | 解析 HTTP 响应里的 `data:` 行 |
| 17 | `fauxModelSample` 固定返回 `shell` | 调不调工具由模型决定；结果是 `role: "tool"` |
| 3 | 内存信箱演 app server | 不经过那一层，CLI 直接请求 |
| 8 | 假的流失败两次再成功 | 只处理缺 key、HTTP 错误和流内 `error`；没有退避，也没有换 transport |
| 18 | 假 MCP 注册进同一个表 | 两个本地只读工具走同一个 `dispatchTool` |

事件名字也不同。模拟的第 7 章用 Responses 的 `response.output_text.delta`。这里是 Chat Completions 的 `delta.content` / `delta.tool_calls`。分叉点在解析器，循环后面的形状是对齐的。

## 教学代码导读

`code/src/index.ts`：

1. `requireConfig` — 读环境变量
2. `buildSystemMessage` / `toolSpecs` / `buildRequestBody` — 装配
3. `postChat` + `readLiveEvents` — 请求和解析
4. `dispatchTool` — `list_dir` 与 `read_file`
5. `sampleUntilDone` — 写回历史并决定要不要再采样

## 运行方式

```bash
cd code
npm install
export OPENAI_API_KEY="sk-..."
export OPENAI_BASE_URL="https://api.openai.com/v1"
npx tsx src/index.ts "当前目录里有哪些文件？"
```

交互模式不带问题参数：`npx tsx src/index.ts`。`--model` 覆盖 `OPENAI_MODEL`。

## 动手练习

1. 把 `parallel_tool_calls` 改成 `true`，问一个需要同时列目录和读文件的问题，看一轮里出现几次 `[tool]`。
2. 在工作目录放一份很长的 `AGENTS.md`，看系统消息被截断后模型还能否读到开头。
3. 让模型读一个不存在的路径，确认错误字符串进了下一次请求，而不是进程退出。

## 下一章预告

没有下一章。前一章是不联网的小结，这一章是同一条链的实况。审批、app server、重试和 MCP 的模拟分别在第 11、3、8、18 章。
