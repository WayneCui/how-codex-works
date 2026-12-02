# ch18 MCP 工具接入 — 教学代码

对照 `rust-v0.146.0`。演示 MCP 工具先被发布成一份冻结目录，再和内置工具走同一条分发；需要审批的 server 在调用前被拒绝。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. 发布前目录是空的
2. `mcp__filesystem__read_file` 出现在冻结目录里
3. 标脏之后、刷新之前，当前绑定不变
4. 刷新出新目录，旧绑定仍只有 filesystem
5. `notes` 的审批是 `prompt`，`write_note` 不执行
