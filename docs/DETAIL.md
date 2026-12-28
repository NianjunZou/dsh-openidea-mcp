# OpenIDEA IDE tool gateway

Connects DeepSeek Harness directly to the **running OpenIDEA IDE**'s built-in MCP server through one always-present `openidea` gateway tool.

## Key capabilities

- **On-demand catalog & schema discovery**: Call `openidea {}` to list tools grouped by domain (`workspace`, `search`, `edit`, `git`, `http`, `run`, `debug`, `database`, `devcontainer`, `automation`, `other`), or `openidea { tool: "<name>" }` without `arguments` to inspect the live description and `inputSchema` without executing.
- **Zero extra processes & zero prompt bloat**: Replaces stdio `openidea --mcp-stdio` child processes and 60+ line static prompt catalogs with direct loopback Streamable HTTP (`POST http://127.0.0.1:<port>/mcp`).
- **Automatic IDE restart recovery**: Re-reads OpenIDEA's `mcp/server.json` on each call; port or bearer token changes reset the session and reconnect transparently, and stale `404` sessions retry once.
- **Automatic `projectPath` completion**: When a target tool's live `inputSchema` accepts `projectPath` and the caller omits it, the plugin fills it from the active DSH session's working directory.
- **Lazy offline loading**: Plugin startup makes no network or filesystem registration calls, so DSH starts cleanly even when OpenIDEA is not running.

## Limitations

- Requires DeepSeek Harness `^0.4.0-rc.1`, Node.js `>=22.19`, and a running local OpenIDEA IDE (`ai.l0ng.openidea`) exposing `mcp/server.json` (or `OPENIDEA_MCP_SERVER_JSON`).
- The plugin never launches or restarts OpenIDEA, and never modifies IDE settings or `backgroundProjectPaths`.
