# ch10 命令分级 — 教学代码

审批之前，把命令分成 Allow、Prompt、Forbidden。显式规则优先于「像不像危险命令」。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. `ls` 在 `UnlessTrusted` 下直接 Skip
2. `git status` 要问；`rm` 在 `OnRequest` 下要问，在 `Never` 下禁止
3. 普通命令在 `Never` 下靠沙箱放行
4. 一条 Allow 规则盖过 `rm`
