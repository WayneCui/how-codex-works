/**
 * ch21 — apply_patch（教学版）
 * 对照：codex-rs/core/src/apply_patch.rs apply_patch
 *       codex-rs/core/src/safety.rs assess_patch_safety
 *
 * 补丁不直接改磁盘。先判断：自动交给运行时、先问人，还是把拒绝写回模型。
 */

type Policy = "UnlessTrusted" | "Never" | "OnRequest";

type Change = { kind: "add" | "update" | "delete"; path: string };

type SafetyCheck =
	| { kind: "auto" }
	| { kind: "ask" }
	| { kind: "reject"; reason: string };

type Invocation =
	| { kind: "delegate"; autoApproved: boolean; needsApproval: boolean }
	| { kind: "output"; error: string };

const WRITABLE_ROOT = "/repo";

function insideWritable(path: string): boolean {
	return path === WRITABLE_ROOT || path.startsWith(`${WRITABLE_ROOT}/`);
}

function assessPatchSafety(
	changes: Change[],
	policy: Policy,
	canSandbox: boolean,
): SafetyCheck {
	if (changes.length === 0) return { kind: "reject", reason: "empty patch" };
	if (policy === "UnlessTrusted") return { kind: "ask" };

	const constrained = changes.every((change) => insideWritable(change.path));
	const rejectsApproval = policy === "Never";

	if (constrained && canSandbox) return { kind: "auto" };
	if (rejectsApproval) {
		return {
			kind: "reject",
			reason: constrained
				? "writing is blocked by read-only sandbox"
				: "writing outside of the project",
		};
	}
	return { kind: "ask" };
}

function applyPatch(changes: Change[], policy: Policy, canSandbox: boolean): Invocation {
	const safety = assessPatchSafety(changes, policy, canSandbox);
	if (safety.kind === "auto") {
		return { kind: "delegate", autoApproved: true, needsApproval: false };
	}
	if (safety.kind === "ask") {
		return { kind: "delegate", autoApproved: false, needsApproval: true };
	}
	return { kind: "output", error: `patch rejected: ${safety.reason}` };
}

const cases: Array<{ title: string; changes: Change[]; policy: Policy; canSandbox: boolean }> = [
	{
		title: "工作区内的修改，沙箱能罩住，自动交给运行时",
		changes: [{ kind: "update", path: "/repo/src/main.rs" }],
		policy: "OnRequest",
		canSandbox: true,
	},
	{
		title: "写出项目，Never 不询问，直接拒绝并回给模型",
		changes: [{ kind: "add", path: "/etc/hosts" }],
		policy: "Never",
		canSandbox: true,
	},
	{
		title: "写出项目，OnRequest 改成询问，仍交给运行时去问",
		changes: [{ kind: "add", path: "/etc/hosts" }],
		policy: "OnRequest",
		canSandbox: true,
	},
	{
		title: "UnlessTrusted 不看路径，一律先问",
		changes: [{ kind: "update", path: "/repo/src/main.rs" }],
		policy: "UnlessTrusted",
		canSandbox: true,
	},
	{
		title: "空补丁",
		changes: [],
		policy: "OnRequest",
		canSandbox: true,
	},
];

for (const item of cases) {
	const result = applyPatch(item.changes, item.policy, item.canSandbox);
	console.log(`\n=== ${item.title} ===`);
	console.log(`  ${JSON.stringify(result)}`);
}
