# 第 15 章 沙箱外重试

## 本章目标

看清一条命令在沙箱里被拒绝之后，什么条件下会再问一次，并在沙箱外面重跑。第 13 章停在第一次 spawn 之前，这一章接上失败后的第二次。

## 问题动机

沙箱挡住的命令不一定是不该跑。它可能只是要写工作区外面的路径。Codex 不会自动脱掉沙箱再跑一遍。它先看这次拒绝值不值得升级，再看审批策略肯不肯为「无沙箱」再问一次，用户点头之后才有第二次。

## 核心概念讲解

### 第一次在沙箱里

`Orchestrator::run` 先按当前策略选一个沙箱，调用 `run_attempt`。成功就结束。返回的错误如果不是 `SandboxErr::Denied`，也不会走进重试，原样往上抛。

### 拒绝之后的四道门

沙箱拒绝之后，要连过四道门才会有第二次：

1. 工具自己答应升级。`escalate_on_failure` 为假就停。shell 默认是真。
2. 审批策略肯为无沙箱再问一次。`wants_no_sandbox_approval` 只在 `UnlessTrusted` 上为真。`Never` 和 `OnRequest` 把原来的拒绝交回去，不再跑。
3. 当前文件系统策略允许脱掉沙箱。策略里还有禁读路径时，脱掉沙箱会把那些读也放行，所以第二次仍必须留在沙箱里，教学版把它记成直接停。
4. 再问一次审批。这次询问带的是拒绝原因，权限请求 id 后面加了 `:retry`。用户拒绝就没有第二次。已经批过、并且不是网络策略那种另案，可以不再问。

### 第二次没有沙箱

四道门都过了，重试用的 `SandboxType` 是 `None`，Linux 沙箱包装也不再套上。这就是「沙箱外」。第二次再失败，就把这个错误返回，不会有第三次。

`OnRequest` 还有一条很窄的例外：托管网络拦住了某个主机，并且默认审批要求本来就要问人。那种情况可以只为网络再问一次。教学版不展开这条，只留主路径。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/tools/orchestrator.rs:136](../../../../codex/codex-rs/core/src/tools/orchestrator.rs#L136) | [codex/codex-rs/core/src/tools/orchestrator.rs:146](../../../../codex/codex-rs/core/src/tools/orchestrator.rs#L146) | `Orchestrator::run` 的签名。第一次在沙箱里，拒绝之后才有第二次 |
| [codex/codex-rs/core/src/tools/orchestrator.rs:302](../../../../codex/codex-rs/core/src/tools/orchestrator.rs#L302) | [codex/codex-rs/core/src/tools/orchestrator.rs:336](../../../../codex/codex-rs/core/src/tools/orchestrator.rs#L336) | 只处理 `SandboxErr::Denied`。`escalate_on_failure` 为假就停在这一次 |
| [codex/codex-rs/core/src/tools/sandboxing.rs:279](../../../../codex/codex-rs/core/src/tools/sandboxing.rs#L279) | [codex/codex-rs/core/src/tools/sandboxing.rs:283](../../../../codex/codex-rs/core/src/tools/sandboxing.rs#L283) | 策略里有禁读路径时，不允许脱掉沙箱 |
| [codex/codex-rs/core/src/tools/sandboxing.rs:351](../../../../codex/codex-rs/core/src/tools/sandboxing.rs#L351) | [codex/codex-rs/core/src/tools/sandboxing.rs:357](../../../../codex/codex-rs/core/src/tools/sandboxing.rs#L357) | 只有 `UnlessTrusted` 会主动要一次沙箱外批准。`Never` 和 `OnRequest` 这里是 `false` |
| [codex/codex-rs/core/src/tools/orchestrator.rs:393](../../../../codex/codex-rs/core/src/tools/orchestrator.rs#L393) | [codex/codex-rs/core/src/tools/orchestrator.rs:414](../../../../codex/codex-rs/core/src/tools/orchestrator.rs#L414) | 第二次再审批。严格复查不沿用第一次的批准 |
| [codex/codex-rs/core/src/tools/orchestrator.rs:432](../../../../codex/codex-rs/core/src/tools/orchestrator.rs#L432) | [codex/codex-rs/core/src/tools/orchestrator.rs:441](../../../../codex/codex-rs/core/src/tools/orchestrator.rs#L441) | 允许脱沙箱时，第二次用 `SandboxType::None` |

## 教学代码导读

`code/src/index.ts`：

1. `execute` — 沙箱里拒绝 `write-outside`，沙箱外放行
2. `wantsNoSandboxApproval` — 只有 `UnlessTrusted` 肯问第二次
3. `runCommand` — 四道门，过了才有第二次
4. 五个场景：沙箱内成功、同意后沙箱外成功、用户拒绝、`Never`、禁读路径

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 把「用户不同意」那个场景的 `approveRetry` 改成 `true`，看尝试次数从 1 变成 2。
2. 加一个 `escalateOnFailure: false` 的场景，确认 `UnlessTrusted` 也不会问第二次。
3. 让 `execute` 在沙箱外也失败，看结果仍是 `denied`，但 `attempts` 是 2。

## 下一章预告

沙箱外的第二次已经能跑。下一章看改文件的另一条路：`apply_patch` 不经过 shell，先做安全判断，再决定自动交给运行时、先问人，还是把拒绝还给模型。
