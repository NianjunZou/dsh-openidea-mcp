---
id: dsh-openidea-mcp-agents-guide
title: 'AGENTS.md — @pianner/dsh-openidea-mcp 工程协作指南'
status: active
version: 2.0.0
audience: [agent, human]
source_of_truth: true
updated: 2026-12-29
---

# AGENTS.md — `@pianner/dsh-openidea-mcp`

> 本文档为面向 AI 编程代理与开发者的**机器优先工程边界与文档路由指南**。完整系统设计见 [docs/DESIGN.md](docs/DESIGN.md)，文档地图见 [docs/README.md](docs/README.md)。

---

## 1. 运行环境与常用命令

- **技术栈**：Pure ESM（`"type": "module"`），Node.js `>=22.19`，零第三方运行时依赖，零构建直跑（`src/host/` 直接执行）。
- **目标宿主与协议**：DeepSeek Harness `^0.4.0-rc.1`（在 `0.4.0-rc.1` 核验）+ MCP Streamable HTTP（`2025-06-18`）+ OpenIDEA IDE `mcp/server.json`。
- **常用命令**：
  - 安装依赖：`npm ci`
  - 完整检查（manifest、patch、locale/detail、icon、文档完整性与链接、防泄漏及全部单测）：`npm run check`
  - 仅运行单元测试：`npm test`

---

## 2. 按需文档路由（单一真相源原则）

每类事实仅维护于所属层级，避免跨文档重复叙述：

1. **全局架构、目标/非目标、核心不变量、安全模型与 ADR**：[docs/DESIGN.md](docs/DESIGN.md)
2. **专题一：Streamable HTTP 传输、`server.json` 发现与有界会话生命周期**：[docs/design/01-transport-and-session-lifecycle.md](docs/design/01-transport-and-session-lifecycle.md)
3. **专题二：工具分组目录、拼写建议与 `projectPath` Schema 路由**：[docs/design/02-catalog-and-schema-routing.md](docs/design/02-catalog-and-schema-routing.md)
4. **DSH 宿主与 MCP 外部契约真源**：[docs/CONTRACTS.md](docs/CONTRACTS.md)
5. **研发合规基线、文档写作约束与 DoR/DoD 门禁**：[docs/STANDARDS.md](docs/STANDARDS.md)
6. **插件详情页与安全策略**：[docs/DETAIL.md](docs/DETAIL.md) / [docs/DETAIL.zh.md](docs/DETAIL.zh.md) / [SECURITY.md](SECURITY.md)

---

## 3. 工程红线（Boundaries）

### Always（必须遵守）
- 任何代码、manifest 或文档改动收尾前 **MUST** 运行 `npm run check` 且全部通过。
- `cordis.patch.yml` 中带 scope 的包名 **MUST** 加引号：`name: '@pianner/dsh-openidea-mcp'`。
- Host 入口 [src/host/index.js](src/host/index.js) **MUST** 使用具名导出（`export const name`、`export const inject`、`export function apply`），绝不使用 `export default`。
- `apply(ctx)` **MUST** 保持延迟初始化（零网络、零磁盘、零子进程），确保 OpenIDEA 未运行时插件也能无阻塞加载。
- 每次调用 **MUST** 重读 `server.json`，发现 `port`/`token` 变化即清空会话并重连；遇包含 `session` 的 `HTTP 400/404` 最多重试一次。
- `Authorization` Bearer 令牌 **MUST NOT** 出现在任何报错消息、日志或持久化文件中；HTTP 请求 **MUST** 保留 `redirect: 'error'` 与有限超时。

### Ask First（先确认再动）
- 新增运行时 npm 依赖，或修改 `package.json` 中的 `dsh` / `engines` 字段。
- 调整 `openidea` 工具入参名称（`tool` / `arguments` / `group`）或默认工具注册策略。

### Never（绝对禁止）
- **禁止**在插件内拉起或重启 OpenIDEA IDE，或回退为 `openidea --mcp-stdio` 子进程模式。
- **禁止**把全量 IDE 工具清单硬编码或常驻注入系统提示。
- **禁止**在文档中堆砌推理过程、重复兄弟文档规则或标注入库态过时状态标签；统一使用相对路径 Markdown 链接。
- **禁止**在仓库提交 `docs/archive/` 临时草稿、本机绝对家目录路径、私网 IP 或凭据令牌。

---

## 4. Git 提交与文档同步规范

- 采用 Conventional Commits：`type(scope): short summary`（例如 `docs(openidea-mcp): align design specs with Google and Hadoop standards`），拆分为可独立通过 `npm run check` 的原子提交。
- 架构、契约或公共行为变更 **MUST** 同步更新 [docs/DESIGN.md](docs/DESIGN.md)、对应 `docs/design/*.md`、[docs/CONTRACTS.md](docs/CONTRACTS.md)、[docs/DETAIL.md](docs/DETAIL.md)、[docs/DETAIL.zh.md](docs/DETAIL.zh.md) 与 [CHANGELOG.md](CHANGELOG.md)。
