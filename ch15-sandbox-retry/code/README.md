# ch15 沙箱外重试 — 教学代码

演示命令先在沙箱里跑。沙箱拒绝之后，只有策略允许并得到同意，才会到沙箱外再跑一次。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. `ls src` 在沙箱里成功，只有 1 次尝试
2. `write-outside` 被沙箱拒绝，`UnlessTrusted` 同意后第 2 次在沙箱外成功
3. 用户拒绝、`Never`、禁读路径三种情况都停在第 1 次
