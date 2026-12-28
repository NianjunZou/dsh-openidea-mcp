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

> 本文档为面向 AI 编程代理与开发者的**工程边界与文档路由指南**。完整设计见 [docs/DESIGN.md](docs/DESIGN.md)，文档地图见 [docs/README.md](docs/README.md)。

---

## 1. 运行环境与常用命令

- **技术栈**：Pure ESM（`"type": "module"`），Node.js `>=22.19`，零第三方运行时依赖，零构建直跑（`src/host/` 直接执行）。
- **目标宿主与协议**：DeepSeek Harness `^0.4.0-rc.1`（在 `0.4.0-rc.1` 核验）+ MCP Streamable HTTP（`2025-06-18`）+ OpenIDEA IDE `mcp/server.json`。
- **常用命令**：
  - 完整检查（manifest、patch、locale/detail、icon、文档链接、防泄漏及全部单测）：`npm run check`
  - 仅运行单元测试：`npm test`

---

## 2. 按需文档路由

1. **系统架构、目标/非目标与核心不变量**：[docs/DESIGN.md](docs/DESIGN.md)
2. **DSH 宿主与 MCP 外部契约真源**：[docs/CONTRACTS.md](docs/CONTRACTS.md)
3. **合规基线、DoR/DoD 门禁与升级 SOP**：[docs/STANDARDS.md](docs/STANDARDS.md)
4. **插件详情页文案**：[docs/DETAIL.md](docs/DETAIL.md) / [docs/DETAIL.zh.md](docs/DETAIL.zh.md)

---

## 3. 工程红线（Boundaries）

### Always（必须遵守）
- 任何代码、manifest 或文档改动收尾前 **MUST** 运行 `npm run check` 且全部通过。
- `cordis.patch.yml` 中带 scope 的包名 **MUST** 加引号：`name: '@pianner/dsh-openidea-mcp'`。
- Host 入口 [src/host/index.js](src/host/index.js) **MUST** 使用具名导出（`export const name`、`export const inject`、`export function apply`），绝不使用 `export default`。
- `apply(ctx)` **MUST** 保持无网络/无子进程延迟初始化，确保 IDE 未运行时插件也能正常加载。
- 每次调用 **MUST** 重新读取 `server.json`，发现 `port`/`token` 变化即清空缓存重建会话，遇 `404` 会话过期最多自动重试一次。
- `Authorization` Bearer 令牌 **MUST NOT** 出现在任何报错消息、日志或持久化文件中。

### Ask First（先确认再动）
- 新增运行时 npm 依赖，或修改 `package.json` 中的 `dsh` / `engines` 字段。
- 改变 `openidea` 工具的参数名（`tool` / `arguments` / `group`）或默认注册策略。

### Never（绝对禁止）
- **禁止**在插件内部自动拉起或重启 OpenIDEA IDE，或回退成 `openidea --mcp-stdio` 子进程模式。
- **禁止**把全量工具目录硬编码或常驻注入到模型工具参数/系统提示中。
- **禁止**使用 `redirect: 'follow'`（必须保持 `redirect: 'error'`，限制在回环端点）。
- **禁止**在仓库提交 `docs/archive/` 临时草稿、本机绝对家目录路径、内部代号、凭据或令牌。

---

## 4. Git 提交与文档维护规范

- 采用 Conventional Commits：`type(scope): short summary`（例如 `feat(openidea-mcp): support SSE single-message fallback`）。
- 契约或公共行为调整 **MUST** 同步更新 [docs/DESIGN.md](docs/DESIGN.md)、[docs/CONTRACTS.md](docs/CONTRACTS.md)、[docs/DETAIL.md](docs/DETAIL.md)、[docs/DETAIL.zh.md](docs/DETAIL.zh.md) 与 [CHANGELOG.md](CHANGELOG.md)。
