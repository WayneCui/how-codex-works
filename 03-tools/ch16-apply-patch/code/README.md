# ch16 apply_patch — 教学代码

补丁先做安全判断：自动交给运行时、先问人，或把拒绝写回模型。不改磁盘。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. `/repo` 里的修改自动放行
2. 写出项目时，`Never` 拒绝，`OnRequest` 改为询问
3. `UnlessTrusted` 一律先问
4. 空补丁被拒绝
