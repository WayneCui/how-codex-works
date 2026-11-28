/**
 * ch06 — Shell / Exec 工具（教学版）
 * 对照：codex-rs/core/src/exec.rs
 *       codex-rs/core/src/tools/handlers/shell.rs
 *       codex-rs/core/src/tools/handlers/unified_exec/
 */

import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** 对照 exec.rs 的 EXEC_OUTPUT_MAX_BYTES — 教学版用字符数简化 */
const DEFAULT_MAX_CHARS = 200;

export type ExecResult = {
	command: string;
	cwd: string;
	stdout: string;
	stderr: string;
	exitCode: number | null;
	truncated: boolean;
};

export function truncateOutput(text: string, maxChars: number): { text: string; truncated: boolean } {
	if (text.length <= maxChars) return { text, truncated: false };
	const notice = `\n...[truncated at ${maxChars} chars]`;
	const keep = Math.max(0, maxChars - notice.length);
	return { text: text.slice(0, keep) + notice, truncated: true };
}

function collectStream(stream: NodeJS.ReadableStream | null): Promise<string> {
	return new Promise((resolve, reject) => {
		if (!stream) return resolve("");
		const chunks: Buffer[] = [];
		stream.on("data", (c: Buffer | string) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
		stream.on("error", reject);
		stream.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
	});
}

/**
 * 简化版 shell 工具：通过 /bin/sh -lc 执行命令字符串。
 * 真实 Codex 使用 argv 向量 + sandbox wrapper；此处聚焦采集与截断。
 */
export async function runShell(
	command: string,
	options: { cwd: string; maxChars?: number; env?: Record<string, string> } ,
): Promise<ExecResult> {
	const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;

	return new Promise((resolve, reject) => {
		const child = spawn("/bin/sh", ["-lc", command], {
			cwd: options.cwd,
			env: { ...process.env, ...options.env },
		});

		const stdoutP = collectStream(child.stdout);
		const stderrP = collectStream(child.stderr);

		child.on("error", reject);
		child.on("close", async (code) => {
			const rawStdout = await stdoutP;
			const rawStderr = await stderrP;
			const combined = rawStdout + (rawStderr ? (rawStdout ? "\n" : "") + rawStderr : "");
			const { text, truncated } = truncateOutput(combined, maxChars);

			resolve({
				command,
				cwd: options.cwd,
				stdout: text,
				stderr: rawStderr.slice(0, maxChars),
				exitCode: code,
				truncated,
			});
		});
	});
}

/** 教学版 shell 工具 handler — 模型参数 { command: string } */
export async function shellTool(args: { command: string }, cwd: string): Promise<ExecResult> {
	return runShell(args.command, { cwd });
}

function printResult(label: string, result: ExecResult): void {
	console.log(`\n=== ${label} ===`);
	console.log(`cwd: ${result.cwd}`);
	console.log(`command: ${result.command}`);
	console.log(`exit: ${result.exitCode}`);
	console.log(`truncated: ${result.truncated}`);
	console.log("--- output ---");
	console.log(result.stdout || "(empty)");
}

// --- demos ---

const workDir = mkdtempSync(join(tmpdir(), "codex-ch06-"));
writeFileSync(join(workDir, "demo.txt"), "hello from demo.txt\n", "utf8");
console.log("workspace:", workDir);

printResult("echo hello", await shellTool({ command: "echo hello" }, workDir));
printResult("ls", await shellTool({ command: "ls -la" }, workDir));

console.log("\n=== truncation demo (seq 1 500, max 120 chars) ===");
const long = await runShell("seq 1 500 | tr '\\n' ' '", { cwd: workDir, maxChars: 120 });
console.log(`truncated: ${long.truncated}, length: ${long.stdout.length}`);
console.log(long.stdout);

console.log("\n=== unified exec concept (commentary) ===");
console.log(
	"Real Codex unified_exec keeps a persistent environment; this chapter uses one-shot spawn only.",
);
