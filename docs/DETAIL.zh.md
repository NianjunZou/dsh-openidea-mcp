# OpenIDEA IDE 工具网关

通过单个轻量 `openidea` 网关工具将 DeepSeek Harness 直连到**运行中的 OpenIDEA IDE** 内置 MCP 服务。

## 核心能力

- **按需目录发现与实时 Schema 查询**：调用 `openidea {}` 按功能域（`workspace`、`search`、`edit`、`git`、`http`、`run`、`debug`、`database`、`devcontainer`、`automation`、`other`）浏览工具；省略 `arguments`（如 `openidea { tool: "search_symbol" }`）时只返回完整描述与实时 `inputSchema`，不触发执行。
- **零额外子进程与极低上下文占用**：以回环 Streamable HTTP（`POST http://127.0.0.1:<port>/mcp`）取代 `openidea --mcp-stdio` 伴生子进程与几十行的静态工具目录提示词。
- **IDE 重启无感重连**：每次调用重读 OpenIDEA 的 `mcp/server.json`；端口或令牌变化时自动重建会话，遇到 `404` 会话过期自动重试一次，且令牌绝不出现在错误输出中。
- **`projectPath` 自动补全**：当目标工具的实时 schema 接收 `projectPath` 且调用方未传入时，自动使用当前 DSH 会话的工作目录。
- **延迟加载**：插件激活阶段不发起网络连接，OpenIDEA 未启动时 DSH 也能正常加载；首次调用时再按需连接。

## 使用限制

- 需要 DeepSeek Harness `^0.4.0-rc.1`、Node.js `>=22.19`，以及本机正在运行的 OpenIDEA IDE（提供 `mcp/server.json` 或通过 `OPENIDEA_MCP_SERVER_JSON` 指定）。
- 插件不会代为启动或重启 OpenIDEA，也不会修改 IDE 设置或 `backgroundProjectPaths`。
