/**
 * ch09 — AGENTS.md 发现与 ContextualUserFragment 注入（教学版）
 * 对照：codex-rs/core/src/agents_md.rs, agents_md_manager.rs, context/world_state/agents_md.rs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_ROOT = path.join(__dirname, "fixtures", "project");

const AGENTS_MD = "AGENTS.md";
const SEPARATOR = "\n\n--- project-doc ---\n\n";

/** 教学版：向上查找项目根（以 .git 为标记；fixture 含最小 .git/HEAD） */
function findProjectRoot(cwd: string, markers = [".git"]): string {
	let dir = path.resolve(cwd);
	const root = path.parse(dir).root;
	while (true) {
		if (markers.some((m) => fs.existsSync(path.join(dir, m)))) return dir;
		if (dir === root) return path.resolve(cwd);
		dir = path.dirname(dir);
	}
}

/** 从项目根到 cwd（含）收集 AGENTS.md 路径，顺序：根 → 深 */
export function collectAgentsMdPaths(cwd: string): string[] {
	const projectRoot = findProjectRoot(cwd);
	const target = path.resolve(cwd);
	const paths: string[] = [];

	let dir = projectRoot;
	const rel = path.relative(projectRoot, target);
	const segments = rel ? rel.split(path.sep).filter(Boolean) : [];

	// 根目录
	const rootAgents = path.join(dir, AGENTS_MD);
	if (fs.existsSync(rootAgents)) paths.push(rootAgents);

	// 逐级向下
	for (const segment of segments) {
		dir = path.join(dir, segment);
		const candidate = path.join(dir, AGENTS_MD);
		if (fs.existsSync(candidate)) paths.push(candidate);
	}

	return paths;
}

/** 有界读取：总字节不超过 maxBytes（含拼接开销） */
export function loadAgentsMdContent(paths: string[], maxBytes: number): string {
	let remaining = maxBytes;
	const parts: string[] = [];
	for (const p of paths) {
		if (remaining <= 0) break;
		const header = `# from ${path.basename(path.dirname(p))}/${AGENTS_MD}\n`;
		const headerBytes = Buffer.byteLength(header, "utf8");
		if (headerBytes >= remaining) break;

		let body = fs.readFileSync(p, "utf8").trim();
		const bodyBudget = remaining - headerBytes;
		const bodyBytes = Buffer.byteLength(body, "utf8");
		if (bodyBytes > bodyBudget) {
			body = Buffer.from(body, "utf8").subarray(0, bodyBudget).toString("utf8");
		}
		parts.push(header + body);
		remaining -= headerBytes + Math.min(bodyBytes, bodyBudget);
	}
	return parts.join(SEPARATOR);
}

/** 模型可见的 user 片段 — 对照 ContextualUserFragment / UserInstructions */
export type ContextualUserFragment = {
	role: "user";
	kind: "agents_md";
	directory: string;
	text: string;
};

export function toContextualFragment(cwd: string, text: string): ContextualUserFragment {
	return {
		role: "user",
		kind: "agents_md",
		directory: cwd,
		text,
	};
}

/** 增量 diff：内容未变则不注入（不重写历史） */
export function renderAgentsMdDiff(
	previous: ContextualUserFragment | null,
	current: ContextualUserFragment | null,
): ContextualUserFragment | null {
	if (!current) {
		if (previous) {
			return {
				role: "user",
				kind: "agents_md",
				directory: previous.directory,
				text: "The previously provided AGENTS.md instructions no longer apply.",
			};
		}
		return null;
	}
	if (previous?.text === current.text) return null;
	if (previous) {
		return {
			...current,
			text: `These AGENTS.md instructions replace all previously provided AGENTS.md instructions.\n\n${current.text}`,
		};
	}
	return current;
}

export type PromptMessage = { role: "system" | "user" | "assistant"; content: string };

/** 组装 system + 可选 AGENTS 片段 + 用户消息 */
export function buildPrompt(
	system: string,
	userMessage: string,
	agentsFragment: ContextualUserFragment | null,
): PromptMessage[] {
	const messages: PromptMessage[] = [{ role: "system", content: system }];
	if (agentsFragment) {
		messages.push({
			role: "user",
			content: `[AGENTS.md @ ${agentsFragment.directory}]\n${agentsFragment.text}`,
		});
	}
	messages.push({ role: "user", content: userMessage });
	return messages;
}

function printPrompt(title: string, messages: PromptMessage[]) {
	console.log(`\n=== ${title} ===`);
	for (const m of messages) {
		const preview = m.content.length > 120 ? `${m.content.slice(0, 120)}…` : m.content;
		console.log(`[${m.role}] ${preview.replace(/\n/g, " ")}`);
	}
}

async function main() {
	const cwd = path.join(FIXTURE_ROOT, "subdir");
	console.log("cwd:", cwd);

	const paths = collectAgentsMdPaths(cwd);
	console.log("discovered AGENTS.md:", paths.map((p) => path.relative(FIXTURE_ROOT, p)));

	// 正常预算
	const fullText = loadAgentsMdContent(paths, 4096);
	const fragment = toContextualFragment(cwd, fullText);
	const prompt = buildPrompt("You are Codex.", "Refactor the auth module.", fragment);
	printPrompt("full budget", prompt);

	// 极小预算 → 截断
	const tinyBudget = 80;
	const truncated = loadAgentsMdContent(paths, tinyBudget);
	console.log(`\n=== truncate (max ${tinyBudget} bytes) ===`);
	console.log(truncated);
	console.log(`actual bytes: ${Buffer.byteLength(truncated, "utf8")}`);

	// 增量 diff：相同内容不重复注入
	const prev = fragment;
	console.log(prev);
	const same = renderAgentsMdDiff(prev, fragment);
	console.log("\n=== incremental diff (unchanged) ===");
	console.log("inject?", same !== null);

	const newFrag = toContextualFragment(cwd, fullText + "\n- New rule added.");
	const replaced = renderAgentsMdDiff(prev, newFrag);
	console.log("\n=== incremental diff (updated) ===");
	console.log(replaced?.text.split("\n")[0]);

	// current 为 null：这一轮发现不到 AGENTS.md。教学版直接传入，不另建空目录。
	const removed = renderAgentsMdDiff(prev, null);
	console.log("\n=== incremental diff (removed) ===");
	console.log(removed?.text);
}

await main();
