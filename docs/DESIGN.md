---
id: dsh-openidea-mcp-design
title: '@pianner/dsh-openidea-mcp 系统设计文档'
status: active
version: 2.0.0
target_host: 'DeepSeek Harness ^0.4.0-rc.1 (verified on 0.4.0-rc.1)'
upstream_protocol: 'MCP Streamable HTTP (2025-06-18) / OpenIDEA mcp/server.json'
updated: 2026-12-29
---

# `@pianner/dsh-openidea-mcp` 系统设计文档

> **文档规范声明**：文中 **MUST / MUST NOT / SHOULD / MAY** 遵循 RFC 2119 规范语义。外部宿主与协议细节见 [CONTRACTS.md](CONTRACTS.md)。

---

## 1. 背景与定位（Context & Scope）

通用 MCP 客户端通过 `stdio` 接入 OpenIDEA 时，存在两项结构性开销：每个 DSH Host 启动都会派生额外 `openidea --mcp-stdio` 子进程，且系统提示每轮都要携带数十行工具目录摘要。实际上运行中的 OpenIDEA IDE 本身已经启动了内置 MCP Streamable HTTP 服务，并将端口与 Bearer 令牌写入 `mcp/server.json`。

`@pianner/dsh-openidea-mcp` 用一个**零运行时依赖、延迟连接**的单一网关工具 `openidea` 替代通用 MCP 客户端，直接复用 IDE 自身服务。

### 1.1 目标（Goals）
- **G1 — 低上下文占用**：常驻仅暴露 1 个 `openidea` 工具与精简引导；工具目录按需分组返回，参数 schema 按需实时查询。
- **G2 — 零额外进程与无感重连**：不派生子进程；每次调用重读 `mcp/server.json`，IDE 重启更换端口/令牌后自动重建会话。
- **G3 — 零阻塞加载**：`apply()` 不发起网络或进程调用，IDE 未运行也不影响 DSH 启动。
- **G4 — 默认工作目录衔接**：目标工具 schema 含 `projectPath` 且调用方未传时，自动从宿主 `workingDirectory` 补全。

### 1.2 非目标（Non-Goals）
- **NG1 — 不托管 IDE 生命周期**：不启动、不重启 OpenIDEA，也不修改 IDE 配置或信任项目列表。
- **NG2 — 不硬编码 IDE 工具集**：全部工具名、描述与 `inputSchema` 均来自实时 `tools/list`，未知新工具自动归入 `other` 分组。
- **NG3 — 不做跨主机代理**：仅访问本机 `server.json` 声明的回环端点，禁止 HTTP 重定向。

---

## 2. 系统架构与模块拓扑

```mermaid
flowchart LR
  subgraph DSH["DeepSeek Harness Host (^0.4.0-rc.1)"]
    TOOLS["ctx.tools.register('openidea')"]
    WD["ctx.get('workingDirectory') (optional)"]
  end

  subgraph PLUGIN["@pianner/dsh-openidea-mcp (Pure ESM)"]
    ENTRY["src/host/index.js<br/>参数分派 · projectPath 补全 · 引导注入"]
    CATALOG["src/host/catalog.js<br/>10 域分组 · 实时 schema · 拼写纠错"]
    CLIENT["src/host/client.js<br/>server.json 读检 · Streamable HTTP · 404 重试"]
  end

  subgraph IDE["Running OpenIDEA IDE"]
    REG["mcp/server.json<br/>(port / token / address)"]
    MCP["POST http://127.0.0.1:&lt;port&gt;/mcp"]
  end

  TOOLS <--> ENTRY
  ENTRY --> WD
  ENTRY --> CATALOG
  ENTRY --> CLIENT
  CLIENT --> REG
  CLIENT <--> MCP
```

### 模块职责表

| 模块 | 职责边界 |
|---|---|
| [src/host/index.js](../src/host/index.js) | 注册 `openidea` 工具与 `mcp:openidea:usage` guidance；按 `tool`/`arguments`/`group` 分流到目录查询、schema 检查或工具执行；从 `workingDirectory` 自动填充 `projectPath`。 |
| [src/host/client.js](../src/host/client.js) | 读取 `OPENIDEA_MCP_SERVER_JSON` 或默认 `server.json`；管理 `initialize → notifications/initialized → tools/list → tools/call` 会话；解析 JSON 与 SSE 响应；处理重启变更与单次 `404` 会话过期重试；严格隔离令牌防止错误日志泄漏。 |
| [src/host/catalog.js](../src/host/catalog.js) | 将实时工具按 `workspace`、`search`、`edit`、`git`、`http`、`run`、`debug`、`database`、`devcontainer`、`automation`、`other` 分组渲染，提供大小写容错查找与词元相似度纠错建议。 |

---

## 3. 核心不变量（Invariants）

1. **延迟连接**：`apply(ctx)` 仅执行同步工具注册，**MUST NOT** 读取 `server.json` 或发起 HTTP 请求。
2. **令牌零泄露**：`server.json` 中的 `token` **MUST** 仅用于内存中的 `Authorization: Bearer` 请求头，任何异常消息不得包含令牌原文。
3. **无禁止重定向**：HTTP 请求 **MUST** 设置 `redirect: 'error'` 与有限超时（默认 120s），且与调用方 `exec.signal` 联动取消。
4. **Schema 驱动参数补全**：仅当 IDE 返回的 `inputSchema.properties.projectPath` 存在且调用方未提供非空值时，才注入当前会话工作目录；绝不猜测其他参数。
5. **停用无残留**：Cordis effect 自动注销 `openidea` 工具，无定时器、子进程或持久化写入。

---

## 4. 验证策略

- **离线行为回归**（[tests/plugin.test.js](../tests/plugin.test.js)）：启动本地模拟 MCP HTTP 服务，覆盖延迟加载、分组目录过滤、仅查 schema 不执行、`projectPath` 自动补全与显式覆盖、MCP 错误提示与拼写建议、IDE 重启更换端口/令牌自动重连、`server.json` 缺损不泄密、`404` 会话失效单次重试共 8 项测试。
- **静态合规门禁**（[scripts/check.mjs](../scripts/check.mjs)）：校验 manifest、引号化 `cordis.patch.yml`、locale/detail、图标大小、文档链接与防泄漏、JS 语法。
