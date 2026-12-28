# Changelog

## 2.0.0 — 2026-12-29

- **工程结构标准化与公开化**：按独立 DSH 插件仓库规范重组为 `@pianner/dsh-openidea-mcp`，入口迁移至 `src/host/index.js`，补齐 `SECURITY.md`、`LICENSE`、`AGENTS.md`、`docs/{README,DESIGN,CONTRACTS,STANDARDS,DETAIL,DETAIL.zh}.md` 与 `scripts/check.mjs` 自动化检查。
- **传输**：直连运行中 OpenIDEA IDE 的 Streamable HTTP `/mcp`；每次调用重读 `mcp/server.json`，IDE 重启后自动重连，不再额外拉起 `openidea --mcp-stdio` 子进程。
- **资源与触发**：去掉通用 MCP 客户端的 `load_tools` 与几十行常驻系统提示目录；收敛为单个常驻 `openidea` 元工具 + 精简使用引导，支持 `group` 分组浏览、省略 `arguments` 仅看实时 schema 与拼写建议，并在 `projectPath` 缺省时自动读取当前会话工作目录。
- **健壮性**：IDE 未运行也能无阻塞加载插件（延迟连接）；端口/令牌变化自动重连；`404` 过期会话自动重试一次；错误信息严禁泄露令牌。
- **验证**：8 项行为测试（模拟 MCP HTTP 服务）与 `scripts/check.mjs` 全部通过。
