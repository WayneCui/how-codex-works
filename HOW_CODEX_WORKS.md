# How Codex Works

> 不要从「又一个 CLI Agent」开始——从 SQ/EQ 协议与 `run_turn` 往上叠。

总览：[`README.md`](./README.md) · 一键冒烟：[`verify-all.sh`](./verify-all.sh)

```bash
cd 01-session/ch01-sq-eq-protocol/code && npm start
./verify-all.sh
```

对照源码：`agent-projects/codex/codex-rs/`（**Rust 真源**）。本电子书教学代码为 **TypeScript** 切片，便于与 How Pi / How Claude Code 同栈阅读。

**约定：** 不修改 Codex 原仓库；章末「对照真实源码」指向 `codex-rs` 路径。

---

## 目录

五个部分，章号全书连续。

### [第一部分 会话入口](./01-session/README.md)

- [第 1 章 SQ/EQ 协议](./01-session/ch01-sq-eq-protocol/chapter.md)
- [第 2 章 CodexThread](./01-session/ch02-codex-thread/chapter.md)
- [第 3 章 app server](./01-session/ch03-app-server/chapter.md)

### [第二部分 采样引擎](./02-turn/README.md)

- [第 4 章 Model stream](./02-turn/ch04-model-stream/chapter.md)
- [第 5 章 run_turn 主循环](./02-turn/ch05-turn-loop/chapter.md)
- [第 6 章 Prompt 装配](./02-turn/ch06-prompt-assembly/chapter.md)
- [第 7 章 SSE 事件](./02-turn/ch07-model-stream-events/chapter.md)
- [第 8 章 重试](./02-turn/ch08-retry-error-recovery/chapter.md)

### [第三部分 工具与安全](./03-tools/README.md)

契约与门禁：

- [第 9 章 工具契约](./03-tools/ch09-tool-contract/chapter.md)
- [第 10 章 命令分级](./03-tools/ch10-exec-policy/chapter.md)
- [第 11 章 审批](./03-tools/ch11-approvals/chapter.md)
- [第 12 章 Guardian](./03-tools/ch12-guardian/chapter.md)

沙箱与执行：

- [第 13 章 沙箱策略](./03-tools/ch13-sandbox-policy/chapter.md)
- [第 14 章 Shell / Exec](./03-tools/ch14-shell-exec/chapter.md)
- [第 15 章 沙箱外重试](./03-tools/ch15-sandbox-retry/chapter.md)
- [第 16 章 apply_patch](./03-tools/ch16-apply-patch/chapter.md)

回到模型：

- [第 17 章 工具结果回注](./03-tools/ch17-tool-results-to-sampling/chapter.md)
- [第 18 章 MCP](./03-tools/ch18-mcp-tools/chapter.md)

### [第四部分 上下文](./04-context/README.md)

- [第 19 章 AGENTS.md](./04-context/ch19-agents-md-context/chapter.md)
- [第 20 章 Rollout JSONL](./04-context/ch20-rollout-jsonl/chapter.md)
- [第 21 章 Compact](./04-context/ch21-compact/chapter.md)

### [第五部分 总装](./05-assembly/README.md)

- [第 22 章 迷你 CLI](./05-assembly/ch22-mini-cli/chapter.md)
- [第 23 章 实况闭环](./05-assembly/ch23-live-loop/chapter.md)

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
  → app server（turn/start）
    → run_turn
      → Prompt → SSE → 重试
        → 命令分级 → 审批 → Guardian → 沙箱 → shell / apply_patch
          → 结果回注 → MCP 发布冻结目录
            → AGENTS.md → Rollout → Compact
              → 迷你 CLI → 实况闭环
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
| 03 | CLI / TUI 用 app server 把 `turn/start` 送进 core。 |
| 04 | Model 侧产出增量事件流，供 turn 消费。 |
| 05 | 一个 turn = 模型 ↔ 工具的多轮，直到停。 |
| 06 | 每次采样前，历史、工具契约和 base instructions 装进 Prompt。 |
| 07 | SSE 字节流解析成文本 delta、工具调用和完成。 |
| 08 | 流失败按错误种类重试，上下文超限不重试。 |
| 09 | 工具先有 schema/router，再挂实现。 |
| 10 | 命令先分成 Allow / Prompt / Forbidden，再决定问不问。 |
| 11 | 审批是独立管道：拒绝则不进入执行。 |
| 12 | Guardian 可以代替用户做这次复查。 |
| 13 | SandboxPolicy 在执行前改写约束。 |
| 14 | Shell 要处理 spawn、合并输出与截断。 |
| 15 | 沙箱拒绝后，满足条件才到沙箱外再跑一次。 |
| 16 | apply_patch 先判断自动落地、询问或拒绝。 |
| 17 | 工具结果写回历史，触发下一次采样。 |
| 18 | MCP 先发布一份冻结目录，再用 `mcp__` 名字走进同一条分发；调用前按服务器审批。 |
| 19 | AGENTS.md 有界发现与注入。 |
| 20 | Rollout JSONL 支持审计与 resume。 |
| 21 | Compact 在超预算时折叠历史。 |
| 22 | 迷你 CLI 把以上层叠成可交互容器（可用 `--yes` 一次性跑）。 |
| 23 | 同一条链打到真实模型。 |

---

## 心智模型速查

| 章 | 心智模型（一句话类比） |
|----|----------------------|
| 01 SQ/EQ 协议 | 餐厅「下单纸条 + 叫号出餐」：submit 只是挂号入队，结果要按 id 反复 nextEvent 领。 |
| 05 run_turn 主循环 | 来回传话的谈判：模型提要求（function_call）就叫工具去办，直到模型说完才收尾成 TurnComplete。 |
| 11 审批管道 | 机场安检口：危险命令要走独立的「申报 → 人工决策 → 放行/扣留」通道，与 Exec 本身解耦。 |
| 13 沙箱策略 | 门禁卡分级：SandboxPolicy 在 spawn **前**编译成权限表，物理锁死能碰的房间，而非事后巡逻。 |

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

1. **先跑第一、二部分**：没有沙箱也能理解引擎；ch05 对照 `turn.rs`。  
2. **ch22 用 one-shot**：在 `05-assembly/ch22-mini-cli/code` 里 `npm start -- --yes "list files"`，避免交互挂起。  
3. **对照 protocol 类型**：事件枚举比 UI 字符串稳定。  
4. **Rollout 打开看一眼**：resume 是否可信取决于落盘是否完整。

---

## 验证

```bash
./verify-all.sh
# 期望：22 章 OK，ch23 跳过（实况闭环要自己配密钥跑）
```

*全文完。返回 [README.md](./README.md)。*
