# ch01 SQ/EQ 协议 — 教学代码

## 运行

```bash
npm install
npx tsx src/index.ts
# 或
npm start
```

## 你会看到

1. **正常 turn**：`TurnStarted` → 多个 `AgentMessage` delta → `TurnComplete`。
2. **失败 turn**：Agent 内部出错时 emit `Error`；`for await` **不会** throw。

## 文件

- `src/index.ts` — `SqEqBus`、后台 Agent loop 与两段演示
