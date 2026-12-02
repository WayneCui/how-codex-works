# 第三部分 工具与安全

这一部分只回答一个问题：工具调用怎样被拦住、执行，再写回下一次采样。

```text
ToolRouter
  → ExecPolicy（Allow / Prompt / Forbidden）
    → Approval → Guardian
      → SandboxPolicy
        → shell / apply_patch
          → 结果回注 → 下一次采样
            MCP 发布冻结目录后，用 mcp__ 名字走进同一条分发
```

### 契约与门禁

| 章 | 目录 | 这一章新加的机制 |
|----|------|------------------|
| 9 | [ch09-tool-contract](./ch09-tool-contract/chapter.md) | ToolDefinition / Router：先契约，后实现 |
| 10 | [ch10-exec-policy](./ch10-exec-policy/chapter.md) | 命令分成 Allow / Prompt / Forbidden |
| 11 | [ch11-approvals](./ch11-approvals/chapter.md) | 审批是独立管道，拒绝则不执行 |
| 12 | [ch12-guardian](./ch12-guardian/chapter.md) | Guardian 可以代替用户做这次复查 |

### 沙箱与执行

| 章 | 目录 | 这一章新加的机制 |
|----|------|------------------|
| 13 | [ch13-sandbox-policy](./ch13-sandbox-policy/chapter.md) | SandboxPolicy 在 spawn 前改写约束 |
| 14 | [ch14-shell-exec](./ch14-shell-exec/chapter.md) | spawn、合并输出、截断 |
| 15 | [ch15-sandbox-retry](./ch15-sandbox-retry/chapter.md) | 沙箱拒绝后，满足条件才到沙箱外再跑一次 |
| 16 | [ch16-apply-patch](./ch16-apply-patch/chapter.md) | 改文件不经过 shell：自动落地、询问或拒绝 |

### 回到模型

| 章 | 目录 | 这一章新加的机制 |
|----|------|------------------|
| 17 | [ch17-tool-results-to-sampling](./ch17-tool-results-to-sampling/chapter.md) | 工具结果写回历史，触发下一次采样 |
| 18 | [ch18-mcp-tools](./ch18-mcp-tools/chapter.md) | MCP 先发布冻结目录，再以 `mcp__` 名字走进同一条分发 |

读完应能默画这条安全管道。下一部分补上上下文：工具能执行并写回历史，项目说明、会话落盘和超预算折叠还没接上。

上一站：[第二部分 采样引擎](../02-turn/README.md) · 下一站：[第四部分 上下文](../04-context/README.md) · 返回 [全书目录](../README.md)
