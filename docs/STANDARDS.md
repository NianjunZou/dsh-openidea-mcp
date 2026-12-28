---
id: dsh-openidea-mcp-standards
title: '研发合规基线与迭代升级规范'
status: active
version: 2.0.0
target_host: 'DeepSeek Harness ^0.4.0-rc.1'
updated: 2026-12-29
---

# 研发合规基线与迭代升级规范

> 返回 [文档总目录](README.md) ｜ 主设计文档：[DESIGN.md](DESIGN.md) ｜ 外部契约：[CONTRACTS.md](CONTRACTS.md)

---

## 1. DSH 插件合规基线

1. **声明面最小化**：Host 根 `inject` 仅声明 `['tools']`；`workingDirectory` 作为可选服务经 `ctx.get?.('workingDirectory')` 延迟读取。
2. **零额外运行时依赖**：完全基于 Node.js `>=22.19` 内置 `fetch` / `fs` / `crypto` 实现，不引入重型 MCP SDK 或 HTTP 客户端。
3. **无残留停用**：无定时轮询、无持久文件写入、无子进程派生；卸载即完全撤回 `openidea` 工具。
4. **插件详情页**：`locale/{en,zh}.json` 分别指向 [DETAIL.md](DETAIL.md) 与 [DETAIL.zh.md](DETAIL.zh.md)。

---

## 2. 变更门禁（DoR / DoD）

### 开发前（DoR）
- 凡调整 `package.json` 的 `engines.dsh`、`inject` 或 `openidea` 工具入参结构，需先确认下游兼容性。
- 任何新增网络逻辑必须维持回环约束与 `redirect: 'error'`。

### 交付前（DoD）
- 执行 `npm run check`（运行 [scripts/check.mjs](../scripts/check.mjs) + 全量 `node --test`）零报错。
- `git diff --check` 零空白/格式问题，仓库内无本机绝对路径或内部专有词。
- 公共行为或契约变化同步更新 [DESIGN.md](DESIGN.md)、[CONTRACTS.md](CONTRACTS.md)、[DETAIL.md](DETAIL.md)、[DETAIL.zh.md](DETAIL.zh.md) 与 [CHANGELOG.md](../CHANGELOG.md)。

---

## 3. DSH 升级 SOP

1. 检查运行版 DSH `Runtime.getVersion` 与 `tools` / `workingDirectory` 服务签名是否变化。
2. 同 minor 线（`0.4.x`）只需重新执行 `npm run check` 与实机冒烟；跨 minor 线（如 `0.5.0`）须先更新 [CONTRACTS.md](CONTRACTS.md) 与 `engines.dsh`，再发新版本。
