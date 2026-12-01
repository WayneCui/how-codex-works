# 第一部分 会话入口

这一部分只回答一个问题：一次用户提交怎样变成一次 turn。

```text
Submission Queue ──submit──▶ CodexThread ──turn/start──▶ app server
Event Queue      ◀──events── CodexThread ◀────────────── app server
```

| 章 | 目录 | 这一章新加的机制 |
|----|------|------------------|
| 1 | [ch01-sq-eq-protocol](./ch01-sq-eq-protocol/chapter.md) | SQ/EQ：提交入队，结果按 id 领取 |
| 2 | [ch02-codex-thread](./ch02-codex-thread/chapter.md) | CodexThread 把队列收成会话门面 |
| 3 | [ch03-app-server](./ch03-app-server/chapter.md) | app server 把 `turn/start` 送进 core |

读完应能默画上面这条入口。下一部分补上采样：turn 已经能开始，模型事件还没被消费。

下一站：[第二部分 采样引擎](../02-turn/README.md) · 返回 [全书目录](../README.md)
