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

> **文档规范声明**：本文档参照 Google Engineering Design Doc 与 Apache Hadoop Specification 结构编写。文中 **MUST / MUST NOT / SHOULD / MAY** 遵循 RFC 2119 规范语义。各关键子系统的协议状态机、数据结构与边界矩阵独立成章，见 [design/](README.md#文档地图)。

---

## 1. 背景与定位（Context & Scope）

通用 MCP 客户端通过 `stdio` 接入 OpenIDEA IDE 时存在两项结构性开销：其一，每个 DeepSeek Harness（DSH）Host 进程启动都会额外派生 `openidea --mcp-stdio` 伴生子进程；其二，`toolLoading: on-demand` 仍会在每轮系统提示词常驻数十行工具目录摘要，并在首次使用前要求额外一次 `load_tools` 往返。

实际上，运行中的 OpenIDEA IDE 本身已经托管了一个内置 MCP Streamable HTTP 服务端，并将监听地址、端口与 Bearer 令牌写入本机 `mcp/server.json`。`@pianner/dsh-openidea-mcp` 在 DSH Host 与 OpenIDEA IDE 之间建立一层**零运行时依赖、延迟连接、单工具收敛**的本地网关，使代理以极低上下文成本按需发现并调用全部 IDE 工具。

### 1.1 目标（Goals）
- **G1 — 上下文与往返最小化**：常驻仅暴露 1 个 `openidea` 工具与精简引导；工具目录按需分组输出，参数 `inputSchema` 仅在省略 `arguments` 时返回。
- **G2 — 零额外进程与重启自愈**：不派生任何子进程；每次调用重读 `mcp/server.json`，IDE 重启更换端口/令牌后透明重建会话。
- **G3 — 零阻塞加载**：`apply()` 阶段不读取磁盘登记文件、不发起网络连接，OpenIDEA 未启动时 DSH 也能正常完成装配。
- **G4 — Schema 驱动默认工作目录补全**：仅当 IDE 返回的实时 `inputSchema.properties.projectPath` 存在且调用方未给非空值时，自动从宿主 `workingDirectory` 补全。

### 1.2 非目标（Non-Goals）
- **NG1 — 不托管 IDE 生命周期**：不启动、不重启 OpenIDEA，不写入或修改 IDE 配置与信任项目列表。
- **NG2 — 不硬编码 IDE 工具清单或参数表**：全部工具定义实时源自 `tools/list`，未知工具自动进入 `other` 分组。
- **NG3 — 不支持远端非回环或跨主机代理**：严格限制在本地 `server.json` 声明的回环端点，禁用 HTTP 重定向。

---

## 2. 系统全景架构与模块拓扑

### 2.1 系统架构图

```mermaid
flowchart LR
  subgraph DSH["DeepSeek Harness Host (^0.4.0-rc.1)"]
    TOOLS["ctx.tools.register('openidea')"]
    WD["ctx.get('workingDirectory') (optional)"]
  end

  subgraph PLUGIN["@pianner/dsh-openidea-mcp (Pure ESM)"]
    ENTRY["src/host/index.js<br/>参数分派 · projectPath 补全 · guidance 注入"]
    CATALOG["src/host/catalog.js<br/>10 域分组 · 实时 schema · 拼写纠错"]
    CLIENT["src/host/client.js<br/>server.json 读检 · Streamable HTTP · 404 重试"]
  end

  subgraph IDE["Running OpenIDEA IDE"]
    REG["mcp/server.json<br/>(address · port · token)"]
    MCP["POST http://127.0.0.1:&lt;port&gt;/mcp"]
  end

  TOOLS <--> ENTRY
  ENTRY --> WD
  ENTRY --> CATALOG
  ENTRY --> CLIENT
  CLIENT --> REG
  CLIENT <--> MCP
```

### 2.2 模块职责映射表

| 模块文件 | 职责边界 | 所属专题 |
|---|---|---|
| [src/host/index.js](../src/host/index.js) | Cordis 具名导出入口（`name` / `inject` / `apply`）；注册 `openidea` 工具与 `mcp:openidea:usage` guidance；参数合法性检查、`projectPath` 补全与路由分派。 | 总览 / [专题二](design/02-catalog-and-schema-routing.md) |
| [src/host/client.js](../src/host/client.js) | `OpenIdeaClient`；按需读取 `server.json`、管理 Streamable HTTP 会话与单飞初始化、JSON/SSE 双协议解码、端口/令牌变更重置、`404` 过期会话重试与错误脱敏。 | [专题一](design/01-transport-and-session-lifecycle.md) |
| [src/host/catalog.js](../src/host/catalog.js) | 10 域静态分类规则、工具首行摘要裁剪、分组目录渲染、精确/唯一大小写不敏感查找、基于子串与词元重叠度的纠错建议以及工具 schema 展示。 | [专题二](design/02-catalog-and-schema-routing.md) |

---

## 3. 核心系统不变量（Core Invariants）

所有代码变更 **MUST** 保持以下系统不变量（由 [scripts/check.mjs](../scripts/check.mjs) 与 [tests/plugin.test.js](../tests/plugin.test.js) 持续守卫）：

1. **延迟连接不变量**：`apply(ctx)` 仅执行同步工具注册，**MUST NOT** 读取 `server.json` 或发起 HTTP 请求；IDE 未运行时加载不得报错。
2. **令牌零泄露不变量**：`server.json` 中的 `token` **MUST** 仅存于内存请求头 `Authorization: Bearer`，任何报错消息、返回文本或持久化数据 **MUST NOT** 包含令牌原文。
3. **单飞建连与变更重置不变量**：并发调用共享 `sessionPromise` 单飞初始化；每次调用开始前比对最新 `server.json` 的 `url` 与 `token`，任意变化 **MUST** 先执行 `reset()` 再建连。
4. **回环防重定向与有界取消不变量**：所有 `fetch` 请求 **MUST** 设置 `redirect: 'error'` 与 `AbortSignal.any([signal, timeout])`（默认 120s），且调用方中止时直接透传取消错误而不触发重连。
5. **Schema 驱动参数补全不变量**：仅当 IDE 返回的实时 `inputSchema.properties.projectPath` 存在且调用方未提供非空字符串时，才读取 `workingDirectory` 注入 `projectPath`；插件 **MUST NOT** 猜测或填充其他参数。
6. **停用无残留不变量**：插件不写入本地磁盘、不启动定时器或子进程；Cordis effect 销毁即完全撤回 `openidea` 工具。

---

## 4. 核心子系统专题索引

1. **[专题一：Streamable HTTP 传输、`server.json` 发现与有界会话生命周期](design/01-transport-and-session-lifecycle.md)** — `readServerInfo` 校验、`OpenIdeaClient` 连接状态机、SSE/JSON 双解、`404` 过期重试与错误归因矩阵。
2. **[专题二：工具分组目录、拼写建议与 `projectPath` Schema 路由](design/02-catalog-and-schema-routing.md)** — `openidea` 四象限路由语义、10 域分类表、拼写纠错评分与 `workingDirectory` 衔接。

---

## 5. 安全、隐私与风控模型（Security, Privacy & Compliance）

- **本地回环传输边界**：仅读取本机 `server.json`（或显式环境变量 `OPENIDEA_MCP_SERVER_JSON`）中 IDE 自身公布的回环地址（默认 `127.0.0.1`），并强制 `redirect: 'error'` 防止服务端或中间响应跳转至外网地址。
- **凭据最小暴露面**：Bearer Token 随每次 `readServerInfo()` 在内存读取并直接拼入 `Authorization` Header；HTTP 错误截取上限 300 字符且不含请求头，缺少或损坏 `server.json` 时仅返回文件路径与结构错误说明。
- **防泄漏静态门禁**：[scripts/check.mjs](../scripts/check.mjs) 拦截源码与文档中的本机绝对家目录路径、RFC1918 私网 IP 及常见密钥前缀。

---

## 6. 架构决策记录（ADRs & Alternatives Considered）

| ADR | 决策 | 否决的备选方案与原因 |
|---|---|---|
| **ADR-001** | 直连 IDE 内置 Streamable HTTP `/mcp`（读取 `mcp/server.json`） | 否决 **沿用 `@deepseek-ai/dsh-mcp-client` + `openidea --mcp-stdio`**（每个 DSH Host 进程都会额外起一个伴生子进程增加启动延迟与内存开销，且 IDE 重启后旧 stdio 连接无法自动刷新端口/令牌） |
| **ADR-002** | 单一 `openidea` 元工具（`{}` 列目录 / 缺 `arguments` 看 schema / 传 `arguments` 执行） | 否决 **平铺注册 60+ IDE 工具**或 **`toolLoading: on-demand` 全量摘要目录**（前者占用数千 token 系统上下文，后者仍要求模型先记忆 `load_tools` 再二次调参，历史实际触达率极低） |
| **ADR-003** | 零运行时依赖（原生 `fetch` + 轻量手写 SSE/JSON-RPC 解码） | 否决 **引入重型 `@modelcontextprotocol/sdk` 客户端传输栈**（仅做单端口 POST + SSE 提取，原生 Node 22 `fetch` 与 `AbortSignal.any` 更轻量、零传递依赖、更易审计） |
| **ADR-004** | `engines.dsh` 声明为 `^0.4.0-rc.1`（覆盖 `0.4.x`） | 否决 **锁定单一补丁版本**（避免 `0.4.x` 小版本迭代时因版本区间过窄触发宿主拒载） |

---

## 7. 兼容性、迁移与回滚设计（Compatibility, Migration & Rollback）

- **替代通用 MCP 接入迁移**：从 `@deepseek-ai/dsh-mcp-client` 的 `openidea` stdio 配置迁移到 `@pianner/dsh-openidea-mcp` 时，只需在 Profile 移除旧 `openidea` MCP 行并启用本插件，无持久化数据迁移成本。
- **零侵入回滚**：停用或卸载本插件后，`openidea` 工具立即从工具注册表撤回，DSH 原生工具与 OpenIDEA IDE 配置均不受影响；随时可恢复旧 stdio MCP 配置。

---

## 8. 测试与验收策略（Testing & Verification Strategy）

### 8.1 自动化门禁（`npm run check`）
1. **静态合规守卫（[scripts/check.mjs](../scripts/check.mjs)）**：校验 `package.json` 导出与 `engines.dsh`、引号化 `cordis.patch.yml`、双语 `locale/*.json` 与 `DETAIL*.md`、图标体积、必需设计文档完整性、相对链接有效性、防路径/IP/密钥泄漏及全量 JS 语法检查。
2. **离线行为测试（[tests/plugin.test.js](../tests/plugin.test.js)）**：基于本地 `node:http` 模拟 MCP 服务端运行 8 项回归用例，覆盖延迟装配、分组过滤、仅查 schema 不执行、`projectPath` 自动补全与显式优先、RPC/工具错误提示与纠错建议、IDE 重启换端口/令牌自动重连、`server.json` 异常不泄密及 `404` 会话过期单次重试。

### 8.2 实机与集成验收
- 在运行 OpenIDEA IDE 与 DSH `0.4.0-rc.1` 的本机环境中验证 `openidea {}`、`openidea { tool: "search_symbol" }`、`openidea { tool: "get_workspace_roots", arguments: {} }` 及未开启项目的提示反馈。
