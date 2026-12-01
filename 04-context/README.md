# 第四部分 上下文

这一部分只回答一个问题：项目说明怎样注入，会话怎样留下，超预算时怎样收。

```text
AGENTS.md 有界注入 → Rollout JSONL 落盘 → Compact 超预算折叠
```

| 章 | 目录 | 这一章新加的机制 |
|----|------|------------------|
| 19 | [ch19-agents-md-context](./ch19-agents-md-context/chapter.md) | AGENTS.md 有界发现与注入 |
| 20 | [ch20-rollout-jsonl](./ch20-rollout-jsonl/chapter.md) | Rollout JSONL：磁盘是真相，支撑 resume |
| 21 | [ch21-compact](./ch21-compact/chapter.md) | 超预算时折叠历史，上下文有界 |

读完应能默画上下文的进、留、收。下一部分把上面各层叠成一个入口。

上一站：[第三部分 工具与安全](../03-tools/README.md) · 下一站：[第五部分 总装](../05-assembly/README.md) · 返回 [全书目录](../README.md)
