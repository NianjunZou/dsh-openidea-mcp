---
id: dsh-openidea-mcp-docs-index
title: '@pianner/dsh-openidea-mcp 设计文档总目录'
status: active
version: 2.0.0
target_host: 'DeepSeek Harness ^0.4.0-rc.1 (verified on 0.4.0-rc.1)'
upstream_protocol: 'MCP Streamable HTTP (2025-06-18) / OpenIDEA mcp/server.json'
updated: 2026-12-29
---

# `@pianner/dsh-openidea-mcp` 设计文档体系

本目录是 `@pianner/dsh-openidea-mcp` 的**唯一权威技术文档真源**，参照 **Google Engineering Design Doc** 与 **Apache Hadoop Specification** 范式组织，各层次职责单一、互不重复。

---

## 文档地图

| 文档 | 角色定位 | 适用读者 |
|---|---|---|
| [AGENTS.md](../AGENTS.md) | 工程协作红线、常用命令与 AI 代理检索路由 | AI Agent / 协作者 |
| [DESIGN.md](DESIGN.md) | **主设计文档**：背景目标、非目标、系统全景架构、RFC 2119 核心不变量、安全模型、架构决策记录（ADR）、兼容性与验收策略 | 架构师 / 研发 / 审稿人 |
| [design/01-transport-and-session-lifecycle.md](design/01-transport-and-session-lifecycle.md) | **专题一**：Streamable HTTP 传输、`server.json` 发现、会话状态机与错误归因矩阵 | 研发 / 稳定性评审 |
| [design/02-catalog-and-schema-routing.md](design/02-catalog-and-schema-routing.md) | **专题二**：10 域分组目录、按需 schema 展示、拼写纠错与 `projectPath` 自动补全 | 研发 / 工具体验评审 |
| [CONTRACTS.md](CONTRACTS.md) | **外部契约真源**：经 `cordis_inspect` 核验的 DSH `^0.4.0-rc.1` 宿主服务契约与 MCP Streamable HTTP 协议规范 | 研发 / 升级维护者 |
| [STANDARDS.md](STANDARDS.md) | **研发与迭代规范**：DSH 插件合规基线、文档写入/Slop 检查规范、DoR/DoD 门禁及升级 SOP | 维护者 / AI Agent |
| [DETAIL.md](DETAIL.md) / [DETAIL.zh.md](DETAIL.zh.md) | DSH 插件管理器详情页元信息（由 `locale/en.json` 与 `locale/zh.json` 引用） | 终端用户 |

---

## 按场景阅读路径

| 场景 | 推荐路径 |
|---|---|
| **架构评审 / 快速理解全局设计与 ADR** | [DESIGN.md](DESIGN.md) → 按需深入 `design/01..02` |
| **排查 `server.json`、IDE 重启重连与 404/超时** | [design/01-transport-and-session-lifecycle.md](design/01-transport-and-session-lifecycle.md) |
| **排查工具分组、纠错建议或 `projectPath` 补全** | [design/02-catalog-and-schema-routing.md](design/02-catalog-and-schema-routing.md) |
| **核查安全边界与 DSH 宿主版本升级兼容性** | [CONTRACTS.md](CONTRACTS.md) → [STANDARDS.md](STANDARDS.md) |
