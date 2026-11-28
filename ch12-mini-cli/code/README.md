# ch12 迷你 Coding Agent CLI — 教学代码

## 运行

```bash
npm install

# 一次性模式（自动批准 shell）
npx tsx src/index.ts --yes "list files"

# 交互 REPL
npx tsx src/index.ts
```

## 你会看到

1. Turn 事件流：turn_started → tool_call → approval → tool_result → agent_message
2. Rollout JSONL 写入 `$TMPDIR/how-codex-ch12/`
3. 四层：入口、turn 循环、审批、rollout JSONL

## 文件

- `src/index.ts` — 全书汇总，单文件自包含
