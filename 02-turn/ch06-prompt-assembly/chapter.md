# 第 6 章 Prompt 装配：一次请求的载荷

## 本章目标

看清 `run_turn` 每一次采样之前，模型真正收到的请求是什么形状：历史条目、`AGENTS.md` 片段、工具契约和 base instructions 怎样各就各位，装进一个 `Prompt`。

## 问题动机

前面几章把 turn、工具、注入都拆开讲了。到真正发请求的这一刻，它们必须同时落进一份载荷。这个组装点决定了模型能看到什么、看不到什么：base instructions 不写在历史里，工具只带契约不带执行体，`AGENTS.md` 是插进来的 developer 片段。

## 核心概念讲解

### 请求的四个部分

`client_common.rs` 里的 `Prompt` 只有几个字段，但每一个都有明确归属：

- `input` — 模型可见条目。用户消息、assistant 消息、`function_call`、`function_call_output`、注入的片段，按进入历史的顺序排列。
- `tools` — 模型可见的工具契约。只有名字、描述和 JSON Schema，没有执行体。
- `base_instructions` — 单独成段的系统指令。它不进 `input`，由客户端在发请求时放到系统位置。
- `parallel_tool_calls` — 本模型是否允许并行工具调用。

### 历史到 input

`history.rs` 的 `for_prompt` 把会话历史变成这次请求的 `input`。真源在这里做模态规整：模型不支持图像就把图像内容剥掉。教学版只保留文本，空消息直接丢掉。

`AGENTS.md` 在第九章已经讲过。它进入历史时是一个 `developer` 角色的消息，正文带 `# AGENTS.md instructions` 标记。所以它出现在 `input` 的中间，而不是开头。

### 工具只带契约

`build_prompt` 把 `router.model_visible_specs()` 填进 `tools`。spec 是第 9 章的 `ToolSpec`：名字、描述、参数 Schema。执行体留在注册表里，不进请求。

### 估算 token

第十一章的压缩用同一处估算。`estimate_token_count_with_base_instructions` 把 base instructions 的字节数也算进去，再逐条加上每个条目。所以 base instructions 越长，留给历史的余地越小。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/client_common.rs:18](../../../../codex/codex-rs/core/src/client_common.rs#L18) | [codex/codex-rs/core/src/client_common.rs:36](../../../../codex/codex-rs/core/src/client_common.rs#L36) | `Prompt`：`input`、`tools`、`parallel_tool_calls`、`base_instructions`。`output_schema` 今天不读 |
| [codex/codex-rs/core/src/session/turn.rs:1143](../../../../codex/codex-rs/core/src/session/turn.rs#L1143) | [codex/codex-rs/core/src/session/turn.rs:1159](../../../../codex/codex-rs/core/src/session/turn.rs#L1159) | `build_prompt` 把这几段装进一个 `Prompt` |
| [codex/codex-rs/core/src/context_manager/history.rs:143](../../../../codex/codex-rs/core/src/context_manager/history.rs#L143) | [codex/codex-rs/core/src/context_manager/history.rs:146](../../../../codex/codex-rs/core/src/context_manager/history.rs#L146) | `for_prompt`：历史变成模型可见的 `input` |
| [codex/codex-rs/core/src/context_manager/history.rs:173](../../../../codex/codex-rs/core/src/context_manager/history.rs#L173) | [codex/codex-rs/core/src/context_manager/history.rs:187](../../../../codex/codex-rs/core/src/context_manager/history.rs#L187) | 估算只加 base instructions 和每条历史。`tools` 不在这个数里 |
| [codex/codex-rs/core/src/context/user_instructions.rs:4](../../../../codex/codex-rs/core/src/context/user_instructions.rs#L4) | [codex/codex-rs/core/src/context/user_instructions.rs:20](../../../../codex/codex-rs/core/src/context/user_instructions.rs#L20) | AGENTS.md 片段角色是 `user`，标记是 `# AGENTS.md instructions` 和 `</INSTRUCTIONS>` |

## 教学代码导读

`code/src/index.ts`：

1. `forPrompt` — 历史到 input 的教学形状
2. `agentsMdFragment` — developer 片段，按字节截断
3. `buildPrompt` — 把四部分装进 `Prompt`
4. 打印：input 列表、工具契约、base instructions、估算 token

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 给 `tools` 加一个 `apply_patch`，看 `input` 不变、`tools` 变长。
2. 把 base instructions 换成空串，看估算 token 掉多少。
3. 在 `forPrompt` 里跳过 role 为 `developer` 的条目，看 AGENTS.md 从 input 里消失。

## 下一章预告

请求发出去之后，模型回来的是一串字节。下一章看这串字节怎样被解析成结构化的 `ResponseEvent`。
