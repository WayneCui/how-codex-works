# 第 16 章 apply_patch：改文件不经过 shell

## 本章目标

看清模型交出一份补丁之后，Codex 怎样决定三件事：自动交给运行时去落地、先问人，还是把拒绝写成一条工具结果还给模型。

## 问题动机

第 14 章的 shell 能跑命令，但编码代理改文件的主路径是 `apply_patch`。补丁里是一组添加、修改、删除。它不在这一步写磁盘。这一步只做安全判断，再把结论交给后面的运行时或直接回给模型。

## 核心概念讲解

### 三种结论

`assess_patch_safety` 返回 `SafetyCheck`：

| 结论 | 含义 |
|------|------|
| `AutoApprove` | 路径都在可写根里，而且沙箱罩得住。交给运行时，标记为自动通过 |
| `AskUser` | 要人点头。运行时去走审批，不在这里弹窗 |
| `Reject` | 不执行。变成 `FunctionCallError::RespondToModel`，模型能看见原因 |

`apply_patch` 把前两种都包成 `DelegateToRuntime`。区别只在 `auto_approved` 和要不要审批。只有 `Reject` 才是 `Output`。

### 判断顺序

1. 空补丁直接拒绝。
2. `UnlessTrusted` 不看路径，一律 `AskUser`。
3. 每个添加、删除、修改（含移动目标）都落在可写根里，并且当前平台真有沙箱，就自动通过。
4. 路径超出项目，或者没有沙箱可罩。`Never` 以及关掉沙箱审批的细粒度策略会拒绝。其余策略改成询问。

拒绝文案有两句：只读沙箱挡住的写，和写到项目外面。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/safety.rs:21](../../../../codex/codex-rs/core/src/safety.rs#L21) | [codex/codex-rs/core/src/safety.rs:30](../../../../codex/codex-rs/core/src/safety.rs#L30) | `SafetyCheck`：`AutoApprove`、`AskUser`、`Reject` |
| [codex/codex-rs/core/src/safety.rs:32](../../../../codex/codex-rs/core/src/safety.rs#L32) | [codex/codex-rs/core/src/safety.rs:110](../../../../codex/codex-rs/core/src/safety.rs#L110) | `assess_patch_safety`。空补丁直接拒绝；都在可写根里且有沙箱则自动放行 |
| [codex/codex-rs/core/src/safety.rs:135](../../../../codex/codex-rs/core/src/safety.rs#L135) | [codex/codex-rs/core/src/safety.rs:203](../../../../codex/codex-rs/core/src/safety.rs#L203) | 每一条路径是不是都落在可写根里 |
| [codex/codex-rs/core/src/apply_patch.rs:14](../../../../codex/codex-rs/core/src/apply_patch.rs#L14) | [codex/codex-rs/core/src/apply_patch.rs:24](../../../../codex/codex-rs/core/src/apply_patch.rs#L24) | 两种结果：`Output` 当场回给模型，`DelegateToRuntime` 交给运行时 |
| [codex/codex-rs/core/src/apply_patch.rs:34](../../../../codex/codex-rs/core/src/apply_patch.rs#L34) | [codex/codex-rs/core/src/apply_patch.rs:75](../../../../codex/codex-rs/core/src/apply_patch.rs#L75) | `apply_patch` 把上面的判断收成这两种结果 |

## 对照本章代码

| 路径 | 符号 |
|------|------|
| `ebooks/how-codex-works/03-tools/ch16-apply-patch/code/src/index.ts:28-49` | `assessPatchSafety` |
| `ebooks/how-codex-works/03-tools/ch16-apply-patch/code/src/index.ts:51-60` | `applyPatch` |

## 教学代码导读

`code/src/index.ts` 不写磁盘。可写根固定为 `/repo`。五个补丁分别走到自动委托、拒绝回模型、改成询问、`UnlessTrusted` 一律询问、空补丁。

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 把「写出项目 + OnRequest」的策略改成 `Never`，看 `delegate` 变成 `output`。
2. 给工作区内的修改加上 `canSandbox: false`，再配 `Never`，看它因没有沙箱被拒绝。
3. 加一个把 `/repo/a.ts` 移动到 `/tmp/a.ts` 的修改，确认整份补丁不再自动通过。

## 下一章预告

补丁的去留已经分开。下一章把工具执行的结果写回历史，让模型看见自己叫过什么、返回了什么。
