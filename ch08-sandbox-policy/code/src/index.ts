/**
 * ch08 — SandboxPolicy 策略变换（教学版）
 * 对照：codex-rs/protocol SandboxPolicy
 *       codex-rs/sandboxing/src/policy_transforms.rs, manager.rs
 *       codex-rs/core/src/tools/sandboxing.rs
 */

import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, relative, isAbsolute } from "node:path";

// --- SandboxPolicy（对照 protocol.rs）---

export type SandboxPolicy =
	| { type: "read-only"; networkAccess?: boolean }
	| { type: "workspace-write"; networkAccess?: boolean; writableRoots?: string[] };

export type SpawnRequest = {
	command: string;
	cwd: string;
	env?: Record<string, string>;
	/** 若命令会写入此路径，策略将校验 */
	targetWritePath?: string;
};

export type TransformedSpawn = {
	command: string;
	cwd: string;
	env: Record<string, string>;
	policyTag: string;
};

export type PolicyError = { ok: false; reason: string };
export type PolicyOk = { ok: true; spawn: TransformedSpawn };

function isUnderRoot(path: string, root: string): boolean {
	const rel = relative(resolve(root), resolve(path));
	return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

export function assertPathAllowed(
	path: string,
	policy: SandboxPolicy,
	workspaceRoot: string,
): PolicyError | { ok: true } {
	const abs = resolve(path);
	if (policy.type === "read-only") {
		return { ok: false, reason: `read-only policy denies writes to ${abs}` };
	}
	if (!isUnderRoot(abs, workspaceRoot)) {
		const extra = policy.type === "workspace-write" ? policy.writableRoots ?? [] : [];
		if (!extra.some((r) => isUnderRoot(abs, r))) {
			return { ok: false, reason: `workspace-write denies path outside workspace: ${abs}` };
		}
	}
	return { ok: true };
}

/** spawn 前的策略变换 — 对照 SandboxManager + policy_transforms */
export function applySandboxPolicy(
	request: SpawnRequest,
	policy: SandboxPolicy,
	workspaceRoot: string,
): PolicyOk | PolicyError {
	const cwd = resolve(request.cwd);
	if (!isUnderRoot(cwd, workspaceRoot)) {
		return { ok: false, reason: `cwd must stay inside workspace root ${workspaceRoot}` };
	}

	if (request.targetWritePath) {
		const check = assertPathAllowed(request.targetWritePath, policy, workspaceRoot);
		if (!check.ok) return check;
	}

	const policyTag =
		policy.type === "read-only"
			? "sandbox:read-only"
			: "sandbox:workspace-write";

	const env: Record<string, string> = {
		...request.env,
		CODEX_SANDBOX: "demo",
		CODEX_SANDBOX_POLICY: policy.type,
		CODEX_SANDBOX_TAG: policyTag,
	};

	if (policy.type === "read-only" && !policy.networkAccess) {
		env.CODEX_NETWORK = "restricted";
	}

	return {
		ok: true,
		spawn: {
			command: request.command,
			cwd,
			env,
			policyTag,
		},
	};
}

async function spawnWithPolicy(spawnSpec: TransformedSpawn): Promise<string> {
	return new Promise((resolvePromise, reject) => {
		console.log(`[spawn] tag=${spawnSpec.policyTag} cwd=${spawnSpec.cwd}`);
		console.log(`[spawn] env CODEX_SANDBOX=${spawnSpec.env.CODEX_SANDBOX}`);
		const child = spawn("/bin/sh", ["-lc", spawnSpec.command], {
			cwd: spawnSpec.cwd,
			env: { ...process.env, ...spawnSpec.env },
		});
		let out = "";
		child.stdout?.on("data", (c) => (out += String(c)));
		child.stderr?.on("data", (c) => (out += String(c)));
		child.on("error", reject);
		child.on("close", () => resolvePromise(out.trim()));
	});
}

// --- main ---

const workspaceRoot = mkdtempSync(join(tmpdir(), "codex-ch08-ws-"));
const innerDir = join(workspaceRoot, "project");
mkdirSync(innerDir, { recursive: true });

console.log("workspace root:", workspaceRoot);

const readOnly: SandboxPolicy = { type: "read-only", networkAccess: false };
const workspaceWrite: SandboxPolicy = { type: "workspace-write", networkAccess: false };

console.log("\n=== read-only: allow read inside workspace ===");
const readReq: SpawnRequest = {
	command: "pwd && ls -la",
	cwd: innerDir,
};
const readTransformed = applySandboxPolicy(readReq, readOnly, workspaceRoot);
if (readTransformed.ok) {
	console.log(await spawnWithPolicy(readTransformed.spawn));
} else {
	console.log("blocked:", readTransformed.reason);
}

console.log("\n=== read-only: reject write outside workspace ===");
const outsideWrite = applySandboxPolicy(
	{
		command: "echo nope > /tmp/codex-outside.txt",
		cwd: innerDir,
		targetWritePath: "/tmp/codex-outside.txt",
	},
	readOnly,
	workspaceRoot,
);
console.log(outsideWrite.ok ? "unexpected allow" : `blocked: ${outsideWrite.reason}`);

console.log("\n=== workspace-write: allow write inside workspace ===");
const insideFile = join(innerDir, "out.txt");
const writeReq: SpawnRequest = {
	command: `echo sandbox-ok > ${JSON.stringify(insideFile)} && cat ${JSON.stringify(insideFile)}`,
	cwd: innerDir,
	targetWritePath: insideFile,
};
const writeTransformed = applySandboxPolicy(writeReq, workspaceWrite, workspaceRoot);
if (writeTransformed.ok) {
	console.log(await spawnWithPolicy(writeTransformed.spawn));
} else {
	console.log("blocked:", writeTransformed.reason);
}

console.log("\n=== workspace-write: reject write outside workspace ===");
const outsideFile = join(tmpdir(), "codex-ch08-outside.txt");
const badWrite = applySandboxPolicy(
	{
		command: `echo bad > ${JSON.stringify(outsideFile)}`,
		cwd: innerDir,
		targetWritePath: outsideFile,
	},
	workspaceWrite,
	workspaceRoot,
);
console.log(badWrite.ok ? "unexpected allow" : `blocked: ${badWrite.reason}`);

console.log("\n=== real backends (not implemented here) ===");
console.log("- macOS: codex-rs/sandboxing/src/seatbelt.rs + *.sbpl profiles");
console.log("- Linux: codex-rs/sandboxing/src/landlock.rs, bwrap.rs");
console.log("- Windows: codex-rs/windows-sandbox-rs/ (restricted token, ACL, WFP)");
