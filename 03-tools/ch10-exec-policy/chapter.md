# 第 10 章 命令分级：审批之前的 Allow / Prompt / Forbidden

## 本章目标

看清一条 shell 命令在进入第 11 章的审批之前，怎样先被分成 `Allow`、`Prompt`、`Forbidden`，再变成跳过、需要审批或直接禁止。

## 问题动机

第 11 章从「已经需要审批」讲起。真源里更早的一步是 `ExecPolicyManager`：先对规则，再对没有命中规则的命令做启发式。危险命令在 `Never` 下不会弹窗，而是禁止。普通命令在 `Never` 下则靠沙箱放行。

## 核心概念讲解

### 规则优先

`create_exec_approval_requirement_for_command` 先用 execpolicy 规则匹配命令。命中的 `Allow`、`Prompt`、`Forbidden` 就是结论。没有命中，才调用 `render_decision_for_unmatched_command`。

显式 `Allow` 还有一个副作用：每一段命令都是被规则允许时，`Skip` 可以带上 `bypass_sandbox`。启发式放行不会脱掉沙箱。

### 没有规则时的顺序

1. 已知安全命令（比如 `ls`），解析也不复杂，并且策略是 `UnlessTrusted`：`Allow`。
2. 危险命令：`Never` 得到 `Forbidden`，其余策略得到 `Prompt`。宁可问，也不在还能问的时候直接禁。
3. `Never` 且不危险：`Allow`。沙箱还在，所以不再问。
4. `UnlessTrusted` 且不在安全名单里：`Prompt`。
5. `OnRequest` 且沙箱是受限的：普通命令 `Allow`。命令自己要求越过沙箱时才 `Prompt`。

### Prompt 还会被策略打回去

`Never` 不能弹窗。如果结论是 `Prompt`，`prompt_is_rejected_by_policy` 把它改成 `Forbidden`。所以「要问」和「问不了」是两步。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/exec_policy.rs:312](../../../../codex/codex-rs/core/src/exec_policy.rs#L312) | [codex/codex-rs/core/src/exec_policy.rs:316](../../../../codex/codex-rs/core/src/exec_policy.rs#L316) | `create_exec_approval_requirement_for_command` 的签名。函数很长，判断在下面 |
| [codex/codex-rs/core/src/exec_policy.rs:369](../../../../codex/codex-rs/core/src/exec_policy.rs#L369) | [codex/codex-rs/core/src/exec_policy.rs:434](../../../../codex/codex-rs/core/src/exec_policy.rs#L434) | `Forbidden` / `Prompt` / `Allow` 收成审批要求。显式规则的 `Allow` 可以带上绕过沙箱 |
| [codex/codex-rs/core/src/exec_policy.rs:728](../../../../codex/codex-rs/core/src/exec_policy.rs#L728) | [codex/codex-rs/core/src/exec_policy.rs:829](../../../../codex/codex-rs/core/src/exec_policy.rs#L829) | 没有规则命中时的顺序：已知安全、危险命令、`Never`、`UnlessTrusted`、`OnRequest` |
| [codex/codex-rs/core/src/exec_policy.rs:217](../../../../codex/codex-rs/core/src/exec_policy.rs#L217) | [codex/codex-rs/core/src/exec_policy.rs:239](../../../../codex/codex-rs/core/src/exec_policy.rs#L239) | `Never` 下面，本该询问的决定改成拒绝 |

## 对照本章代码

| 路径 | 符号 |
|------|------|
| `ebooks/how-codex-works/03-tools/ch10-exec-policy/code/src/index.ts:38-64` | `renderDecision` |
| `ebooks/how-codex-works/03-tools/ch10-exec-policy/code/src/index.ts:66-81` | `toRequirement` |

## 教学代码导读

`code/src/index.ts` 用一小份安全名单和危险词代替真源的命令解析。六个场景覆盖：安全命令放行、未知命令询问、危险命令询问或禁止、`Never` 下放行普通命令、规则盖过危险词。

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 给 `git status` 加一条 `Prompt` 规则，看 `UnlessTrusted` 下 `fromRule` 变成 `true`。
2. 把 `Never` + `git status` 改成带 `sudo`，看 `Allow` 变成 `Forbidden`。
3. 在 `toRequirement` 里观察：只有规则给出的 `Allow` 才把 `bypassSandbox` 设为真。

## 下一章预告

`NeedsApproval` 不一定弹给用户。下一章看 Guardian 怎样接过这次询问，以及严格自动复查怎样连 `Skip` 也再查一遍。
