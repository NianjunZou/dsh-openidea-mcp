# Changelog

## 2.0.0 — 2026-12-29

- **OpenIDEA 原生 MCP 深度对齐**：支持 `OPENIDEA_DATA_DIR` 与 macOS/Linux/Windows 跨平台数据目录解析；主 `mcp/server.json` 失效时自动回退读取 `mcp/servers/<pid>-<port>.json` 中的存活实例；通配地址 `0.0.0.0`/`::` 归一化为回环并拒绝非回环地址；展示工具 `annotations`（`[read-only]` / `[destructive]`），补全 `resource_link`/`image` 结果呈现与 `refresh: true` 目录刷新参数，并在 `ctx.effect` 清理客户端状态。
- **工程结构与规范化**：按独立 DSH 插件仓库规范重组为 `@pianner/dsh-openidea-mcp`，入口迁移至 `src/host/index.js`，补齐 `PLUGIN-CONTRACT.md`、`CONTRIBUTING.md`、`SECURITY.md`、`LICENSE`、`AGENTS.md`、`eslint.config.js`、`.github/workflows/{ci,publish}.yml`、`docs/{README,DESIGN,CONTRACTS,STANDARDS,DETAIL,DETAIL.zh}.md`、`docs/design/*.md` 与 `scripts/check.mjs` 自动化门禁。
- **传输与上下文优化**：直连运行中 OpenIDEA IDE 的 Streamable HTTP `/mcp`；每次调用重读登记文件，IDE 重启后自动重连，不再额外拉起 `openidea --mcp-stdio` 子进程；收敛为单个常驻 `openidea` 元工具，支持 `group` 分组浏览、省略 `arguments` 仅看实时 schema 与拼写建议，并在 `projectPath` 缺省时自动读取当前会话工作目录。
- **验证**：11 项行为测试（含多实例兜底、注解与生命周期可逆性验证）、ESLint 检查与 `scripts/check.mjs` 全部通过。
