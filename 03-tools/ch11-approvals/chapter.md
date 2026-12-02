# 第 11 章 审批管道：ExecApproval 与 AskForApproval

## 本章目标

理解 Codex 如何在执行危险操作前暂停并请求用户决策：`AskForApproval` 策略（`never` / `on-request` / `unless-trusted`）、`ExecApprovalRequest` 事件、用户通过 `Op::ExecApproval` 提交 `ReviewDecision`，拒绝则向模型返回 tool error 而非执行命令。

## 问题动机

全自动 exec 对 coding agent 风险极高。Codex 把「要不要跑这条命令」从模型推理中剥离出来，变成显式 **approval stage**（`core/src/tools/approvals.rs`）。TUI / app-server 收到 `ExecApprovalRequest` 事件后展示命令、cwd、解析后的 `parsed_cmd`，用户批准或拒绝，结果再通过 submission queue 回传 core。

## 核心概念讲解

### AskForApproval 三种主模式

定义于 `protocol.rs`：

| 模式 | 行为 |
|------|------|
| `Never` | 从不弹窗；失败直接回模型 |
| `OnRequest`（默认） | 模型/策略认为需要时询问用户 |
| `UnlessTrusted` | 仅「已知安全且只读」自动通过，其余询问 |

还有 `Granular(...)` 细粒度开关（sandbox_approval、rules、MCP elicitations 等）。

### ExecApprovalRequest → Op::ExecApproval

1. Shell handler 识别需审批的命令（execpolicy、沙箱升级、网络等）。
2. Core 发出 `EventMsg::ExecApprovalRequest(ExecApprovalRequestEvent)`，含 `call_id`、`command`、`cwd`、`parsed_cmd` 等（`approvals.rs`）。
3. 客户端展示 UI，用户选择 `ReviewDecision`（approve / deny / …）。
4. 用户提交 `Op::ExecApproval { id, turn_id, decision }`。
5. Core 继续 exec 或返回 `FunctionCallError` / tool error 给模型。

```
shell tool invoked
  ↓ needs approval?
ExecApprovalRequest event → UI
  ↓ user decision
Op::ExecApproval
  ↓ approve          ↓ deny
spawn command    tool error result
```

### 教学版危险模式

教学代码用正则检测 `rm`、`curl` 等模式触发审批；Mock 用户在 demo 中先 **deny** 再 **approve** 同形命令，对比 tool result。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/protocol/src/approvals.rs:226](../../../../codex/codex-rs/protocol/src/approvals.rs#L226) | [codex/codex-rs/protocol/src/approvals.rs:247](../../../../codex/codex-rs/protocol/src/approvals.rs#L247) | `ExecApprovalRequestEvent` 开头：`call_id`、`approval_id`、`turn_id` |
| [codex/codex-rs/protocol/src/approvals.rs:261](../../../../codex/codex-rs/protocol/src/approvals.rs#L261) | [codex/codex-rs/protocol/src/approvals.rs:261](../../../../codex/codex-rs/protocol/src/approvals.rs#L261) | 同一结构体里的 `command` |
| [codex/codex-rs/protocol/src/protocol.rs:908](../../../../codex/codex-rs/protocol/src/protocol.rs#L908) | [codex/codex-rs/protocol/src/protocol.rs:931](../../../../codex/codex-rs/protocol/src/protocol.rs#L931) | `AskForApproval`：`UnlessTrusted`、`OnRequest`、`Never`。`Granular` 在中间，先看名字 |
| [codex/codex-rs/protocol/src/protocol.rs:1397](../../../../codex/codex-rs/protocol/src/protocol.rs#L1397) | [codex/codex-rs/protocol/src/protocol.rs:1397](../../../../codex/codex-rs/protocol/src/protocol.rs#L1397) | `EventMsg::ExecApprovalRequest` |
| [codex/codex-rs/protocol/src/protocol.rs:4097](../../../../codex/codex-rs/protocol/src/protocol.rs#L4097) | [codex/codex-rs/protocol/src/protocol.rs:4128](../../../../codex/codex-rs/protocol/src/protocol.rs#L4128) | `ReviewDecision`：`Approved`、`Denied`、`Abort`。带 execpolicy 修正的那支今天不读 |
| [codex/codex-rs/core/src/tools/approvals.rs:25](../../../../codex/codex-rs/core/src/tools/approvals.rs#L25) | [codex/codex-rs/core/src/tools/approvals.rs:34](../../../../codex/codex-rs/core/src/tools/approvals.rs#L34) | `ApprovalAction::Shell` 的字段。后面的 `ExecCommand` 只看名字 |
| [codex/codex-rs/core/src/tools/handlers/shell.rs:175](../../../../codex/codex-rs/core/src/tools/handlers/shell.rs#L175) | [codex/codex-rs/core/src/tools/handlers/shell.rs:178](../../../../codex/codex-rs/core/src/tools/handlers/shell.rs#L178) | shell 在真正执行前向 exec policy 要审批要求 |
| [codex/codex-rs/core/src/exec_policy.rs:312](../../../../codex/codex-rs/core/src/exec_policy.rs#L312) | [codex/codex-rs/core/src/exec_policy.rs:316](../../../../codex/codex-rs/core/src/exec_policy.rs#L316) | 被上面那一行调用的函数签名。规则本身在第 10 章 |

## 教学代码导读

`code/src/index.ts`：

1. **`AskForApproval` 枚举** — 对照 protocol
2. **`needsApproval(command, policy)`** — 策略 + 危险模式
3. **`requestExecApproval(...)`** — 模拟发出事件并等待 Mock 用户决策
4. **`shellWithApproval`** — 审批通过才调用 ch14 风格 `runShell`
5. **双 demo** — deny 返回 `isError: true`；approve 正常输出

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 把 `tokenizeCommand` 改成能处理引号（如 `rm "file with spaces"`），对照真实 `parse_command.rs`。
2. 增加 `UnlessTrusted` 下对 `cat README.md` 免审批、对 `cat /etc/passwd` 仍询问的区分。
3. 对照 `GranularApprovalConfig`，实现 `sandbox_approval: false` 时自动 deny 而不弹窗。

## 下一章预告

该问人的时候，还可以不弹窗。下一章看 Guardian 怎样接过这次询问，以及严格自动复查怎样连本来跳过的命令也再查一遍。

## 心智模型

**类比**：审批管道就像机场安检口——危险行李（危险命令）要走"申报 → 人工开箱检查 → 放行/扣留"的独立通道,而不是让传送带尽头的工作人员（Exec）自己临时决定能不能放行。Shell 工具识别出命令危险后，Core 发一个 `ExecApprovalRequest` 事件，就像安检员举牌喊号；用户回复的 `Op::ExecApproval{decision}` 就是乘客的回答；`deny` 时行李根本不会被送进安检口后面的执行区，模型只会收到一个标了 `isError` 的 tool 结果。

**心理图像**：

```
shell 工具想跑 rm -rf ./tmp
        │ needsApproval(cmd, policy)? 是
        ▼
emit ExecApprovalRequest(call_id, command, cwd) ──> UI 弹窗
        │           user 选 ReviewDecision          │
        ▼◀──────── Op::ExecApproval{decision} ───────┘
   approve → 交给 ch14 的 runShell    deny → 直接回 FunctionCallError
```

**与其他章节的关系**：审批回答「要不要执行」。后面的沙箱策略回答审批放行之后「执行时能碰哪些资源」。再后面 shell 才真正 spawn。两道门叠在一起。

**常见误解**：以为审批只是 exec 函数里的一个 if 分支 → 正确理解是它是协议层的独立往返（`EventMsg::ExecApprovalRequest` ↔ `Op::ExecApproval`），核心逻辑不关心 UI 长什么样,可以由 TUI、CLI 或 App Server 任意一种入口实现弹窗。

**自检**：`AskForApproval` 设为 `Never` 时，危险命令还会触发 `ExecApprovalRequest` 事件吗？模型最终看到的结果形式和 `deny` 时一样吗？
