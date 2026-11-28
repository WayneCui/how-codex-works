# ch02 CodexThread — 教学代码

## 运行

```bash
npm install
npx tsx src/index.ts
# 或
npm start
```

## 你会看到

1. 通过 `CodexThread.submit(UserInput)` 启动 turn，用 `nextEvent()` 拉取事件。
2. 中途 `submit(Interrupt)` 收到 `TurnAborted`。
3. `settings()` 返回线程配置快照。

## 文件

- `src/index.ts` — `CodexThread` 与会话 façade 演示
