# How Codex Works

一套 step-by-step 电子书：每章讲清一个概念，并附**独立可运行的教学代码目录**。对照源码来自 [openai/codex](https://github.com/openai/codex)（本地：`agent-projects/codex`）。

> 写法选择：**按调用链循序渐进**（而非 8000+ commit 逐条复述）。主线是  
> `协议 → 会话 → app server → 采样 → 工具与安全 → 上下文 → 迷你 CLI → 实况闭环`。

教学代码使用 **TypeScript**（与 How Pi Works / How Claude Code Works 同栈），真实实现以 **Rust**（`codex-rs/`）为准。


叙事总览：[`HOW_CODEX_WORKS.md`](./HOW_CODEX_WORKS.md) · 一键冒烟：[`verify-all.sh`](./verify-all.sh)

---

## 阅读顺序

文件夹编号就是阅读顺序。

| 章 | 目录 | 主题 |
|----|------|------|
| 1 | [ch01-sq-eq-protocol](./ch01-sq-eq-protocol/) | Submission Queue / Event Queue |
| 2 | [ch02-codex-thread](./ch02-codex-thread/) | CodexThread 会话 façade |
| 3 | [ch03-app-server](./ch03-app-server/) | app server：CLI / TUI 与 core |
| 4 | [ch04-model-stream](./ch04-model-stream/) | ResponseStream 事件类型 |
| 5 | [ch05-turn-loop](./ch05-turn-loop/) | `run_turn` 主循环 |
| 6 | [ch06-prompt-assembly](./ch06-prompt-assembly/) | Prompt 装配 |
| 7 | [ch07-model-stream-events](./ch07-model-stream-events/) | SSE 字节流到事件 |
| 8 | [ch08-retry-error-recovery](./ch08-retry-error-recovery/) | 采样失败与重试 |
| 9 | [ch09-tool-contract](./ch09-tool-contract/) | 工具契约与 Router |
| 10 | [ch10-exec-policy](./ch10-exec-policy/) | 命令分级 |
| 11 | [ch11-approvals](./ch11-approvals/) | 审批 |
| 12 | [ch12-guardian](./ch12-guardian/) | Guardian 自动复查 |
| 13 | [ch13-sandbox-policy](./ch13-sandbox-policy/) | 沙箱策略 |
| 14 | [ch14-shell-exec](./ch14-shell-exec/) | Shell spawn 与截断 |
| 15 | [ch15-sandbox-retry](./ch15-sandbox-retry/) | 沙箱外重试 |
| 16 | [ch16-apply-patch](./ch16-apply-patch/) | apply_patch |
| 17 | [ch17-tool-results-to-sampling](./ch17-tool-results-to-sampling/) | 工具结果回注 |
| 18 | [ch18-mcp-tools](./ch18-mcp-tools/) | MCP 工具 |
| 19 | [ch19-agents-md-context](./ch19-agents-md-context/) | AGENTS.md |
| 20 | [ch20-rollout-jsonl](./ch20-rollout-jsonl/) | Rollout JSONL |
| 21 | [ch21-compact](./ch21-compact/) | Compact |
| 22 | [ch22-mini-cli](./ch22-mini-cli/) | 不联网的迷你 CLI |
| 23 | [ch23-live-loop](./ch23-live-loop/) | 实况闭环 |

---


### 三条主线洞见

1. **协议先于实现**：先定 SQ/EQ，再挂 TUI / SDK / IDE。
2. **循环是内核，类是壳**：`run_turn` 是引擎；`CodexThread` / `ThreadManager` 是外壳。
3. **安全是分层 Pipeline**：ExecPolicy → Approval → Sandbox transform → Spawn。
4. **上下文只增量、有界**：禁止 history rewrite、无界注入。
5. **Rollout = 真相来源**：磁盘 session 日志支撑 resume / fork / compact。

---

## 如何使用每一章

1. 读 `chNN-.../chapter.md`
2. 进入 `code/`：

```bash
cd code
npm install
npx tsx src/index.ts
```

3. 完成「动手练习」
4. 打开 monorepo 里标注的真实文件对照

第 1–22 章的教学代码默认是本地模拟，无需 API Key。第 22 章可以带参数一次性跑：

```bash
npx tsx src/index.ts --yes "list files"
```

---

## 与 monorepo 的关系

```
ebooks/how-codex-works/   ← 本系列（教学）
codex/codex-rs/           ← 生产源码（对照）
codex/codex-cli/           ← npm 包装层
codex/sdk/                ← TypeScript / Python SDK
```

电子书**不**修改 `codex`。真实 crate 以仓库为准；教学代码为学习切片，API 名称有意缩短。

核心对照入口：

| 概念 | 真实路径 |
|------|----------|
| 协议 | `codex-rs/protocol/src/protocol.rs` |
| 会话 façade | `codex-rs/core/src/codex_thread.rs` |
| Turn 引擎 | `codex-rs/core/src/session/turn.rs` |
| 模型客户端 | `codex-rs/core/src/client.rs` |
| 工具 | `codex-rs/tools/`、`codex-rs/core/src/tools/` |
| 沙箱 | `codex-rs/sandboxing/` |
| Rollout | `codex-rs/rollout/` |
| TUI / CLI | `codex-rs/tui/`、`codex-rs/cli/` |

---

## 建议学时

| 段落 | 粗估 | 建议多花时间 |
|------|------|--------------|
| ch01–05（协议 / 会话 / app server / 事件流 / turn） | 1 天 | ch01 是地基，ch05 对照 `turn.rs` |
| ch06–08（装配 / SSE / 重试） | 0.5 天 | |
| ch09–18（工具与安全） | 1.5–2 天 | 命令分级、审批、沙箱、沙箱外重试 |
| ch19–21（AGENTS.md / rollout / compact） | 0.5–1 天 | |
| ch22–23（迷你 CLI / 实况闭环） | 0.5 天 | 第 23 章需要 `DEEPSEEK_API_KEY` |

合计约 **4–6 天**。从 ch01 开始；若已熟悉 LLM tool-loop，可从 ch05 跳读。

---

## 还没写进本书的部分

app server、MCP、命令分级、Guardian、沙箱外重试和 `apply_patch` 已经在第 3、10–16、18 章。若再开分册，剩下的是 TUI 怎么画事件、skills / hooks，以及 Seatbelt / Landlock 的后端细节。
