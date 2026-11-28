# ch21 Context Compaction — 教学代码

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. 8 轮对话的 token 估计（char/4）
2. 超预算时中间段压缩为 summary，保留 head + tail
3. 压缩前后 token 对比

## 文件

- `src/index.ts` — `maybeCompact` 与触发判定
