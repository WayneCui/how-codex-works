# 第二部分 采样引擎

这一部分只回答一个问题：一次 turn 怎样叫模型，并把失败撑过去。

```text
run_turn
  → 装配 Prompt
    → ResponseStream
      → SSE 解析成事件
        → 按错误种类重试
```

| 章 | 目录 | 这一章新加的机制 |
|----|------|------------------|
| 4 | [ch04-model-stream](./ch04-model-stream/chapter.md) | 模型侧产出增量事件流 |
| 5 | [ch05-turn-loop](./ch05-turn-loop/chapter.md) | `run_turn`：模型与工具来回，直到停 |
| 6 | [ch06-prompt-assembly](./ch06-prompt-assembly/chapter.md) | 历史、工具契约、base instructions 装进 Prompt |
| 7 | [ch07-model-stream-events](./ch07-model-stream-events/chapter.md) | SSE 字节流解析成 delta、工具调用和完成 |
| 8 | [ch08-retry-error-recovery](./ch08-retry-error-recovery/chapter.md) | 按错误种类重试；上下文超限不重试 |

读完应能默画一轮采样。下一部分补上工具：模型一旦要调用工具，还没有契约，也没有安全门。

上一站：[第一部分 会话入口](../01-session/README.md) · 下一站：[第三部分 工具与安全](../03-tools/README.md) · 返回 [全书目录](../README.md)
