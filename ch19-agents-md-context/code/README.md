# ch19 AGENTS.md 上下文注入 — 教学代码

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. 从 fixture 树发现两层 AGENTS.md
2. 组装 system + AGENTS 片段 + 用户消息的 prompt
3. 80 字节预算下的截断效果
4. 增量 diff：内容未变不注入、变更时带 replacement notice

## 文件

- `src/index.ts` — 发现、有界读取、fragment 注入
- `src/fixtures/project/` — 模拟项目 AGENTS.md 树
