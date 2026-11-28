# ch10 Rollout JSONL — 教学代码

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. `RolloutRecorder` 写入 session.jsonl（SessionMeta + ResponseItem + EventMsg）
2. `loadRollout` replay 消息历史
3. `resumeAndContinue` 在已有 rollout 末尾追加新 turn

## 文件

- `src/index.ts` — JSONL 读写与 resume 演示
