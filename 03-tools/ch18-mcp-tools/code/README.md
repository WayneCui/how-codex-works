# ch18 MCP 工具接入 — 教学代码

演示 MCP server 的工具怎样被命名、注册，并和内置工具走同一个分发路径。

## 运行

```bash
npm install
npx tsx src/index.ts
```

## 你会看到

1. `mcp__filesystem__read_file` 这样的命名规则
2. MCP 工具 spec 注册进 ToolRegistry
3. `router.build_tool_call` 把 MCP 调用和内置 shell 调用同等对待
4. 执行结果变成 `function_call_output` 进历史
