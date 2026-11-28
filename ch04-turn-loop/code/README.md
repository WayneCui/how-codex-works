# ch04 run_turn — 教学代码

## 运行

```bash
npm install
npx tsx src/index.ts
# 或
npm start
```

## 你会看到

1. `runTurn` 驱动 faux model stream，emit `TurnStarted` / `AgentMessage` / `TurnComplete`。
2. 多步 mock：先 reasoning delta，再 assistant 正文。
3. 代码中保留 `function_call` stub 分支（本章不真正执行 tool）。

## 文件

- `src/index.ts` — `runTurn` 主循环与端到端演示
