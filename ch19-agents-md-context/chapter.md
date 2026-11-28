# 第 19 章 AGENTS.md 与上下文注入

## 本章目标

理解 Codex 如何把项目级 `AGENTS.md` 发现、有界读取，并作为 **ContextualUserFragment** 注入模型 prompt——增量更新、有界大小、不重写历史。

## 问题动机

Coding Agent 需要「项目约定」：测试怎么跑、目录结构、禁止改哪些文件。把这些写进每次用户消息不现实；塞进 system prompt 又无法随 cwd 变化。Codex 的方案是：

1. 从 cwd **向上**定位项目根（默认 `.git` 标记）
2. 收集从项目根到 cwd 路径上所有 `AGENTS.md`，按层级拼接
3. 注入为带 `directory` 元数据的 user 片段，且仅在内容变化时追加 diff

这样模型始终看到与当前工作目录匹配的项目文档，又不会无限膨胀 context。

## 核心概念讲解

### 向上发现与有界读取

`agents_md.rs` 的核心流程：

```
cwd → 找 project root（.git 等 marker）
    → 收集 root..cwd 链上的 AGENTS.md
    → 按 project_doc_max_bytes 截断总字节
    → 多文件用 --- project-doc --- 分隔
```

### ContextualUserFragment

`context/world_state/agents_md.rs` 把加载结果包装成 **WorldState 的一个 section**：

- 首次出现：直接注入完整 AGENTS 文本
- 内容变更：前缀 `These AGENTS.md instructions replace all previously provided...`
- 内容移除：注入 removal notice
- **未变化**：`render_diff` 返回 `None` —— **不重写历史**

这就是「incremental context」：只追加 diff 片段，不回去改旧 turn 里的 message。

### AgentsMdManager 缓存

`agents_md_manager.rs` 按 `TurnEnvironmentSelection` 缓存 discovery 结果；环境未变则跳过重复 IO。

## 对照真实源码

| 路径 | 符号 |
|------|------|
| `codex-rs/core/src/agents_md.rs` | `read_agents_md`, `load_project_instructions`, `DEFAULT_AGENTS_MD_FILENAME` |
| `codex-rs/core/src/agents_md_manager.rs` | `AgentsMdManager::refresh`, `get_loaded` |
| `codex-rs/core/src/context/world_state/agents_md.rs` | `AgentsMdState`, `render_diff`, `ContextualUserFragment` |
| `codex-rs/core/src/context/` | `UserInstructions`, fragment → `ResponseItem` 转换 |
| `AGENTS.md`（仓库根） | 真实 Codex 项目的 agent 指令示例 |

## 教学代码导读

`code/src/index.ts` 实现：

1. `collectAgentsMdPaths(cwd)` — fixture 树中从根到 subdir 收集 AGENTS.md
2. `loadAgentsMdContent(paths, maxBytes)` — 有界拼接
3. `toContextualFragment` / `renderAgentsMdDiff` — 增量注入语义
4. `buildPrompt(system, user, fragment)` — 组装 system + AGENTS 片段 + 用户消息
5. 演示：正常预算 vs 80 字节截断；unchanged、updated、removed 三种 diff。removed 直接把 `current` 传成 `null`，表示这一轮发现不到 AGENTS.md

Fixture 目录：`code/src/fixtures/project/{AGENTS.md, subdir/AGENTS.md}`

## 运行方式

```bash
cd code
npm install
npx tsx src/index.ts
```

## 动手练习

1. 在 fixture 中增加 `AGENTS.override.md` 优先级逻辑（真实包有 `LOCAL_AGENTS_MD_FILENAME`）。
2. 实现 `project_root_markers` 为空时「只读 cwd 一层」的分支。
3. 阅读真实 `LoadedAgentsMd::contextual_user_fragment`，对比教学版 `directory` 字段含义。

## 下一章预告

AGENTS.md 解决了「静态项目上下文」。下一章看 **会话级持久化**：append-only JSONL rollout，断点续聊靠 replay。
