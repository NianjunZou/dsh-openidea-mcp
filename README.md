# @pianner/dsh-openidea-mcp

Compact, lazy Streamable-HTTP gateway to the running OpenIDEA IDE's built-in MCP server for DeepSeek Harness `^0.4.0-rc.1`.

面向 **DeepSeek Harness (DSH)** 的 **OpenIDEA IDE 工具网关插件（`v2.0.0`）**：不再为每个 DSH 进程额外拉起 `openidea --mcp-stdio`，也不在系统提示常驻数十行工具目录；改为按需读取 OpenIDEA 自己发布的 `mcp/server.json`，通过单个紧凑的 `openidea` 元工具完成分组目录发现、按需 schema 查询、`projectPath` 自动补全以及 IDE 重启无感重连。

## 版本与 DSH 兼容

| 基准 DSH 版本 | 兼容范围（`engines.dsh`） | 本插件版本 |
|---|---|---|
| `0.4.0-rc.1` | `^0.4.0-rc.1`（覆盖 `0.4.x`） | `2.0.0` |

## 安装与更新（npm）

- **首次安装**：在 DSH 中打开 **插件 → 添加插件**，输入 `@pianner/dsh-openidea-mcp`，点击 **安装** 并启用。
- **本地开发链接**：通过 DSH 的「插件 → 添加插件」选择本仓库目录。

## 用法概览

```text
openidea {}                                                 → 分组列出全部 IDE 工具
openidea { group: "search" }                                → 仅查看指定分组的工具列表
openidea { tool: "search_symbol" }                          → 仅返回描述与实时 inputSchema，不执行
openidea { tool: "search_symbol", arguments: { query: "ClusterService" } }
                                                            → 执行工具（缺省 projectPath 时自动取当前会话目录）
```

## Documentation

- Developer & AI Agent Guide: [AGENTS.md](AGENTS.md)
- Plugin Contract & Reversibility: [PLUGIN-CONTRACT.md](PLUGIN-CONTRACT.md)
- Contributing Guide: [CONTRIBUTING.md](CONTRIBUTING.md)
- Documentation Map: [docs/README.md](docs/README.md)
- Master System Design Document: [docs/DESIGN.md](docs/DESIGN.md)
  - [01 — Streamable HTTP Transport, `server.json` / `servers/*.json` Discovery & Session Lifecycle](docs/design/01-transport-and-session-lifecycle.md)
  - [02 — Domain Catalog, Schema Inspection & `projectPath` Routing](docs/design/02-catalog-and-schema-routing.md)
- Host & MCP External Contracts: [docs/CONTRACTS.md](docs/CONTRACTS.md)
- Engineering Compliance & Upgrade Standards: [docs/STANDARDS.md](docs/STANDARDS.md)
- Plugin Manager Details: [docs/DETAIL.md](docs/DETAIL.md) / [docs/DETAIL.zh.md](docs/DETAIL.zh.md)
- Changelog: [CHANGELOG.md](CHANGELOG.md)
- Security Policy: [SECURITY.md](SECURITY.md)

## Verification

```sh
npm ci
npm run lint
npm run check
```
