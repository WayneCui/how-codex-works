/**
 * ch20 — 沙箱外重试（教学版）
 * 对照：codex-rs/core/src/tools/orchestrator.rs Orchestrator::run
 *       codex-rs/core/src/tools/sandboxing.rs wants_no_sandbox_approval
 *
 * 真源先在沙箱里跑一次。只有沙箱拒绝、工具允许升级、审批策略肯问，
 * 才会再问一次，然后用 SandboxType::None 跑第二次。
 * 教学版不启动真实沙箱，用一条写死的命令模拟「沙箱里写不出去」。
 */

type ApprovalPolicy = "UnlessTrusted" | "Never" | "OnRequest";

type AttemptOutcome =
	| { ok: true; output: string }
	| { ok: false; output: string };

type RunOutcome =
	| { status: "ok"; where: "sandbox" | "outside"; output: string; attempts: number }
	| { status: "denied"; output: string; attempts: number }
	| { status: "rejected"; output: string; attempts: number };

type RunOptions = {
	policy: ApprovalPolicy;
	escalateOnFailure: boolean;
	unsandboxedAllowed: boolean;
	alreadyApproved: boolean;
	approveRetry: boolean;
};

// 沙箱里，碰到 write-outside 就拒绝。沙箱外则放行。
function execute(command: string, outside: boolean): AttemptOutcome {
	if (!outside && command.includes("write-outside")) {
		return { ok: false, output: "sandbox denied: cannot write outside workspace" };
	}
	const where = outside ? "outside" : "sandbox";
	return { ok: true, output: `ran in ${where}: ${command}` };
}

// 对应 sandboxing.rs wants_no_sandbox_approval。
// Never 和 OnRequest 不肯为「去掉沙箱」再问一次。
function wantsNoSandboxApproval(policy: ApprovalPolicy): boolean {
	return policy === "UnlessTrusted";
}

function runCommand(command: string, options: RunOptions): RunOutcome {
	const first = execute(command, false);
	if (first.ok) {
		return { status: "ok", where: "sandbox", output: first.output, attempts: 1 };
	}

	if (!options.escalateOnFailure) {
		return { status: "denied", output: first.output, attempts: 1 };
	}
	if (!wantsNoSandboxApproval(options.policy)) {
		return { status: "denied", output: first.output, attempts: 1 };
	}
	if (!options.unsandboxedAllowed) {
		return { status: "denied", output: first.output, attempts: 1 };
	}

	// 已经批过就不再问。否则这次询问专门针对沙箱外的第二次。
	if (!options.alreadyApproved && !options.approveRetry) {
		return { status: "rejected", output: first.output, attempts: 1 };
	}

	const second = execute(command, true);
	if (!second.ok) {
		return { status: "denied", output: second.output, attempts: 2 };
	}
	return { status: "ok", where: "outside", output: second.output, attempts: 2 };
}

type Scenario = {
	title: string;
	command: string;
	options: RunOptions;
};

const scenarios: Scenario[] = [
	{
		title: "沙箱里就能完成，不重试",
		command: "ls src",
		options: {
			policy: "UnlessTrusted",
			escalateOnFailure: true,
			unsandboxedAllowed: true,
			alreadyApproved: false,
			approveRetry: true,
		},
	},
	{
		title: "沙箱拒绝，UnlessTrusted 同意后到沙箱外再跑",
		command: "write-outside /etc/hosts",
		options: {
			policy: "UnlessTrusted",
			escalateOnFailure: true,
			unsandboxedAllowed: true,
			alreadyApproved: false,
			approveRetry: true,
		},
	},
	{
		title: "同样被拒绝，但用户不同意离开沙箱",
		command: "write-outside /etc/hosts",
		options: {
			policy: "UnlessTrusted",
			escalateOnFailure: true,
			unsandboxedAllowed: true,
			alreadyApproved: false,
			approveRetry: false,
		},
	},
	{
		title: "Never：沙箱拒绝后直接返回，不再问",
		command: "write-outside /etc/hosts",
		options: {
			policy: "Never",
			escalateOnFailure: true,
			unsandboxedAllowed: true,
			alreadyApproved: false,
			approveRetry: true,
		},
	},
	{
		title: "策略上有禁读路径，不能脱掉沙箱",
		command: "write-outside /etc/hosts",
		options: {
			policy: "UnlessTrusted",
			escalateOnFailure: true,
			unsandboxedAllowed: false,
			alreadyApproved: false,
			approveRetry: true,
		},
	},
];

for (const scenario of scenarios) {
	const outcome = runCommand(scenario.command, scenario.options);
	console.log(`\n=== ${scenario.title} ===`);
	console.log(`  policy=${scenario.options.policy} approve=${scenario.options.approveRetry}`);
	console.log(`  status=${outcome.status} attempts=${outcome.attempts}`);
	console.log(`  ${outcome.output}`);
	if (outcome.status === "ok") console.log(`  where=${outcome.where}`);
}
