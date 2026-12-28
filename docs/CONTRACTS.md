---
id: dsh-openidea-mcp-contracts
title: '外部契约真源（DSH ^0.4.0-rc.1 & MCP Streamable HTTP）'
status: active
version: 2.0.0
target_host: 'DeepSeek Harness ^0.4.0-rc.1 (verified on 0.4.0-rc.1)'
upstream_protocol: 'MCP Streamable HTTP (2025-06-18)'
updated: 2026-12-29
---

# 外部契约真源（DSH `^0.4.0-rc.1` & MCP Streamable HTTP）

> 返回 [文档总目录](README.md) ｜ 主设计文档：[DESIGN.md](DESIGN.md)

本文档汇总 `@pianner/dsh-openidea-mcp` 直接依赖的 DeepSeek Harness `^0.4.0-rc.1` 宿主接口与 OpenIDEA MCP 协议契约。宿主签名均经运行版 `0.4.0-rc.1` 的 `cordis_inspect` 实测核验。

---

## 1. DeepSeek Harness Host 契约（`^0.4.0-rc.1`）

### 1.1 `tools`（硬依赖：`inject = ['tools']`）
- `register(tool: ToolDefinition): () => void`：注册 `openidea` 工具，disposer 随插件 Cordis effect 自动释放。
- `guidance` 字段：`{ section: 'mcp:openidea:usage', order: 'MCP_SERVERS', text }`，向系统提示注入精简按需引导。
- `execute(args, exec)`：接收 `exec.signal`（`AbortSignal`）与 `exec.agent?.session`。

### 1.2 `workingDirectory`（可选依赖：`ctx.get?.('workingDirectory')`）
- `get(session: Session): string`：返回指定会话的当前工作目录路径。
- 缺失或返回空串时安全降级为不自动填充 `projectPath`，不阻断调用。

### 1.3 Cordis 4.3 模块规范
- 具名导出 `name`、`inject`、`apply`（禁止 `export default`）。
- `cordis.patch.yml` 中带 scope 的包名使用引号：`name: '@pianner/dsh-openidea-mcp'`。

---

## 2. OpenIDEA MCP 协议契约

### 2.1 注册发现文件（`server.json`）
- 默认路径：`~/Library/Application Support/ai.l0ng.openidea/mcp/server.json`（可通过环境变量 `OPENIDEA_MCP_SERVER_JSON` 覆盖）。
- 必需字段：`port`（正整数）、`token`（非空字符串）；可选 `address`（默认 `127.0.0.1`）、`pid`、`version`。
- 端点地址：`http://${address}:${port}/mcp`。

### 2.2 MCP Streamable HTTP（`2025-06-18`）
- 请求头：
  - `Content-Type: application/json`
  - `Accept: application/json, text/event-stream`
  - `Authorization: Bearer <token>`
  - `MCP-Protocol-Version: 2025-06-18`（初始化后按服务端协商版本携带）
  - `mcp-session-id`：由 `initialize` 响应头返回，后续请求必需携带
- 调用序列：`initialize` → `notifications/initialized` → `tools/list` / `tools/call`。
- 响应兼容：支持普通 `application/json` 及 `text/event-stream`（`data:` SSE 帧）。
- 结果提取：`toolResultText()` 按序读取 `content[]` 中的 `text` 块与 `resource.text` 块（其余二进制块以摘要占位），为空时回退 `structuredContent`。
- 会话失效恢复：若 `tools/list` 或 `tools/call` 收到包含 `session` 的 `HTTP 400/404`，客户端清空缓存后重新 `initialize` 并重试一次。
