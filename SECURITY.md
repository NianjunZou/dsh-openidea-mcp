# Security Policy

## Security Boundaries

`@pianner/dsh-openidea-mcp` is a **pure local MCP gateway** between DeepSeek Harness and the running OpenIDEA IDE:

- **Loopback-only IDE transport**: Reads OpenIDEA's own `mcp/server.json` on demand and sends Streamable HTTP requests only to the local loopback address advertised by the IDE (default `127.0.0.1`), with `redirect: 'error'` to prevent off-host redirects.
- **No token leakage or persistence**: The bearer token read from `server.json` is held strictly in memory for the `Authorization` header and is never logged, written to disk, or included in thrown error messages.
- **No IDE process spawning or settings mutation**: The plugin never starts OpenIDEA, never spawns `openidea --mcp-stdio`, and never alters IDE settings or `backgroundProjectPaths`.

## Supported Versions

| Version | Supported |
| --- | --- |
| `2.0.x` | Yes |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.
Use GitHub's **Private Vulnerability Reporting** (Security Advisories) on this repository to report issues confidentially.
