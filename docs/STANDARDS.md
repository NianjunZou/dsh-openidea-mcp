---
id: dsh-openidea-mcp-standards
title: '研发合规基线、文档规范与迭代升级 SOP'
status: active
version: 2.0.0
target_host: 'DeepSeek Harness ^0.4.0-rc.1'
updated: 2026-12-29
---

# 研发合规基线、文档规范与迭代升级 SOP

> 返回 [文档总目录](README.md) ｜ 主设计文档：[DESIGN.md](DESIGN.md) ｜ 外部契约：[CONTRACTS.md](CONTRACTS.md)

本文档定义 `@pianner/dsh-openidea-mcp` 的 **DSH 插件合规基线、文档编写规范（Agent / Google / Hadoop 对齐）与变更升级门禁（DoR / DoD）**。

---

## 1. DSH 插件合规基线

1. **声明面最小化**：Host 根 `inject` 仅声明 `['tools']`；`workingDirectory` 作为可选服务经 `ctx.get?.('workingDirectory')` 延迟读取。
2. **零额外运行时依赖**：完全基于 Node.js `>=22.19` 内置 `fetch` / `fs` / `crypto` 实现，不引入重型 MCP SDK 或 HTTP 客户端。
3. **无残留停用**：无定时轮询、无持久文件写入、无子进程派生；卸载即完全撤回 `openidea` 工具。
4. **插件详情页**：`locale/{en,zh}.json` 分别指向 [DETAIL.md](DETAIL.md) 与 [DETAIL.zh.md](DETAIL.zh.md)。

---

## 2. 文档分层与质量规范

1. **单一归属原则（One Home Per Fact）**：全局架构与 ADR 归 [DESIGN.md](DESIGN.md)，子系统状态机与边界矩阵归 `docs/design/*.md`，宿主/协议签名归 [CONTRACTS.md](CONTRACTS.md)，代理操作边界归 [AGENTS.md](../AGENTS.md)；各处通过相对链接互指，不重复抄写同一规范。
2. **Slop 防护清单**：文档描述现行行为（使用现在时态，不保留“已实现/待定”类过程状态标签、调试流水账或冗余铺垫）；变更历史统一记入 [CHANGELOG.md](../CHANGELOG.md)。
3. **链接与脱敏**：全部跨文档引用使用相对路径并由 [scripts/check.mjs](../scripts/check.mjs) 校验存在性；禁止出现本机绝对家目录路径、私网 IP 或凭据令牌。

---

## 3. 变更门禁（DoR / DoD）

### 开发前（DoR）
- 凡调整 `package.json` 的 `engines.dsh`、`inject` 或 `openidea` 工具入参结构，需先确认下游兼容性。
- 任何新增网络逻辑必须维持回环约束、`redirect: 'error'` 与有限超时。

### 交付前（DoD）
- **原子提交**：按功能/契约/文档拆分 commit，遵循 Conventional Commits。
- **全量校验**：执行 `npm run check`（运行 [scripts/check.mjs](../scripts/check.mjs) + 全部 `node --test`）与 `git diff --check` 零报错。
- **文档同步**：公共行为或契约变化同步更新 [DESIGN.md](DESIGN.md)、对应 `docs/design/*.md`、[CONTRACTS.md](CONTRACTS.md)、[DETAIL.md](DETAIL.md)、[DETAIL.zh.md](DETAIL.zh.md) 与 [CHANGELOG.md](../CHANGELOG.md)。

---

## 4. DSH 升级 SOP

1. 检查运行版 DSH `Runtime.getVersion` 与 `tools` / `workingDirectory` 服务签名是否变化。
2. 同 minor 线（`0.4.x`）只需重新执行 `npm run check` 与实机冒烟；跨 minor 线（如 `0.5.0`）须先更新 [CONTRACTS.md](CONTRACTS.md) 与 `engines.dsh`，再发布新版本。
