# ch15 工具结果回注 — 教学代码

演示工具执行完，`function_call_output` 怎样进历史，并触发下一次采样。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. `function_call` 进入历史
2. 工具执行得到 `function_call_output`，也进入历史
3. `needs_follow_up` 为真，外层循环再采样一次
4. 第二次采样拿到上一次的 output 作为上下文
