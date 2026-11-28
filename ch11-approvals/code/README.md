# ch11 Approvals — 教学代码

演示 ExecApproval 管道：危险命令先请求审批，deny 则返回 tool error。

## 运行

```bash
npm install
npx tsx src/index.ts
```

Mock 用户会先拒绝 `rm`，再批准 `echo`。
