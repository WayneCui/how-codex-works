# 第 21 章 Context Compaction 上下文压缩

## 本章目标

理解 token 预算触发的 **auto-compact**：把较早 turn 总结成一条 summary，保留近期 tail，并在 rollout 中留下 `Compacted` checkpoint。

## 问题动机

长会话的 message history 会超过模型的 context window 或配置的 `model_auto_compact_token_limit`。选项有：

- **截断** —— 丢信息，工具链断裂
- **换大窗口模型** —— 贵且仍有上限
- **压缩** —— 用模型总结旧对话，用 summary 替换中间段，保留 system + 最近几轮

Codex 在 `context_window.rs` 计算 `token_limit_reached`，触发 `compact.rs` / `compact_remote.rs` 中的 inline 或 remote compaction task。

## 核心概念讲解

### Token 状态机

`context_window_token_status` 返回：

- `active_context_tokens` — 当前总用量
- `auto_compact_scope_tokens` — 计入 auto-compact 阈值的用量（可只计 prefix 之后）
- `token_limit_reached` — 是否应强制 compact

`token_budget.rs` 在接近阈值时注入 **TokenBudgetReminder**；归零且配置了 fallback prompt 时注入 **AutoCompactFallbackPrompt**。

### 压缩策略

`compact.rs` 中：

- 用 `SUMMARIZATION_PROMPT` 让模型生成 summary
- 产出 `CompactedHistoryMetadata` + replacement history
- 写入 rollout 的 `RolloutItem::Compacted(CompactedItem)`
- Mid-turn vs pre-turn 对 initial context 注入策略不同（`InitialContextInjection` enum）

Remote 路径（`compact_remote.rs`）把压缩请求发到 provider 的 compaction endpoint。

### 教学简化

我们用 **char/4** 启发式估计 token（真实包用 `approx_token_count`），超预算时：

```
[system] + [summary of middle] + [recent tail]
```

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/compact.rs:111](../../../../codex/codex-rs/core/src/compact.rs#L111) | [codex/codex-rs/core/src/compact.rs:122](../../../../codex/codex-rs/core/src/compact.rs#L122) | `run_inline_auto_compact_task` 的签名，以及它用的压缩提示。压缩过程今天不读 |
| [codex/codex-rs/core/src/compact.rs:309](../../../../codex/codex-rs/core/src/compact.rs#L309) | [codex/codex-rs/core/src/compact.rs:317](../../../../codex/codex-rs/core/src/compact.rs#L317) | 压缩自己撞上窗口超限时，丢掉最老的一条再试 |
| [codex/codex-rs/core/src/compact_remote.rs:50](../../../../codex/codex-rs/core/src/compact_remote.rs#L50) | [codex/codex-rs/core/src/compact_remote.rs:55](../../../../codex/codex-rs/core/src/compact_remote.rs#L55) | 远程压缩是另一条入口。这一章先只看名字 |
| [codex/codex-rs/core/src/session/context_window.rs:23](../../../../codex/codex-rs/core/src/session/context_window.rs#L23) | [codex/codex-rs/core/src/session/context_window.rs:34](../../../../codex/codex-rs/core/src/session/context_window.rs#L34) | `context_window_token_status` 算出当前用量和自动压缩的范围 |
| [codex/codex-rs/core/src/session/token_budget.rs:6](../../../../codex/codex-rs/core/src/session/token_budget.rs#L6) | [codex/codex-rs/core/src/session/token_budget.rs:13](../../../../codex/codex-rs/core/src/session/token_budget.rs#L13) | `maybe_record`：功能没开就直接返回 |
| [codex/codex-rs/protocol/src/protocol.rs:3195](../../../../codex/codex-rs/protocol/src/protocol.rs#L3195) | [codex/codex-rs/protocol/src/protocol.rs:3195](../../../../codex/codex-rs/protocol/src/protocol.rs#L3195) | `RolloutItem::Compacted` |
| [codex/codex-rs/protocol/src/protocol.rs:3220](../../../../codex/codex-rs/protocol/src/protocol.rs#L3220) | [codex/codex-rs/protocol/src/protocol.rs:3233](../../../../codex/codex-rs/protocol/src/protocol.rs#L3233) | `CompactedItem`：摘要 `message` 和 `replacement_history`。后面的窗口 id 今天不读 |

## 教学代码导读

`code/src/index.ts`：

1. `estimateTokens` / `historyTokenEstimate` — char/4 估计
2. `shouldAutoCompact(used, limit, buffer)` — 触发判定
3. `maybeCompact(messages, budget, keepTail)` — 保留 head + tail，中间变 summary
4. 演示：8 轮对话压缩前后 token 对比；未超预算时不触发

## 运行方式

```bash
cd code
npm install
npx tsx src/index.ts
```

## 动手练习

1. 把 summary 改成调用真实 LLM（需 API key），对比质量。
2. 实现 `CompactedItem` 写入 JSONL，与 ch20 loader 联读。
3. 阅读 `compact_remote_v2.rs`，列出 remote vs inline 的选择条件（`should_use_remote_compact_task`）。

## 下一章预告

上下文太长时可以折起来。下一章把前面这些层叠成一个不联网的迷你 CLI。
