# 第 20 章 Rollout JSONL 持久化

## 本章目标

理解 Codex 如何把会话事件 **append-only** 写入 `.jsonl`，以及如何通过 `load_rollout_items` **replay** 恢复 thread 历史，实现 resume / fork。

## 问题动机

Agent 会话跨越多次 turn、工具调用、 compaction checkpoint。内存态 Session 进程退出即失。需要：

- **可审计**：每行 JSON 可 `jq` 检视
- **可恢复**：重启 CLI 从 rollout 继续
- **可 fork**：复制 rollout 开新 thread

Codex 选用 JSONL（每行一个 `RolloutLine`）而非 SQLite 存消息体——写入简单、crash-safe（append），复杂索引另用 state DB。

## 核心概念讲解

### RolloutLine 结构

每行 JSON：

```json
{ "timestamp": "...", "item": { "type": "session_meta", "payload": { ... } } }
```

`item` 是 tagged enum **`RolloutItem`**：

| variant | 含义 |
|---------|------|
| `session_meta` | 会话元数据（thread id、cwd、originator…） |
| `response_item` | 模型可见的消息 / 工具调用 |
| `compacted` | 压缩 checkpoint |
| `turn_context` | turn 级配置快照 |
| `world_state` | AGENTS.md 等 world state 基线 |
| `event_msg` | UI / 遥测事件 |

### SessionMeta 与 ThreadId

文件**第一行**通常是 `SessionMeta`；`load_rollout_items` 用**首个** SessionMeta 的 `meta.id` 作为 canonical thread id（fork 场景后续 SessionMeta 可能来自父 thread）。

### RolloutRecorder

`recorder.rs` 中 `RolloutRecorder` 通过 channel 把 `RolloutItem` 交给后台 writer task，支持 `AddItems` / `Flush` / `Shutdown`。教学版简化为同步 `appendFile`。

### Resume 流程

```
load_rollout_items(path)
  → Vec<RolloutItem>
  → get_rollout_history → InitialHistory::Resumed
  → Session 重建 message history + world state
```

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/protocol/src/protocol.rs:3057](../../../../codex/codex-rs/protocol/src/protocol.rs#L3057) | [codex/codex-rs/protocol/src/protocol.rs:3066](../../../../codex/codex-rs/protocol/src/protocol.rs#L3066) | `SessionMeta` 开头：`id`、`forked_from_id`、`cwd`、`originator`。`parent_thread_id` 和后面的窗口字段今天不读 |
| [codex/codex-rs/protocol/src/protocol.rs:3186](../../../../codex/codex-rs/protocol/src/protocol.rs#L3186) | [codex/codex-rs/protocol/src/protocol.rs:3199](../../../../codex/codex-rs/protocol/src/protocol.rs#L3199) | `RolloutItem`。标签是 `type`，内容是 payload。多出来的两个 `InterAgentCommunication` 只看名字 |
| [codex/codex-rs/protocol/src/protocol.rs:3380](../../../../codex/codex-rs/protocol/src/protocol.rs#L3380) | [codex/codex-rs/protocol/src/protocol.rs:3386](../../../../codex/codex-rs/protocol/src/protocol.rs#L3386) | `RolloutLine`：时间、序号，然后摊平一笔 `RolloutItem` |
| [codex/codex-rs/rollout/src/recorder.rs:85](../../../../codex/codex-rs/rollout/src/recorder.rs#L85) | [codex/codex-rs/rollout/src/recorder.rs:89](../../../../codex/codex-rs/rollout/src/recorder.rs#L89) | `RolloutRecorder`：一条发送通道加一个写任务 |
| [codex/codex-rs/rollout/src/recorder.rs:982](../../../../codex/codex-rs/rollout/src/recorder.rs#L982) | [codex/codex-rs/rollout/src/recorder.rs:989](../../../../codex/codex-rs/rollout/src/recorder.rs#L989) | `load_rollout_items` 按行把文件读回 `RolloutItem`。解析细节今天不读 |
| [codex/codex-rs/rollout/src/recorder.rs:1047](../../../../codex/codex-rs/rollout/src/recorder.rs#L1047) | [codex/codex-rs/rollout/src/recorder.rs:1054](../../../../codex/codex-rs/rollout/src/recorder.rs#L1054) | `get_rollout_history` 把这些条目收成恢复时用的 `InitialHistory` |
| [codex/codex-rs/tui/src/session_resume.rs:107](../../../../codex/codex-rs/tui/src/session_resume.rs#L107) | [codex/codex-rs/tui/src/session_resume.rs:107](../../../../codex/codex-rs/tui/src/session_resume.rs#L107) | TUI 恢复前决定用哪个 cwd。选择器界面今天不读 |

## 教学代码导读

`code/src/index.ts`：

1. `RolloutRecorder` — `init(meta)` + `append(item)` 写 JSONL
2. `loadRollout(path)` — 解析各行，提取 `SessionMeta` 与 message 历史
3. `resumeAndContinue` — 在已有文件末尾追加新 user/assistant turn
4. 演示：完整 write → load replay → resume

输出临时目录路径，可用 `cat` / `jq` 查看 JSONL。

## 运行方式

```bash
cd code
npm install
npx tsx src/index.ts
```

## 动手练习

1. 在 loader 中识别 `compacted` item，打印 summary 文本。
2. 模拟 parse error 行（损坏 JSON），统计 `parse_errors` 如真实 `load_rollout_items`。
3. 阅读 `codex-rs/tui/src/resume_picker.rs`，理解用户如何从 rollout 列表选 session。

## 下一章预告

Rollout 让会话「存得住」。当 context **太长**装不下模型窗口时，需要 **compaction** —— 下一章。
