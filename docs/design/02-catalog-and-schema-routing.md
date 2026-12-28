---
id: openidea-mcp-design-02-catalog
title: '专题二：工具分组目录、拼写建议与 projectPath Schema 路由'
status: active
version: 2.0.0
updated: 2026-12-29
---

# 专题二：工具分组目录、拼写建议与 `projectPath` Schema 路由

> 上一篇：[专题一：传输与会话生命周期](01-transport-and-session-lifecycle.md) ｜ 返回 [主设计文档](../DESIGN.md) ｜ [文档总目录](../README.md)

**涉及源码**：[src/host/index.js](../../src/host/index.js)、[src/host/catalog.js](../../src/host/catalog.js)

---

## 1. 设计目标与问题域

OpenIDEA IDE 内置约 60+ 工具，若全部写入模型工具定义或系统提示词会持续吞噬宝贵上下文预算；但若只暴露一个泛化工具而没有任何结构化提示，模型又难以准确知道工具名、分组与参数 schema。本专题通过“单工具三态分流 + 动态目录分组 + Schema 驱动默认参数”解决该矛盾。

---

## 2. `openidea` 单工具三态分流规范

| 调用形态 | 判定条件 | 行为与返回 | 是否触发 IDE 执行 |
|---|---|---|---|
| **浏览分组目录** | `tool` 省略或为空串（可带 `group` / `refresh`） | 拉取并缓存 `tools/list`（`refresh: true` 时强制清空缓存），按 10 个功能域或指定 `group` 渲染紧凑列表、只读/破坏性注解与首行摘要 | 否 |
| **查看实时 Schema** | `tool` 非空，且 `arguments === undefined` | 精确（或唯一大小写不敏感）匹配工具，返回工具注解、完整 `description` 与实时 `inputSchema` JSON | 否 |
| **执行目标工具** | `tool` 非空，且 `arguments` 为普通对象 | 校验工具存在（未知则给纠错建议），按需补全 `projectPath`，转发 `tools/call` 并渲染文本结果 | 是 |

- 若 `args` 非对象或 `arguments` 非普通对象（如数组/`null`），立即拒绝并给出中文用法提示。

---

## 3. 分组目录、查找与纠错策略

### 3.1 10 域分类表（`GROUPS`）
- `workspace`（工作区与文件）、`search`（检索/符号/诊断）、`edit`（编辑与重构）、`git`、`http`（`http_*` 前缀）、`run`（运行配置与终端）、`debug`（`xdebug_*` 前缀）、`database`、`devcontainer`（`devcontainer_*` 前缀）、`automation`（自动化与插件视图）。
- **未知扩展保底**：IDE 未来新增的任何未收录工具名自动归入 `other` 分组，无需改插件代码即可被 `openidea {}` 与 `openidea { group: "other" }` 发现。
- **摘要裁剪**：`summaryOf(tool, 110)` 仅取描述首行并折叠空白至 110 字符，控制目录总 token 占用。

### 3.2 容错查找与拼写建议
- `findTool(tools, name)` 优先精确匹配，未命中时尝试唯一大小写不敏感匹配。
- 工具不存在时，`suggestTools(tools, name, 5)` 结合全串包含加权（+2）与下划线分词词元交集数排序，返回至多 5 个相近工具名（例如 `search_symbal` 提示 `search_symbol`）。

---

## 4. Schema 驱动的 `projectPath` 自动补全

- 执行前读取目标工具 `definition.inputSchema?.properties?.projectPath`：
  - **仅当该属性在实时 schema 中存在**，且调用方传入的 `params.projectPath` 为 `undefined` 或 `""` 时，调用 `ctx.get?.('workingDirectory')?.get?.(exec?.agent?.session)` 填充当前会话工作目录；
  - 调用方显式传入非空 `projectPath` 时，**调用方显式值永远优先**；
  - 不接受 `projectPath` 的工具绝不额外注入未知字段，避免服务端 strict schema 校验报错。
