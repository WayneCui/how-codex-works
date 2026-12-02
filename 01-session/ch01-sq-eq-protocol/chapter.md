# 第 1 章 SQ/EQ 协议：Submission Queue 与 Event Queue

## 本章目标

实现一个最小的 **Submission Queue / Event Queue** 异步总线：客户端 `submit(Submission)`，Agent 后台消费并 `emit(Event)`；所有响应通过 `id` 与提交关联。失败以 `EventMsg.Error` 表示，**不向消费者 throw**。

## 问题动机

Codex 是长生命周期的 Agent 进程：UI、CLI、App Server 都可能同时向同一会话发指令（用户输入、中断、审批）。若用「一次 RPC 一次 Promise」，调用方很难：

1. **并发提交**多条指令并保持顺序语义；
2. **流式接收**同一 turn 内的多条事件（delta、tool begin/end）；
3. **统一处理失败**——网络错误、模型拒绝、用户中断都应是可序列化事件。

真实 Codex 在 `protocol.rs` 顶部就声明了 SQ/EQ 模式：Submission 进队，Event 出队，`Submission.id` 与 `Event.id` 一一关联。

## 核心概念讲解

### Submission：`{ id, op }`

- `id`：客户端生成的关联 id，后续所有 Event 携带同一 `id`。
- `op`：操作枚举，本章只实现 `UserInput { text }` 与 `Interrupt`。
- 真实协议还有 `client_user_message_id`、`trace` 等字段，教学版省略。

### Event：`{ id, msg }`

- `id`：对应 Submission 的 id。
- `msg`：`EventMsg` 枚举——`TurnStarted`、`AgentMessage`（delta）、`TurnComplete`、`Error`、`TurnAborted` 等。

### 双队列 + 等待者

与 pi-ai 的 `EventStream` 类似，SQ/EQ 内部各维护：

- 队列：尚未被消费的条目；
- `waiting`：正在 `await` 的 resolve 回调。

`submit` 若有等待中的 Agent 则直接交付，否则入队；`nextEvent` 对称。

### 失败不抛

Agent 处理 Submission 时若出错，应 `emit({ id, msg: { type: "Error", message } })`，而不是让 `nextEvent()` reject。这样 UI 层只需 `for await` 事件，终态看 `TurnComplete` 或 `Error`。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/protocol/src/protocol.rs:176](../../../../codex/codex-rs/protocol/src/protocol.rs#L176) | [codex/codex-rs/protocol/src/protocol.rs:185](../../../../codex/codex-rs/protocol/src/protocol.rs#L185) | `Submission`：`id`、`op`。后面的 trace 字段今天不读 |
| [codex/codex-rs/protocol/src/protocol.rs:522](../../../../codex/codex-rs/protocol/src/protocol.rs#L522) | [codex/codex-rs/protocol/src/protocol.rs:527](../../../../codex/codex-rs/protocol/src/protocol.rs#L527) | `Op::Interrupt`。变体几十个，先只看这一支 |
| [codex/codex-rs/protocol/src/protocol.rs:550](../../../../codex/codex-rs/protocol/src/protocol.rs#L550) | [codex/codex-rs/protocol/src/protocol.rs:553](../../../../codex/codex-rs/protocol/src/protocol.rs#L553) | `Op::UserInput` 的 `items`。schema 和 metadata 今天不读 |
| [codex/codex-rs/protocol/src/protocol.rs:1261](../../../../codex/codex-rs/protocol/src/protocol.rs#L1261) | [codex/codex-rs/protocol/src/protocol.rs:1266](../../../../codex/codex-rs/protocol/src/protocol.rs#L1266) | `Event`：`id` 对上那次 Submission，`msg` 是 `EventMsg` |
| [codex/codex-rs/protocol/src/protocol.rs:1279](../../../../codex/codex-rs/protocol/src/protocol.rs#L1279) | [codex/codex-rs/protocol/src/protocol.rs:1281](../../../../codex/codex-rs/protocol/src/protocol.rs#L1281) | `EventMsg` 开头是 `Error`。枚举很长，接着跳下面三处 |
| [codex/codex-rs/protocol/src/protocol.rs:1323](../../../../codex/codex-rs/protocol/src/protocol.rs#L1323) | [codex/codex-rs/protocol/src/protocol.rs:1323](../../../../codex/codex-rs/protocol/src/protocol.rs#L1323) | `TurnStarted` |
| [codex/codex-rs/protocol/src/protocol.rs:1332](../../../../codex/codex-rs/protocol/src/protocol.rs#L1332) | [codex/codex-rs/protocol/src/protocol.rs:1339](../../../../codex/codex-rs/protocol/src/protocol.rs#L1339) | `TurnComplete`，然后是 `AgentMessage`。中间的 `TokenCount` 只看名字 |

真实 `Op` 有数十种变体（MCP 审批、Realtime、ThreadSettings 等）；`EventMsg` 同样庞大。本章只保留 turn 生命周期的骨架。

## 教学代码导读

`code/src/index.ts` 实现：

1. 简化版 `Submission` / `Op` / `Event` / `EventMsg` 类型；
2. `SqEqBus`：双队列 async 总线；
3. `runAgent`：后台 loop，`UserInput` 模拟流式 delta → `TurnComplete`；
4. 演示正常 turn 与 Agent 内部失败（`Error` 事件，iterator 不 throw）。

## 运行方式

```bash
cd code
npm install
npx tsx src/index.ts
```

## 动手练习

1. 给 `SqEqBus` 增加 `submit` 返回 `Promise<void>`，在 Agent 收到 Submission 时 resolve——模拟「提交已受理」语义。
2. 连续 submit 两条 `UserInput`，观察 Agent 是否串行处理；对照真实 `Session` 的 `input_queue`。
3. 实现 `Interrupt`：Agent 在 delta 中途收到 Interrupt 时 emit `TurnAborted` 而非 `TurnComplete`。

## 下一章预告

有了 SQ/EQ 总线，下一章用 **`CodexThread`** 包装它：对外暴露 `submit()` / `next_event()`，并持有 settings 快照——Thread 是会话 façade，不等于单次 turn。

## 心智模型

**类比**：SQ/EQ 就像餐厅的「下单纸条 + 叫号出餐」系统：你（客户端）把点单写在纸条上塞进下单箱（Submission Queue）就能转身去做别的事，不用站在窗口等厨房；厨房（Agent）有空就取一张纸条去做，做完把结果贴上同一个号码放上出餐架（Event Queue）；你按号码去领取，一张纸条往往对应好几次「出餐」（`TurnStarted`、多条 delta、`TurnComplete` 或 `Error`）。全程靠 `id` 把两头对号，不是"喊一次、拿一次菜"的同步 RPC。

**心理图像**：

```
client --submit(id=7, UserInput)--> [SQ] --> Agent 后台 loop
client <--nextEvent()---------------[EQ]<-- emit(id=7, TurnStarted)
                                          <-- emit(id=7, AgentMessage delta)
                                          <-- emit(id=7, TurnComplete / Error)
```

**与其他章节的关系**：这是全书的地基协议——第 2 章的 `CodexThread` 只是在这条总线外面包一层「会话身份证」（叠加而非替换）；第 5 章的 `run_turn` 才是坐在 Agent 一侧、真正决定往 EQ 里塞什么事件的引擎代码。

**常见误解**：以为 `submit` 之后能像 `await fetch()` 一样直接拿到"最终答案" → 正确理解是 `submit` 只负责挂号入队，多阶段结果要靠反复 `nextEvent()` 按同一个 `id` 收，失败也是一个 `EventMsg::Error` 事件，而不是 `nextEvent()` 抛异常。

**自检**：如果 Agent 处理某条 Submission 时内部报错，客户端在 `for await` 消费 `nextEvent()` 时会看到什么、循环会不会因此中断？
