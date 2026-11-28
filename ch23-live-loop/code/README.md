# ch23 实况闭环 — 教学代码

这一章会向真实模型发请求。第 13–18 章的回复是写死的；这里的文本和工具调用来自接口。

## 准备

```bash
npm install

export OPENAI_API_KEY="sk-..."
export OPENAI_BASE_URL="https://api.openai.com/v1"   # 兼容接口也行，地址要带 /v1
export OPENAI_MODEL="gpt-4o-mini"                    # 可选
```

没设 `OPENAI_API_KEY` 时，程序会说明缺什么并退出，不会发请求。

## 运行

```bash
# 一次性
npx tsx src/index.ts "当前目录里有哪些文件？挑一个短的读出来"

# 指定模型
npx tsx src/index.ts --model gpt-4o-mini "读一下 package.json 的 name 字段"

# 交互
npx tsx src/index.ts
```

工作目录是你启动命令时所在的目录。工具只能列出、读取这个目录里面的文件。当前目录若有 `AGENTS.md`，会截断后放进系统消息。

## 你会看到

1. stderr 上的 `[sample N]`：模型名、估算 token、真正请求的 URL
2. stdout 上模型逐段打出来的文字
3. 若模型要看文件：`[tool]` 和 `[tool result]`，然后下一轮 `[sample]`
4. 没有工具调用时这一轮结束

跟踪信息在 stderr，模型正文在 stdout。

## 和模拟章节的差别

请求体是真的 JSON，POST 到 `/chat/completions`，`stream: true`。解析的是 SSE 的 `data:` 行，不是手写数组。工具结果以 `role: "tool"` 写回消息列表，再发下一次请求。

## 文件

- `src/index.ts` — 装配、请求、SSE、工具、采样循环
