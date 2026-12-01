/**
 * ch12 — Guardian 自动复查（教学版）
 * 对照：codex-rs/core/src/tools/approvals.rs ApprovalReviewer
 *       codex-rs/core/src/guardian/review.rs routes_approval_to_guardian
 *       codex-rs/core/src/tools/orchestrator.rs strict_auto_review
 *
 * 真源里的复查是另一次模型采样。教学版用一条固定规则代替：
 * 命令里出现 "rm -rf" 就拒绝，其余放行。
 */

type Policy = "OnRequest" | "UnlessTrusted";
type ReviewerSetting = "AutoReview" | "User";
type Requirement = "Skip" | "NeedsApproval" | "Forbidden";
type Reviewer = "Guardian" | "User";

function reviewerForTurn(policy: Policy, setting: ReviewerSetting): Reviewer {
	if (policy === "OnRequest" && setting === "AutoReview") return "Guardian";
	return "User";
}

function guardianReview(command: string): { allow: boolean; rationale: string } {
	if (command.includes("rm -rf")) {
		return { allow: false, rationale: "destructive delete" };
	}
	return { allow: true, rationale: "within the requested task" };
}

type ResolveInput = {
	command: string;
	policy: Policy;
	setting: ReviewerSetting;
	requirement: Requirement;
	strictAutoReview: boolean;
	userApproves: boolean;
};

function resolve(input: ResolveInput): string {
	if (input.requirement === "Forbidden") return "rejected before review";

	const askGuardian =
		input.strictAutoReview ||
		(input.requirement === "NeedsApproval" &&
			reviewerForTurn(input.policy, input.setting) === "Guardian");

	if (input.requirement === "Skip" && !input.strictAutoReview) {
		return "run without asking";
	}

	if (askGuardian) {
		const review = guardianReview(input.command);
		return review.allow
			? `run after guardian (${review.rationale})`
			: `rejected by guardian: ${review.rationale}`;
	}

	return input.userApproves ? "run after user" : "rejected by user";
}

const cases: Array<ResolveInput & { title: string }> = [
	{
		title: "OnRequest + AutoReview，普通命令由 Guardian 放行",
		command: "git status",
		policy: "OnRequest",
		setting: "AutoReview",
		requirement: "NeedsApproval",
		strictAutoReview: false,
		userApproves: false,
	},
	{
		title: "同一条路由，rm -rf 被 Guardian 拒绝，不会去问用户",
		command: "rm -rf build",
		policy: "OnRequest",
		setting: "AutoReview",
		requirement: "NeedsApproval",
		strictAutoReview: false,
		userApproves: true,
	},
	{
		title: "复查者设成 User，OnRequest 仍问人",
		command: "git status",
		policy: "OnRequest",
		setting: "User",
		requirement: "NeedsApproval",
		strictAutoReview: false,
		userApproves: true,
	},
	{
		title: "UnlessTrusted 不走 Guardian，即使复查者是 AutoReview",
		command: "git status",
		policy: "UnlessTrusted",
		setting: "AutoReview",
		requirement: "NeedsApproval",
		strictAutoReview: false,
		userApproves: true,
	},
	{
		title: "严格自动复查：本来可以 Skip 的命令也要先过 Guardian",
		command: "ls src",
		policy: "OnRequest",
		setting: "User",
		requirement: "Skip",
		strictAutoReview: true,
		userApproves: false,
	},
	{
		title: "严格自动复查下的沙箱外重试，再次交给 Guardian",
		command: "rm -rf /",
		policy: "OnRequest",
		setting: "User",
		requirement: "Skip",
		strictAutoReview: true,
		userApproves: true,
	},
];

for (const item of cases) {
	console.log(`\n=== ${item.title} ===`);
	console.log(
		`  reviewer=${reviewerForTurn(item.policy, item.setting)} strict=${item.strictAutoReview}`,
	);
	console.log(`  ${resolve(item)}`);
}
