# ch14 模型字节流到事件 — 教学代码

把 SSE 风格的原始文本解析成结构化事件：文本 delta、工具调用参数 delta、item 完成、整体完成。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. `response.created` 打开一次响应
2. `response.output_text.delta` 逐段拼出 assistant 文本
3. `response.output_item.done` 交出一个完整的 function_call
4. `response.completed` 收尾，带 token 用量
