# ch17 重试与错误恢复 — 教学代码

演示流式请求失败后按策略重试，以及哪些错误直接放弃。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. 前两次请求失败，按 backoff 重试
2. 第三次成功，返回流事件
3. `ContextWindowExceeded` 直接放弃，不重试
4. `stream_max_retries` 用完后抛错
