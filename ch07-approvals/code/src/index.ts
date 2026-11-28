/**
 * ch07 — ExecApproval 审批管道（教学版）
 * 对照：codex-rs/protocol/src/approvals.rs, protocol.rs Op::ExecApproval
 *       codex-rs/core/src/tools/approvals.rs
 */

import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// --- AskForApproval（对照 protocol.rs）---

export enum AskForApproval {
	Never = "never",
	OnRequest = "on-request",
	UnlessTrusted = "unless-trusted",
}

export enum ReviewDecision {
	Approve = "approve",
	Deny = "deny",
}

// --- ExecApprovalRequest event（对照 approvals.rs）---

export type ExecApprovalRequestEvent = {
	type: "ExecApprovalRequest";
	callId: string;
	turnId: string;
	command: string[];
	cwd: string;
	reason?: string;
	parsedCmd: string[];
};

export type ExecApprovalOp = {
	type: "ExecApproval";
	id: string;
	turnId: string;
	decision: ReviewDecision;
};

export type ToolShellResult = {
	output: string;
	isError: boolean;
	exitCode?: number | null;
	approval?: ExecApprovalRequestEvent;
};

const DANGEROUS_PATTERNS = [/\brm\b/i, /\bcurl\b/i, /\bwget\b/i, /\bsudo\b/i];

const TRUSTED_READONLY = [/^\s*echo\b/i, /^\s*ls\b/i, /^\s*pwd\b/i];

function tokenizeCommand(command: string): string[] {
	return command.trim().split(/\s+/).filter(Boolean);
}

export function isDangerousCommand(command: string): boolean {
	return DANGEROUS_PATTERNS.some((re) => re.test(command));
}

export function isTrustedReadOnly(command: string): boolean {
	return TRUSTED_READONLY.some((re) => re.test(command));
}

export function needsApproval(command: string, policy: AskForApproval): boolean {
	switch (policy) {
		case AskForApproval.Never:
			return false;
		case AskForApproval.OnRequest:
			return isDangerousCommand(command);
		case AskForApproval.UnlessTrusted:
			return !isTrustedReadOnly(command);
		default: {
			const _exhaustive: never = policy;
			return _exhaustive;
		}
	}
}

// --- Mock approval UI / submission queue ---

type MockUser = {
	decide: (req: ExecApprovalRequestEvent) => ReviewDecision;
};

async function requestExecApproval(
	req: ExecApprovalRequestEvent,
	user: MockUser,
): Promise<ReviewDecision> {
	console.log("\n[event] ExecApprovalRequest");
	console.log(JSON.stringify(req, null, 2));
	const decision = user.decide(req);
	const op: ExecApprovalOp = {
		type: "ExecApproval",
		id: req.callId,
		turnId: req.turnId,
		decision,
	};
	console.log("[op] user submitted:", JSON.stringify(op));
	return decision;
}

async function runShellOnce(command: string, cwd: string): Promise<{ stdout: string; exitCode: number | null }> {
	return new Promise((resolve, reject) => {
		const child = spawn("/bin/sh", ["-lc", command], { cwd });
		let stdout = "";
		child.stdout?.on("data", (c) => (stdout += String(c)));
		child.on("error", reject);
		child.on("close", (code) => resolve({ stdout: stdout.trim(), exitCode: code }));
	});
}

export async function shellWithApproval(
	args: { command: string; callId: string; turnId: string },
	cwd: string,
	policy: AskForApproval,
	user: MockUser,
): Promise<ToolShellResult> {
	const tokens = tokenizeCommand(args.command);

	if (needsApproval(args.command, policy)) {
		const req: ExecApprovalRequestEvent = {
			type: "ExecApprovalRequest",
			callId: args.callId,
			turnId: args.turnId,
			command: tokens,
			cwd,
			reason: "command matches dangerous pattern or policy requires approval",
			parsedCmd: tokens,
		};

		const decision = await requestExecApproval(req, user);
		if (decision === ReviewDecision.Deny) {
			return {
				output: `Execution denied by user for: ${args.command}`,
				isError: true,
				approval: req,
			};
		}
	}

	const { stdout, exitCode } = await runShellOnce(args.command, cwd);
	return { output: stdout || "(empty)", isError: exitCode !== 0, exitCode };
}

// --- main ---

const cwd = mkdtempSync(join(tmpdir(), "codex-ch07-"));
console.log("workspace:", cwd);

const denyUser: MockUser = {
	decide: () => ReviewDecision.Deny,
};

const approveUser: MockUser = {
	decide: () => ReviewDecision.Approve,
};

console.log("\n=== demo 1: dangerous rm → deny ===");
const denied = await shellWithApproval(
	{ command: "rm -rf /tmp/should-not-run", callId: "call_rm_1", turnId: "turn_1" },
	cwd,
	AskForApproval.OnRequest,
	denyUser,
);
console.log("tool_result:", denied.isError ? "ERROR" : "ok", "→", denied.output);

console.log("\n=== demo 2: echo → approve path ===");
const approved = await shellWithApproval(
	{ command: "echo approved-by-user", callId: "call_echo_1", turnId: "turn_1" },
	cwd,
	AskForApproval.OnRequest,
	approveUser,
);
console.log("tool_result:", approved.isError ? "ERROR" : "ok", "→", approved.output);

console.log("\n=== demo 3: UnlessTrusted auto-passes echo ===");
const trusted = await shellWithApproval(
	{ command: "echo trusted-readonly", callId: "call_echo_2", turnId: "turn_2" },
	cwd,
	AskForApproval.UnlessTrusted,
	denyUser,
);
console.log("tool_result (no approval event for trusted):", trusted.output);

console.log("\n=== demo 4: AskForApproval.Never — no UI, command still runs ===");
const neverAsked = await shellWithApproval(
	{ command: "echo never-asked-but-ran", callId: "call_echo_3", turnId: "turn_3" },
	cwd,
	AskForApproval.Never,
	denyUser, // even a deny-user never sees a prompt under Never
);
console.log("tool_result (Never, no approval event):", neverAsked.output);
console.log("(teaching note: production Never still sits behind sandbox / execpolicy)");
