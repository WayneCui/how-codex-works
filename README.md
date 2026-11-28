# How Codex Works

一套 step-by-step 电子书：每章讲清一个概念，并附**独立可运行的教学代码目录**。对照源码来自 [openai/codex](https://github.com/openai/codex)（本地：`agent-projects/codex`）。

> 写法选择：**按调用链循序渐进**（而非 8000+ commit 逐条复述）。主线是  
> `Protocol (SQ/EQ) → Thread → Model stream → Turn loop → Tools → Exec → Approvals → Sandbox → Context → Rollout → Compact → Mini CLI`。

教学代码使用 **TypeScript**（与 How Pi Works / How Claude Code Works 同栈），真实实现以 **Rust**（`codex-rs/`）为准。


叙事总览：[`HOW_CODEX_WORKS.md`](./HOW_CODEX_WORKS.md) · 一键冒烟：[`verify-all.sh`](./verify-all.sh)

---

## 阅读顺序

```
ch01 SQ/EQ 协议          客户端与 Agent 的异步契约
  → ch02 CodexThread     会话 façade（submit / nextEvent）
    → ch03 Model stream  Responses 风格事件流
      → ch04 Turn loop   真正的引擎：run_turn
        → ch05 Tool 契约  Definition → Router → Result
          → ch06 Shell    spawn + 截断
            → ch07 Approvals  危险操作人工门
              → ch08 Sandbox  策略变换后再执行
                → ch09 AGENTS.md  有界上下文注入
                  → ch10 Rollout  JSONL 真相来源
                    → ch11 Compact  超预算压缩
                      → ch12 Mini CLI  拼成完整容器
```

| 章 | 目录 | 主题 |
|----|------|------|
| 1 | [ch01-sq-eq-protocol](./ch01-sq-eq-protocol/) | Submission Queue / Event Queue |
| 2 | [ch02-codex-thread](./ch02-codex-thread/) | CodexThread 会话 façade |
| 3 | [ch03-model-stream](./ch03-model-stream/) | Faux Model / ResponseStream |
| 4 | [ch04-turn-loop](./ch04-turn-loop/) | `run_turn` 主循环 |
| 5 | [ch05-tool-contract](./ch05-tool-contract/) | ToolDefinition + Router |
| 6 | [ch06-shell-exec](./ch06-shell-exec/) | Shell spawn 与输出截断 |
| 7 | [ch07-approvals](./ch07-approvals/) | ExecApproval 审批管道 |
| 8 | [ch08-sandbox-policy](./ch08-sandbox-policy/) | SandboxPolicy 策略变换 |
| 9 | [ch09-agents-md-context](./ch09-agents-md-context/) | AGENTS.md 发现与有界注入 |
| 10 | [ch10-rollout-jsonl](./ch10-rollout-jsonl/) | Rollout JSONL 持久化 / resume |
| 11 | [ch11-compact](./ch11-compact/) | Token 预算与 compact |
| 12 | [ch12-mini-cli](./ch12-mini-cli/) | 迷你 CLI：全书汇总 |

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

教学代码默认 **faux / mock**，无需 API Key。ch12 支持：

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
| ch01–03（协议 / Thread / Model） | 0.5–1 天 | ch01 SQ/EQ 是全书地基 |
| ch04（Turn loop） | 0.5 天 | **核心引擎**，对照 `turn.rs` 多看一眼 |
| ch05–06（Tool / Shell） | 0.5–1 天 | |
| ch07–08（Approvals / Sandbox） | 0.5–1 天 | 安全分层，可与真实 `sandboxing/` 对照 |
| ch09–11（Context / Rollout / Compact） | 0.5–1 天 | |
| ch12（Mini CLI） | 0.5 天 | 汇总验证 |

合计约 **3–5 天**。从 ch01 开始；若已熟悉 LLM tool-loop，可从 ch04 跳读，遇缺口再回翻。

---

## 后续可扩展分册（未写）

若继续深挖，可平行 How Pi Works 分册：

| 分册 | 焦点 |
|------|------|
| How Codex Surfaces Work | TUI 差分渲染、exec JSONL、app-server |
| How Codex Extensibility Works | MCP、skills、hooks、plugins、multi-agent |
| How Codex Sandbox Works | Seatbelt / Landlock / bwrap 实作细节 |
