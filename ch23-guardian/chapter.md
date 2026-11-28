# 第 23 章 Guardian：该问人的时候先自动复查

## 本章目标

看清审批请求什么时候不弹给用户，而交给 Guardian。再看严格自动复查怎样把本来可以跳过的命令，以及沙箱外的第二次，也送进同一次复查。

## 问题动机

第 7 章把审批写成问人。第 22 章把命令分成跳过、要问、禁止。真源在「要问」之后还有一个复查者：用户，或者自动复查。自动复查不是另一套规则表，而是另一次模型采样，读这次动作，给出允许或拒绝。

## 核心概念讲解

### 谁来复查

`ApprovalReviewer` 只有 `Guardian` 和 `User`。`for_turn` 看两件事：审批策略是 `OnRequest` 或细粒度策略，并且配置的复查者是 `AutoReview`。都满足才走 Guardian。`UnlessTrusted` 即使把复查者设成自动，仍然问人。

`resolve_tool_apporval` 先给 hooks 一次机会。hook 明确允许或拒绝就结束。没有 hook 结论时，才按复查者分叉。Guardian 拒绝的文案来自它的理由，不会再落到用户对话框。

### 严格自动复查更宽

`strict_auto_review` 打开时，`ExecApprovalRequirement::Skip` 也不再直接跑。`Orchestrator::run` 会先把这次调用送给 Guardian。沙箱外的第二次也一样：严格复查下，第一次的同意不算数，重试必须再查一次。

教学版用「命令里有 `rm -rf` 就拒绝」代替那次采样。真源里的允许和拒绝来自 Guardian 自己的模型结论。

## 对照真实源码

| 路径 | 符号 |
|------|------|
| `codex/codex-rs/core/src/tools/approvals.rs:133-149` | `ApprovalReviewer::for_turn` |
| `codex/codex-rs/core/src/tools/approvals.rs:191-273` | `resolve_tool_apporval` |
| `codex/codex-rs/core/src/guardian/review.rs:146-159` | `routes_approval_to_guardian` |
| `codex/codex-rs/core/src/guardian/review.rs:572-591` | `review_approval_request` |
| `codex/codex-rs/core/src/tools/orchestrator.rs:150-188` | 严格复查下，`Skip` 也走 Guardian |
| `codex/codex-rs/core/src/tools/orchestrator.rs:391-418` | 沙箱外重试在严格复查下再走 Guardian |
| `codex/codex-rs/core/src/session/mod.rs:2736-2743` | `strict_auto_review_enabled_for_turn` |

## 对照本章代码

| 路径 | 符号 |
|------|------|
| `ebooks/how-codex-works/ch23-guardian/code/src/index.ts:16-19` | `reviewerForTurn` |
| `ebooks/how-codex-works/ch23-guardian/code/src/index.ts:21-26` | `guardianReview` |
| `ebooks/how-codex-works/ch23-guardian/code/src/index.ts:37-57` | `resolve` |

## 教学代码导读

`code/src/index.ts` 六个场景：自动复查放行、自动复查拒绝、改问用户、`UnlessTrusted` 不进 Guardian、严格复查拦住 `Skip`、严格复查下的沙箱外重试再查一次。

## 运行方式

```bash
cd code && npm install && npx tsx src/index.ts
```

## 动手练习

1. 把第一个场景的 `setting` 改成 `User`，看同一条 `git status` 改由用户放行。
2. 把严格复查那个 `ls src` 的 `strictAutoReview` 关掉，看它变回 `run without asking`。
3. 给 `guardianReview` 再加一个拒绝词，确认只有走 Guardian 的场景会用到它。

## 下一章预告

命令分级、自动复查、补丁判断这三步补上之后，从一条命令或一份补丁到沙箱执行，中间的门就齐了。第 7 章仍负责问人，第 8 章和第 20 章仍负责沙箱和沙箱外的第二次。
