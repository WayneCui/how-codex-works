# 第 14 章 Shell / Exec 工具：spawn、采集与截断

## 本章目标

理解 Codex 如何把模型的 shell 意图变成真实子进程：spawn 命令、采集 stdout/stderr/exit code、对过长输出做截断；并建立与 **unified exec** 的统一概念（教学版简化）。

## 问题动机

Agent 的「跑命令」不是 `eval` 一行字符串那么简单。生产环境需要：明确的工作目录、超时、取消、流式 delta 事件、以及防止单条命令把内存打爆的 **输出上限**。Codex 在 `core/src/exec.rs` 里集中处理这些细节；shell 工具 handler 则把模型参数翻译成 `ExecParams`。

## 核心概念讲解

### ExecParams 与 spawn 管线

真实 `ExecParams`（`exec.rs`）包含：

- `command: Vec<String>` — 已解析的 argv，而非单一 shell 字符串
- `cwd` — 绝对路径工作目录
- `env` — 额外环境变量
- `expiration` — 超时策略
- `capture_policy` — Shell 工具 vs 内部 helper 的不同缓冲策略

子进程 stdout/stderr 通过异步 reader 聚合；`EXEC_OUTPUT_MAX_BYTES` 与 unified exec 共用 `DEFAULT_OUTPUT_BYTES_CAP`，防止 OOM。

### Shell 工具 vs Unified Exec

- **Shell 工具**（`core/src/tools/handlers/shell.rs`）：模型-facing 的 `shell` / `shell_command`，走 approval + sandbox 后再 exec。
- **Unified exec**（`core/src/tools/handlers/unified_exec/`、`codex-rs/exec/`）：更结构化的「在持久环境里执行命令、写 stdin、读输出流」；Windows 侧还有 `windows-sandbox-rs/src/unified_exec/`。

教学版只实现 **一次性 spawn + 全量采集**，但保留 `ExecResult { stdout, stderr, exitCode, truncated }` 形状，便于对照。

### 输出截断

当 stdout+stderr 超过 `maxBytes` 时：

1. 保留前缀到上限
2. 设置 `truncated: true`
3. 追加说明行（真实 Codex 还会限制 live delta 事件数量 `MAX_EXEC_OUTPUT_DELTAS_PER_CALL`）

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/core/src/exec.rs:76](../../../../codex/codex-rs/core/src/exec.rs#L76) | [codex/codex-rs/core/src/exec.rs:89](../../../../codex/codex-rs/core/src/exec.rs#L89) | 输出字节上限，以及子进程关掉后排空管道的超时 |
| [codex/codex-rs/core/src/exec.rs:92](../../../../codex/codex-rs/core/src/exec.rs#L92) | [codex/codex-rs/core/src/exec.rs:103](../../../../codex/codex-rs/core/src/exec.rs#L103) | `ExecParams`：命令、cwd、环境、沙箱权限。后面的字段今天不读 |
| [codex/codex-rs/core/src/tools/handlers/shell.rs:175](../../../../codex/codex-rs/core/src/tools/handlers/shell.rs#L175) | [codex/codex-rs/core/src/tools/handlers/shell.rs:178](../../../../codex/codex-rs/core/src/tools/handlers/shell.rs#L178) | shell 入口在执行前先问 exec policy |
| [codex/codex-rs/core/src/tools/handlers/shell_spec.rs:157](../../../../codex/codex-rs/core/src/tools/handlers/shell_spec.rs#L157) | [codex/codex-rs/core/src/tools/handlers/shell_spec.rs:164](../../../../codex/codex-rs/core/src/tools/handlers/shell_spec.rs#L164) | 模型看见的 schema：一个 `command` 字符串。其余参数今天不读 |
| [codex/codex-rs/core/src/tools/runtimes/shell.rs:55](../../../../codex/codex-rs/core/src/tools/runtimes/shell.rs#L55) | [codex/codex-rs/core/src/tools/runtimes/shell.rs:66](../../../../codex/codex-rs/core/src/tools/runtimes/shell.rs#L66) | `ShellRequest`：命令、cwd、超时、沙箱权限 |
| [codex/codex-rs/core/src/tools/runtimes/shell.rs:90](../../../../codex/codex-rs/core/src/tools/runtimes/shell.rs#L90) | [codex/codex-rs/core/src/tools/runtimes/shell.rs:90](../../../../codex/codex-rs/core/src/tools/runtimes/shell.rs#L90) | `ShellRuntime` |
| [codex/codex-rs/core/src/tools/runtimes/shell.rs:121](../../../../codex/codex-rs/core/src/tools/runtimes/shell.rs#L121) | [codex/codex-rs/core/src/tools/runtimes/shell.rs:123](../../../../codex/codex-rs/core/src/tools/runtimes/shell.rs#L123) | shell 被沙箱拒绝后允许再试一次，`escalate_on_failure` 返回 `true` |

## 教学代码导读

`code/src/index.ts`：

1. **`truncateOutput(text, maxChars)`** — 字符级截断 + 标记
2. **`runShell(command, options)`** — `child_process.spawn`，`/bin/sh -lc` 执行字符串命令
3. **临时 cwd** — `mkdtempSync` 创建隔离目录，在其中 `echo hello > demo.txt` 后 `ls`
4. **截断演示** — 故意 `seq 1 500` 产生长输出，展示 `truncated: true`

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 把 `maxChars` 改成可配置 CLI 参数，观察截断边界。
2. 分别采集 stdout 与 stderr（例如 `node -e "console.error('err'); console.log('out')"`）。
3. 对照 `ExecCapturePolicy::FullBuffer`，思考哪些内部工具可以跳过 shell 级 output cap。

## 下一章预告

命令已经能在沙箱里跑。下一章看沙箱拒绝之后，什么条件下会再问一次，并到沙箱外重跑。
