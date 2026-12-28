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

本目录是 `@pianner/dsh-openidea-mcp` 的**权威技术文档真源**。

---

## 文档地图

| 文档 | 角色定位 | 适用读者 |
|---|---|---|
| [AGENTS.md](../AGENTS.md) | 工程协作红线、常用命令与检索路由 | AI Agent / 协作者 |
| [DESIGN.md](DESIGN.md) | **主设计文档**：背景目标、非目标、系统架构、核心不变量、安全边界与验证策略 | 架构师 / 研发 / 审稿人 |
| [CONTRACTS.md](CONTRACTS.md) | **外部契约真源**：DSH `^0.4.0-rc.1` 宿主服务契约与 MCP Streamable HTTP / `server.json` 规范 | 研发 / 升级维护者 |
| [STANDARDS.md](STANDARDS.md) | **研发与迭代规范**：DSH 插件合规基线、DoR/DoD 门禁及升级 SOP | 维护者 / AI Agent |
| [DETAIL.md](DETAIL.md) / [DETAIL.zh.md](DETAIL.zh.md) | DSH 插件管理器详情页元信息（由 `locale/en.json` 与 `locale/zh.json` 引用） | 终端用户 |
