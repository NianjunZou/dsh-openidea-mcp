---
id: openidea-mcp-design-01-transport
title: '专题一：Streamable HTTP 传输、server.json 发现与会话生命周期'
status: active
version: 2.0.0
updated: 2026-12-29
---

# 专题一：Streamable HTTP 传输、`server.json` 发现与会话生命周期

> 返回 [主设计文档](../DESIGN.md) ｜ [文档总目录](../README.md) ｜ 下一篇：[专题二：目录与 Schema 路由](02-catalog-and-schema-routing.md)

**涉及源码**：[src/host/client.js](../../src/host/client.js)

---

## 1. 设计目标与问题域

1. **零启动耦合**：DSH 启动时 OpenIDEA 可能尚未运行，插件不得阻塞启动或缓存过期端口。
2. **IDE 重启透明自愈**：OpenIDEA 重启后会分配新回环端口与新随机 Bearer Token；插件必须在不重载 DSH 的前提下无缝切到新实例。
3. **协议响应兼容性**：MCP Streamable HTTP 服务端可能返回标准 `application/json` 或 `text/event-stream`（SSE），部分实现甚至在 `content-type` 为纯文本时仍以 SSE `data:` 包装单条 JSON-RPC 消息。
4. **并发与过期恢复**：多个工具调用并发到达时应复用同一初始化会话（单飞）；服务端进程重启或淘汰空闲 session 返回 `HTTP 404/400` 时应自动重建一次。

---

## 2. 会话连接与重连状态机

```mermaid
stateDiagram-v2
  [*] --> Uninitialized: apply() 延迟装配（零网络）
  Uninitialized --> ReadingRegistration: 首次调用 openidea
  ReadingRegistration --> Initializing: server.json 合法（单飞 sessionPromise）
  ReadingRegistration --> Error: 文件缺失或 port/token 非法
  Initializing --> Ready: initialize + mcp-session-id + notifications/initialized
  Ready --> Ready: 后续 tools/list 或 tools/call（url/token 未变）
  Ready --> Uninitialized: 检测到 server.json url/token 变化 -> reset()
  Ready --> Recovering: 非 RPC 400/404 且含 session 字样（retry=true）
  Recovering --> Ready: reset() -> ensureSession() 重试一次成功
  Recovering --> Error: 重试失败或遇业务 RPC 错误（不重试）
```

---

## 3. 关键机制详解

### 3.1 登记发现、多实例兜底与令牌隔离（`readServerInfo`）
- 优先读取 `env.OPENIDEA_MCP_SERVER_JSON`；未设置时按 `resolveDataDir(env, platform, home)` 跨平台解析目录（优先 `OPENIDEA_DATA_DIR`，其次 macOS `Application Support` / Linux `XDG_DATA_HOME` / Windows `APPDATA`）。
- 先读取 `<dataDir>/mcp/server.json` 并校验 `pid` 存活（`process.kill(pid, 0)`）；若主文件缺失、损坏或对应进程已退出，则扫描 `<dataDir>/mcp/servers/*.json`（按 `mtime` 降序），自动接管最新存活实例。
- `normalizeLoopbackAddress()` 将 `0.0.0.0` 归一化为 `127.0.0.1`、`::` 归一化为 `[::1]`，并严格拒绝任何非回环主机地址。
- 严格校验 `Number.isInteger(port) && port > 0` 与非空字符串 `token`；`token` 仅随返回对象存于内存并直接注入 `Authorization: Bearer <token>`，绝不出现在抛出的异常文本中。

### 3.2 单飞会话建立与并发防抖（`ensureSession`）
- 每次调用先比较当前缓存的 `this.opened`（`{ url, token }`）与最新 `server.json`；只要任一变化立即执行 `reset()` 清空 `session` 与 `tools` 目录缓存。
- 若多个并发工具调用同时发现未建连，通过共享 `this.sessionPromise` 合并为单次 `initialize` + `notifications/initialized` 握手，握手完成后在 `finally` 清理 `sessionPromise`。

### 3.3 双模响应解码与有界请求
- `#post()` 构造 `AbortSignal.any([signal, AbortSignal.timeout(120_000)])` 保护，并显式设置 `redirect: 'error'`。
- 若响应 `content-type` 含 `text/event-stream`，使用 `responseFromEventStream(text, body.id)` 按空行分帧提取 `data:` 块并匹配 `message.id === body.id`；否则先 `JSON.parse`，解析失败再回退一次 SSE 解析。
- 收到数组批响应或 `message.id !== body.id` 立即拒收，防止协议帧错配。

---

## 4. 错误归因与恢复边界矩阵

| 异常场景 | 判定条件 | 处理策略 |
|---|---|---|
| `server.json` 缺失 / 损坏 | `readFileSync` 或 `JSON.parse` 失败，或 `port`/`token` 无效 | 立即抛中文提示错误引导启动或重启 OpenIDEA（不泄密） |
| 调用方取消 | `signal?.aborted === true` | 透传取消错误，**不重试** |
| HTTP 401 鉴权失败 | `!response.ok && status === 401` | 提示 IDE 端口/令牌可能已更新（下次调用重读 `server.json` 自愈） |
| 会话过期（HTTP 400/404） | 非 RPC 错误且匹配 `/HTTP (400\|404)/` 与 `/session/i` | 仅当 `retry === true` 时 `reset()` 并重新握手重试 1 次 |
| 项目未在 IDE 打开 | JSON-RPC `message.error` 匹配 `isn't open in OpenIDEA` / `not served` | 附加中文操作指引（在 IDE 打开项目或加入 `backgroundProjectPaths`），标 `error.rpc = true` **不重试** |
| 工具业务失败 | `result.isError === true` | 透传提取的文本内容并标注工具失败，**不重试** |
