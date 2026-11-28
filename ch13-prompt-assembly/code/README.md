# ch13 Prompt 装配 — 教学代码

把历史、工具、base instructions 和注入片段收成一次模型请求的 Prompt。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. base instructions 单独成段，不进 input 列表
2. AGENTS.md 片段按预算截断后追加进 input
3. 工具 spec 只带名字和 JSON Schema，不带执行体
4. 估算 token 时把 base instructions 也算进去
