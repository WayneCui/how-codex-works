# ch12 Guardian 自动复查 — 教学代码

该问人的时候，可以改问一次自动复查。严格自动复查连本来免审批的命令也要过这一关。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. `OnRequest` + `AutoReview` 时，`git status` 被放行，`rm -rf` 被拒绝
2. 复查者是用户，或策略是 `UnlessTrusted` 时，仍问人
3. 严格自动复查下，`Skip` 也要先复查；沙箱外重试再查一次
