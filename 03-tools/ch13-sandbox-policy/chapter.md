# 第 13 章 沙箱策略：SandboxPolicy 与 spawn 前变换

## 本章目标

理解 Codex 沙箱不是简单的「开关」，而是 **spawn 前的策略变换**：`SandboxPolicy`（read-only / workspace-write / danger-full-access 等）先被编译成 `PermissionProfile`，再由 `SandboxManager` 选择 Seatbelt（macOS）、Landlock/seccomp（Linux）、Windows restricted token 等后端包装最终命令。教学版用 TypeScript 模拟 **策略对象改写环境变量、cwd 约束、路径校验**。

## 问题动机

若只在 UI 显示「沙箱已开启」而不变换实际 spawn 参数，Agent 仍可读写任意路径。Codex 在 `codex-rs/sandboxing/` 中把高层 `SandboxPolicy` 降级为可执行的 sandbox command line（例如 macOS `sandbox-exec` + `.sbpl` 策略文件，Linux landlock helper）。**Policy transform** 发生在 spawn 之前，而不是事后审计。

## 核心概念讲解

### SandboxPolicy 变体（protocol.rs）

| 策略 | 含义 |
|------|------|
| `read-only` | 默认禁止写盘；可选 `network_access` |
| `workspace-write` | 允许写 cwd 与配置的 `writable_roots`；保护 `.git` 等元数据 |
| `danger-full-access` | 无限制（显式危险） |
| `external-sandbox` | 进程已在外部沙箱中，Codex 只管理网络等 |

`WorkspaceWrite` 还定义 `WritableRoot`：可写根下的 **read_only_subpaths**（如 `.git/hooks`）仍不可写。

### 策略变换管线

```
SandboxPolicy
  ↓ policy_transforms.rs
PermissionProfile (file_system + network)
  ↓ SandboxManager
SandboxTransformRequest → 实际 argv / wrapper
  ↓
spawn (Seatbelt / Landlock / bwrap / Windows sandbox)
```

`core/src/tools/sandboxing.rs` 把 tool 级 `SandboxPermissions` 与 turn 级 policy 合并。

### 真实后端（本章不实现）

- **macOS Seatbelt**（`sandboxing/src/seatbelt.rs` + `.sbpl` 模板）：Apple sandbox profile 语言。
- **Linux Landlock / seccomp**（`landlock.rs`、`bwrap.rs`）：限制文件系统命名空间与 syscall。
- **Windows**（`windows-sandbox-rs/`）：restricted token + ACL + WFP 网络规则。

教学 demo 仅设置 `CODEX_SANDBOX=demo`、强制 cwd 落在 workspace root、拒绝访问 root 外路径——说明 **同一套 Policy 接口** 可对接不同后端。

## 对照真实源码

| 起点 | 停点 | 看什么 |
|---|---|---|
| [codex/codex-rs/protocol/src/protocol.rs:995](../../../../codex/codex-rs/protocol/src/protocol.rs#L995) | [codex/codex-rs/protocol/src/protocol.rs:1021](../../../../codex/codex-rs/protocol/src/protocol.rs#L1021) | `SandboxPolicy`：`DangerFullAccess`、`ReadOnly`、`ExternalSandbox`，然后是 `WorkspaceWrite`。字段细节今天不读 |
| [codex/codex-rs/sandboxing/src/policy_transforms.rs:72](../../../../codex/codex-rs/sandboxing/src/policy_transforms.rs#L72) | [codex/codex-rs/sandboxing/src/policy_transforms.rs:78](../../../../codex/codex-rs/sandboxing/src/policy_transforms.rs#L78) | `merge_permission_profiles` 把额外权限叠到基础 profile 上。合并细节今天不读 |
| [codex/codex-rs/sandboxing/src/manager.rs:35](../../../../codex/codex-rs/sandboxing/src/manager.rs#L35) | [codex/codex-rs/sandboxing/src/manager.rs:40](../../../../codex/codex-rs/sandboxing/src/manager.rs#L40) | `SandboxType`：`None`、Seatbelt、seccomp、Windows |
| [codex/codex-rs/sandboxing/src/manager.rs:273](../../../../codex/codex-rs/sandboxing/src/manager.rs#L273) | [codex/codex-rs/sandboxing/src/manager.rs:277](../../../../codex/codex-rs/sandboxing/src/manager.rs#L277) | `SandboxManager` 本身是空结构，行为在方法里 |
| [codex/codex-rs/sandboxing/src/seatbelt.rs:623](../../../../codex/codex-rs/sandboxing/src/seatbelt.rs#L623) | [codex/codex-rs/sandboxing/src/seatbelt.rs:634](../../../../codex/codex-rs/sandboxing/src/seatbelt.rs#L634) | macOS 后端：按策略拼 seatbelt 命令参数。规则正文今天不读 |
| [codex/codex-rs/sandboxing/src/landlock.rs:23](../../../../codex/codex-rs/sandboxing/src/landlock.rs#L23) | [codex/codex-rs/sandboxing/src/landlock.rs:34](../../../../codex/codex-rs/sandboxing/src/landlock.rs#L34) | Linux 后端：按 permission profile 拼 landlock 参数 |
| [codex/codex-rs/core/src/tools/sandboxing.rs:156](../../../../codex/codex-rs/core/src/tools/sandboxing.rs#L156) | [codex/codex-rs/core/src/tools/sandboxing.rs:175](../../../../codex/codex-rs/core/src/tools/sandboxing.rs#L175) | 工具侧的 `ExecApprovalRequirement`：`Skip`、`NeedsApproval`、`Forbidden` |

## 教学代码导读

`code/src/index.ts`：

1. **`SandboxPolicy` 类型** — `read-only` | `workspace-write`
2. **`applySandboxPolicy(request)`** — 返回变换后的 `{ cwd, env, allowedWrite }` 或拒绝原因
3. **`assertPathAllowed(path, policy, workspaceRoot)`** — workspace-write 下拒绝 workspace 外写路径
4. **`spawnWithPolicy`** — 通过 env 标记 + cwd 限制演示 transform
5. **注释块** — 指向 Seatbelt / Landlock 真实入口

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 为 `read-only` 策略拒绝任何含 `>` 重定向的 shell 命令（写文件意图）。
2. 实现 `writable_roots` 数组，允许额外目录写入。
3. 阅读 `seatbelt_base_policy.sbpl`，列出其中两类被默认 deny 的操作。

## 下一章预告

策略在 spawn 之前已经换好。下一章看 shell 怎样真正启动进程、采集输出并截断。

## 心智模型

**类比**：沙箱不是"先放你进门、事后靠保安巡逻抓违规"，而是像给员工发不同级别的门禁卡——先根据你的级别（`SandboxPolicy`：`read-only` / `workspace-write` / `danger-full-access`）编译出一张具体的权限表（`PermissionProfile`），再交给对应楼层的门禁系统（macOS Seatbelt、Linux Landlock、Windows restricted token）去物理上锁住能进哪些房间。门禁卡在你还没走到门口（spawn 之前）就已经换好，不是等你闯了禁区再报警。

**心理图像**：

```
SandboxPolicy(workspace-write, writable_roots=[cwd])
        │ policy_transforms.rs
        ▼
PermissionProfile{fs: 可写=cwd（除 .git/hooks）, network: 关}
        │ SandboxManager 选后端
        ▼
Seatbelt(.sbpl) / Landlock / Windows token ──> 包装 argv 后才真正 spawn
```

**与其他章节的关系**：沙箱是 ch11 审批**放行之后**才生效的第二层约束——审批答"要不要跑"，沙箱答"跑起来能碰什么"；两者在 shell 工具的执行路径上顺序叠加，都发生在真正 `spawn` 之前而非之后。

**常见误解**：以为沙箱是"跑完之后检查有没有越界" → 正确理解是变换发生在 spawn 之前，进程从诞生那一刻起就被 Seatbelt/Landlock 等后端在操作系统层面物理限制，`read-only` 策略下命令想写文件会直接被系统拒绝，不依赖 Codex 事后审计日志。

**自检**：同一条 `rm -rf /tmp/x` 命令，在 `read-only` 与 `workspace-write`（且 `/tmp/x` 不在 `writable_roots` 内）两种策略下，各自会在哪一层被拦下？
