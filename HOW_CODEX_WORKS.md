# How Codex Works

> 不要从「又一个 CLI Agent」开始——从 SQ/EQ 协议与 `run_turn` 往上叠。

总览：[`README.md`](./README.md) · 一键冒烟：[`verify-all.sh`](./verify-all.sh)

```bash
cd ch01-sq-eq-protocol/code && npm start
./verify-all.sh
```

对照源码：`agent-projects/codex/codex-rs/`（**Rust 真源**）。本电子书教学代码为 **TypeScript** 切片，便于与 How Pi / How Claude Code 同栈阅读。

**约定：** 不修改 Codex 原仓库；章末「对照真实源码」指向 `codex-rs` 路径。

---

## 目录

- [第 01 章 SQ/EQ 协议](./ch01-sq-eq-protocol/chapter.md)
- [第 02 章 CodexThread](./ch02-codex-thread/chapter.md)
- [第 03 章 Model stream](./ch03-model-stream/chapter.md)
- [第 04 章 run_turn 主循环](./ch04-turn-loop/chapter.md)
- [第 05 章 工具契约](./ch05-tool-contract/chapter.md)
- [第 06 章 Shell / Exec](./ch06-shell-exec/chapter.md)
- [第 07 章 审批管道](./ch07-approvals/chapter.md)
- [第 08 章 沙箱策略](./ch08-sandbox-policy/chapter.md)
- [第 09 章 AGENTS.md 上下文](./ch09-agents-md-context/chapter.md)
- [第 10 章 Rollout JSONL](./ch10-rollout-jsonl/chapter.md)
- [第 11 章 Compact](./ch11-compact/chapter.md)
- [第 12 章 迷你 CLI](./ch12-mini-cli/chapter.md)

---

# 开篇：协议先于 UI

Codex 可教学的主线不是 TUI 外观，而是客户端与 Agent 之间的异步契约：

```text
Submission Queue (SQ)  ──用户/CLI 提交──▶  Agent
Event Queue (EQ)       ◀──增量事件──────  Agent
```

在此之上：

```text
CodexThread（会话 façade）
  → Model stream（Responses 风格事件）
    → run_turn（真正的引擎）
      → Tools → Exec → Approvals → Sandbox
        → AGENTS.md 注入 → Rollout 落盘 → Compact
          → Mini CLI 拼装
```

UI（TUI/IDE）只是 SQ/EQ 的又一个入口。

---

## 核心洞见

1. **Thread 是 façade**：对外 `submit` / `nextEvent`；对内驱动 turn。  
2. **Turn 才是引擎**：模型流、工具调用、审批与截断都发生在 `run_turn` 生命周期内。  
3. **工具是数据**：`ToolDefinition` / Router / Result 三件套，先契约后实现。  
4. **危险操作有门**：Approvals 把「能不能跑」从 Exec 里拆出来。  
5. **沙箱是策略变换**：在 spawn 前改环境/参数，而不是事后补救。  
6. **Rollout 是真相**：JSONL 可 resume；内存只是缓存。  
7. **Compact 保预算**：上下文不是无限 append。

---


## 章节导读

| 章 | 你应带走的一句话 |
|----|------------------|
| 01 | SQ/EQ 是异步双队列，不是「函数直接返回最终答案」。 |
| 02 | CodexThread 隐藏队列细节，暴露会话级 API。 |
| 03 | Model 侧产出增量事件流，供 turn 消费。 |
| 04 | 一个 turn = 模型 ↔ 工具的多轮，直到停。 |
| 05 | 工具先有 schema/router，再挂 shell 等实现。 |
| 06 | Exec 要处理 spawn、合并输出与截断。 |
| 07 | 审批是独立管道：拒绝则不进入危险 Exec。 |
| 08 | SandboxPolicy 在执行前改写约束。 |
| 09 | AGENTS.md 有界发现与注入，防上下文爆炸。 |
| 10 | Rollout JSONL 支持审计与 resume。 |
| 11 | Compact 在超预算时折叠历史。 |
| 12 | Mini CLI 把以上层叠成可交互容器（可用 `--yes` 一次性跑）。 |

---

## 心智模型速查

| 章 | 心智模型（一句话类比） |
|----|----------------------|
| 01 SQ/EQ 协议 | 餐厅「下单纸条 + 叫号出餐」：submit 只是挂号入队，结果要按 id 反复 nextEvent 领。 |
| 04 run_turn 主循环 | 来回传话的谈判：模型提要求（function_call）就叫工具去办，直到模型说完才收尾成 TurnComplete。 |
| 07 审批管道 | 机场安检口：危险命令要走独立的「申报 → 人工决策 → 放行/扣留」通道，与 Exec 本身解耦。 |
| 08 沙箱策略 | 门禁卡分级：SandboxPolicy 在 spawn **前**编译成权限表，物理锁死能碰的房间，而非事后巡逻。 |

---

## 源码地图（Rust 真源 · 示意）

```
codex-rs/core/src/…          # thread / turn / tools
codex-rs/protocol/…          # SQ/EQ 类型
codex-rs/exec/…              # shell / sandbox 相关
codex-rs/cli/ / tui/         # 入口
```

教学目录 `chNN-*/code/` 用 TypeScript 复刻最小子集；字段名可能缩短，以 Rust 为准。

---

## 工程插章

1. **先跑 ch01–ch04**：没有沙箱也能理解引擎。  
2. **ch12 用 one-shot**：`npm start -- --yes "list files"`，避免交互挂起。  
3. **对照 protocol 类型**：事件枚举比 UI 字符串稳定。  
4. **Rollout 打开看一眼**：resume 是否可信取决于落盘是否完整。

---

## 验证

```bash
./verify-all.sh
# 期望：12/12 OK（ch12 以 --yes one-shot 冒烟）
```

*全文完。返回 [README.md](./README.md)。*
