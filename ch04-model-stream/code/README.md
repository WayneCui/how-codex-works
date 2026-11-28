# ch04 Model Stream — 教学代码

## 运行

```bash
npm install
npx tsx src/index.ts
# 或
npm start
```

## 你会看到

1. `FauxModel.stream` 产出 `Created` → `OutputTextDelta*` → `OutputItemDone` → `Completed`。
2. 映射层把 delta 转成 `AgentMessage` 协议事件。

## 文件

- `src/index.ts` — `FauxModel` 与 ResponseEvent → EventMsg 映射
