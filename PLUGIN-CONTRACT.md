# Plugin Contract — `@pianner/dsh-openidea-mcp`

本契约定义 `@pianner/dsh-openidea-mcp` 对 DeepSeek Harness（DSH `^0.4.0-rc.1`）的宿主接入边界、数据归属与停用可逆性保证。

## 1. 宿主依赖与数据归属

| 能力 / 数据 | 归属方 | 插件访问方式 |
|---|---|---|
| 工具注册表与 `guidance` | DSH Host（`ctx.tools`） | 硬依赖 `inject = ['tools']`，注册单一工具 `openidea` |
| 会话工作目录 | DSH Host（`ctx.get('workingDirectory')`） | 可选只读查询，仅在实时 schema 接收 `projectPath` 且未显式传参时补全 |
| IDE 服务发现与令牌 | OpenIDEA IDE（`mcp/server.json` / `servers/*.json`） | 按需只读读取，Bearer 令牌仅保留在内存请求头，绝不落盘或外传 |

## 2. 生命周期与停用无残留保证

1. **零副作用装配**：`apply(ctx)` 不读取磁盘配置、不发起网络请求、不启动定时器和子进程。
2. **作用域绑定清理**：通过 `ctx.tools.register()` 注册的工具及 `ctx.effect()` 持有的客户端会话清理函数随插件停用同步释放。
3. **宿主与 IDE 状态不变**：停用或卸载本插件后，DSH 原生工具、工作目录以及 OpenIDEA IDE 自身配置和进程状态保持原样，无残留文件或持久化副本。
