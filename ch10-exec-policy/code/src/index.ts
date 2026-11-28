/**
 * ch10 — 命令分级（教学版）
 * 对照：codex-rs/core/src/exec_policy.rs
 *       render_decision_for_unmatched_command
 *       create_exec_approval_requirement_for_command
 *
 * 审批弹窗之前，命令先被分成 Allow / Prompt / Forbidden。
 * 显式规则优先。没有规则时，再看是不是已知安全、是不是危险、沙箱还在不在。
 */

type Policy = "UnlessTrusted" | "Never" | "OnRequest";
type SandboxKind = "restricted" | "unrestricted";
type Decision = "Allow" | "Prompt" | "Forbidden";

type Rule = { prefix: string; decision: Decision };

type Requirement =
	| { kind: "skip"; bypassSandbox: boolean }
	| { kind: "needs-approval"; reason: string }
	| { kind: "forbidden"; reason: string };

const SAFE = new Set(["ls", "pwd", "cat"]);
const DANGEROUS = new Set(["rm", "sudo"]);

function isKnownSafe(argv: string[]): boolean {
	return argv.length > 0 && argv.length <= 2 && SAFE.has(argv[0] ?? "");
}

function isDangerous(argv: string[]): boolean {
	return argv.some((word) => DANGEROUS.has(word));
}

function matchingRule(argv: string[], rules: Rule[]): Rule | undefined {
	const joined = argv.join(" ");
	return rules.find((rule) => joined === rule.prefix || joined.startsWith(`${rule.prefix} `));
}

function renderDecision(
	argv: string[],
	policy: Policy,
	sandbox: SandboxKind,
	requestsOverride: boolean,
	rules: Rule[],
): { decision: Decision; fromRule: boolean } {
	const rule = matchingRule(argv, rules);
	if (rule) return { decision: rule.decision, fromRule: true };

	if (isKnownSafe(argv) && policy === "UnlessTrusted") {
		return { decision: "Allow", fromRule: false };
	}
	if (isDangerous(argv)) {
		return {
			decision: policy === "Never" ? "Forbidden" : "Prompt",
			fromRule: false,
		};
	}
	if (policy === "Never" || policy === "OnRequest") {
		if (policy === "OnRequest" && sandbox === "restricted" && requestsOverride) {
			return { decision: "Prompt", fromRule: false };
		}
		return { decision: "Allow", fromRule: false };
	}
	return { decision: "Prompt", fromRule: false };
}

function toRequirement(
	decision: Decision,
	policy: Policy,
	fromRule: boolean,
): Requirement {
	if (decision === "Forbidden") {
		return { kind: "forbidden", reason: "command forbidden" };
	}
	if (decision === "Prompt") {
		if (policy === "Never") {
			return { kind: "forbidden", reason: "approval prompts are disabled" };
		}
		return { kind: "needs-approval", reason: "command needs approval" };
	}
	return { kind: "skip", bypassSandbox: fromRule };
}

type Case = {
	title: string;
	argv: string[];
	policy: Policy;
	sandbox: SandboxKind;
	requestsOverride?: boolean;
	rules?: Rule[];
};

const cases: Case[] = [
	{
		title: "已知安全，UnlessTrusted 直接放过",
		argv: ["ls", "src"],
		policy: "UnlessTrusted",
		sandbox: "restricted",
	},
	{
		title: "不在安全名单里，UnlessTrusted 要问",
		argv: ["git", "status"],
		policy: "UnlessTrusted",
		sandbox: "restricted",
	},
	{
		title: "危险命令，OnRequest 要问",
		argv: ["rm", "-rf", "build"],
		policy: "OnRequest",
		sandbox: "restricted",
	},
	{
		title: "危险命令，Never 不问，直接禁止",
		argv: ["rm", "-rf", "build"],
		policy: "Never",
		sandbox: "restricted",
	},
	{
		title: "普通命令，Never 靠沙箱放行",
		argv: ["git", "status"],
		policy: "Never",
		sandbox: "restricted",
	},
	{
		title: "显式规则优先于危险判断",
		argv: ["rm", "notes.txt"],
		policy: "OnRequest",
		sandbox: "restricted",
		rules: [{ prefix: "rm notes.txt", decision: "Allow" }],
	},
];

for (const item of cases) {
	const { decision, fromRule } = renderDecision(
		item.argv,
		item.policy,
		item.sandbox,
		item.requestsOverride ?? false,
		item.rules ?? [],
	);
	const requirement = toRequirement(decision, item.policy, fromRule);
	console.log(`\n=== ${item.title} ===`);
	console.log(`  ${item.argv.join(" ")}`);
	console.log(`  decision=${decision} fromRule=${fromRule}`);
	console.log(`  ${JSON.stringify(requirement)}`);
}
