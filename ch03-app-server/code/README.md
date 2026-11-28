# ch03 app server 接缝 — 教学代码

演示 client/server 异步收发：client 发 `turn/start`，server 回通知，中间插入一个审批请求。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. `turn/start` 请求和响应
2. `turn/started`、`item/started`、`agent_message/delta`、`turn/completed` 通知
3. 一次 `CommandExecutionRequestApproval` 审批请求，client 应答后 server 继续
4. `turn/interrupt` 打断 server
