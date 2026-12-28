/**
 * Minimal MCP Streamable-HTTP client for the OpenIDEA IDE's built-in server.
 *
 * Why not the generic MCP client? OpenIDEA publishes a fresh loopback port and
 * bearer token in `mcp/server.json` (and per-window `mcp/servers/<pid>-<port>.json`)
 * whenever the app starts. A dedicated client re-reads that registration on
 * demand, so it survives an IDE restart without spawning `openidea --mcp-stdio`
 * or restarting DSH.
 *
 * @module @pianner/dsh-openidea-mcp/client
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const DEFAULT_TIMEOUT_MS = 120_000
const PROTOCOL_VERSION = '2025-06-18'

/**
 * Resolve OpenIDEA's application data directory across platforms, honoring
 * `OPENIDEA_DATA_DIR` when provided.
 */
export function resolveDataDir(env = process.env, platform = process.platform, home = homedir()) {
  if (typeof env.OPENIDEA_DATA_DIR === 'string' && env.OPENIDEA_DATA_DIR.trim().length > 0) {
    return env.OPENIDEA_DATA_DIR.trim()
  }
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'ai.l0ng.openidea')
  }
  if (platform === 'win32') {
    const appData = typeof env.APPDATA === 'string' && env.APPDATA.trim().length > 0
      ? env.APPDATA.trim()
      : join(home, 'AppData', 'Roaming')
    return join(appData, 'ai.l0ng.openidea')
  }
  const xdgData = typeof env.XDG_DATA_HOME === 'string' && env.XDG_DATA_HOME.trim().length > 0
    ? env.XDG_DATA_HOME.trim()
    : join(home, '.local', 'share')
  return join(xdgData, 'ai.l0ng.openidea')
}

export const DEFAULT_SERVER_JSON = join(resolveDataDir(), 'mcp', 'server.json')

/**
 * Normalize and enforce a loopback-only address. OpenIDEA may advertise `0.0.0.0`
 * or `::` when listening on all local interfaces; map those to loopback and
 * reject non-loopback hosts.
 */
export function normalizeLoopbackAddress(rawAddress) {
  const raw = typeof rawAddress === 'string' ? rawAddress.trim() : ''
  const unbracketed = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw
  let host = unbracketed.length > 0 ? unbracketed : '127.0.0.1'
  if (host === '0.0.0.0') host = '127.0.0.1'
  if (host === '::') host = '::1'

  const lower = host.toLowerCase()
  const isLoopback = lower === 'localhost'
    || lower === '::1'
    || /^127(?:\.\d{1,3}){3}$/.test(lower)
  if (!isLoopback) {
    throw new Error(`OpenIDEA MCP 仅允许连接本机回环地址，拒绝非回环主机：${host}`)
  }
  return host.includes(':') ? `[${host}]` : host
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return true
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error?.code !== 'ESRCH'
  }
}

function parseServerFile(file) {
  const info = JSON.parse(readFileSync(file, 'utf8'))
  const port = Number(info?.port)
  const token = typeof info?.token === 'string' ? info.token : ''
  if (!Number.isInteger(port) || port <= 0 || token.length === 0) {
    throw new Error(`OpenIDEA 的 MCP 登记文件不完整（${file}）：缺少 port 或 token。请重启 OpenIDEA 后重试。`)
  }
  const host = normalizeLoopbackAddress(info?.address)
  return {
    url: `http://${host}:${port}/mcp`,
    token,
    pid: info?.pid,
    version: info?.version,
    file,
  }
}

/**
 * Read OpenIDEA's live MCP registration. Checks `OPENIDEA_MCP_SERVER_JSON` first,
 * then `<dataDir>/mcp/server.json`, falling back to live instances under
 * `<dataDir>/mcp/servers/*.json` if the primary file is missing or stale.
 * Never includes the token in an error.
 * @param env - environment override hook.
 * @returns connection facts for the running IDE.
 */
export function readServerInfo(env = process.env) {
  const explicitFile = typeof env.OPENIDEA_MCP_SERVER_JSON === 'string' && env.OPENIDEA_MCP_SERVER_JSON.length > 0
    ? env.OPENIDEA_MCP_SERVER_JSON
    : undefined
  if (explicitFile !== undefined) {
    try {
      return parseServerFile(explicitFile)
    } catch (error) {
      if (error instanceof Error && /登记文件不完整|仅允许连接本机回环地址/.test(error.message)) throw error
      throw new Error(`无法读取 OpenIDEA 的 MCP 登记文件（${explicitFile}）：${error?.message ?? error}。请确认 OpenIDEA 正在运行。`, { cause: error })
    }
  }

  const mcpDir = join(resolveDataDir(env), 'mcp')
  const primaryFile = join(mcpDir, 'server.json')
  let primaryError
  try {
    const primary = parseServerFile(primaryFile)
    if (isProcessAlive(primary.pid)) return primary
    primaryError = new Error(`OpenIDEA 登记进程（pid=${primary.pid}）已退出`)
  } catch (error) {
    primaryError = error
  }

  const serversDir = join(mcpDir, 'servers')
  try {
    const candidates = readdirSync(serversDir)
      .filter((entry) => entry.endsWith('.json'))
      .map((entry) => {
        const full = join(serversDir, entry)
        return { full, mtimeMs: statSync(full).mtimeMs }
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs)
    for (const candidate of candidates) {
      try {
        const parsed = parseServerFile(candidate.full)
        if (isProcessAlive(parsed.pid)) return parsed
      } catch {
        continue
      }
    }
  } catch {
    // Ignore missing servers/ directory and surface primary error below.
  }

  if (primaryError instanceof Error && /登记文件不完整|仅允许连接本机回环地址/.test(primaryError.message)) {
    throw primaryError
  }
  throw new Error(`无法读取 OpenIDEA 的 MCP 登记文件（${primaryFile}）：${primaryError?.message ?? primaryError}。请确认 OpenIDEA 正在运行。`)
}

/**
 * Parse a text/event-stream body and return the JSON-RPC response matching `id`.
 * @param text - raw SSE body.
 * @param id - expected JSON-RPC id.
 * @returns the matching message, or undefined.
 */
export function responseFromEventStream(text, id) {
  for (const event of String(text).split(/\r?\n\r?\n/)) {
    const data = event.split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n')
    if (data.length === 0) continue
    let message
    try {
      message = JSON.parse(data)
    } catch {
      continue
    }
    if (message?.id === id) return message
  }
  return undefined
}

/** Turn one MCP tool result into text for the model. */
export function toolResultText(result) {
  const blocks = Array.isArray(result?.content) ? result.content : []
  const parts = []
  for (const block of blocks) {
    if (block?.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text)
    } else if (block?.type === 'resource' && typeof block.resource?.text === 'string') {
      parts.push(block.resource.text)
    } else if (block?.type === 'resource_link' && typeof block.uri === 'string') {
      const label = typeof block.name === 'string' && block.name.length > 0 ? `${block.name} (${block.uri})` : block.uri
      parts.push(`[resource_link: ${label}]`)
    } else if (block?.type === 'image') {
      const mime = typeof block.mimeType === 'string' && block.mimeType.length > 0 ? ` (${block.mimeType})` : ''
      parts.push(`[image${mime} content from OpenIDEA omitted]`)
    } else if (block?.type !== undefined) {
      parts.push(`[${block.type} content from OpenIDEA omitted]`)
    }
  }
  if (parts.length === 0 && result?.structuredContent !== undefined) {
    parts.push(JSON.stringify(result.structuredContent))
  }
  return parts.join('\n')
}

/**
 * One lazy connection to the running IDE. Every call re-validates that the
 * registration (port/token) is still the one the session was opened against;
 * a changed or broken registration drops stale state and reconnects once.
 */
export class OpenIdeaClient {
  constructor({ env = process.env, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
    this.env = env
    this.fetchImpl = fetchImpl
    this.timeoutMs = timeoutMs
    this.server = undefined
    this.session = undefined
    this.protocolVersion = PROTOCOL_VERSION
    this.tools = undefined
    this.opened = undefined
  }

  /** Drop every trace of the previous IDE process. */
  reset() {
    this.server = undefined
    this.session = undefined
    this.tools = undefined
    this.opened = undefined
    this.protocolVersion = PROTOCOL_VERSION
  }

  /** Re-read the registration and open a session if needed. */
  async ensureSession(signal) {
    const server = readServerInfo(this.env)
    const changed = this.session !== undefined && (
      this.opened?.url !== server.url || this.opened?.token !== server.token
    )
    if (changed) this.reset()
    if (this.session !== undefined) return
    if (this.sessionPromise === undefined) {
      this.server = server
      this.sessionPromise = this.#open(server, signal).finally(() => { this.sessionPromise = undefined })
    }
    await this.sessionPromise
  }

  async #open(server, signal) {
    const initializeId = randomUUID()
    const response = await this.#post(server, {
      jsonrpc: '2.0', id: initializeId, method: 'initialize',
      params: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: 'dsh-openidea-mcp', version: '2.0.0' },
      },
    }, { signal, session: undefined })
    const message = response.message
    if (message?.error !== undefined) throw new Error(`OpenIDEA initialize 失败：${message.error.message ?? 'unknown error'}`)
    const session = response.headers.get('mcp-session-id')
    if (typeof session !== 'string' || session.length === 0) throw new Error('OpenIDEA MCP 初始化没有返回 mcp-session-id（IDE 版本可能不兼容）')
    this.protocolVersion = typeof message?.result?.protocolVersion === 'string'
      ? message.result.protocolVersion
      : PROTOCOL_VERSION
    this.session = session
    this.opened = { url: server.url, token: server.token }
    this.server = server
    await this.#post(server, { jsonrpc: '2.0', method: 'notifications/initialized' }, { signal, session })
  }

  /** One HTTP POST; returns parsed JSON-RPC message and response headers. */
  async #post(server, body, { signal, session }) {
    const timeout = AbortSignal.timeout(this.timeoutMs)
    const combined = signal === undefined ? timeout : AbortSignal.any([signal, timeout])
    const headers = {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: `Bearer ${server.token}`,
      'mcp-protocol-version': session === undefined ? PROTOCOL_VERSION : this.protocolVersion,
    }
    if (typeof session === 'string' && session.length > 0) headers['mcp-session-id'] = session
    let response
    try {
      response = await this.fetchImpl(server.url, {
        method: 'POST', headers, body: JSON.stringify(body), signal: combined, redirect: 'error',
      })
    } catch (error) {
      if (signal?.aborted) throw error
      throw new Error(`无法连接 OpenIDEA MCP 服务（${server.url}）：${error?.cause?.code ?? error?.cause?.message ?? error?.message ?? error}。请确认 OpenIDEA 正在运行。`, { cause: error })
    }
    const text = await response.text()
    if (!response.ok) {
      const code = response.status === 401 ? '认证失败（IDE 可能已重启，端口/令牌已更新）' : `HTTP ${response.status}`
      throw new Error(`OpenIDEA MCP ${code}：${text.slice(0, 300) || '(empty)'}`)
    }
    if (body.id === undefined) return { message: undefined, headers: response.headers }
    let message
    if ((response.headers.get('content-type') ?? '').includes('text/event-stream')) {
      message = responseFromEventStream(text, body.id)
    } else {
      try {
        message = JSON.parse(text)
      } catch {
        // Some servers wrap a single JSON message in an event stream even with a
        // plain content type; try one SSE pass before giving up.
        message = responseFromEventStream(text, body.id)
      }
    }
    if (message === undefined) throw new Error(`OpenIDEA MCP 返回了无法识别的响应：${text.slice(0, 200)}`)
    if (Array.isArray(message) || message.id !== body.id) {
      throw new Error('OpenIDEA MCP 返回了不匹配的响应 id')
    }
    return { message, headers: response.headers }
  }

  async #sessionRequest(method, params, signal, { retry = true } = {}) {
    const server = readServerInfo(this.env)
    if (this.opened !== undefined && (this.opened.url !== server.url || this.opened.token !== server.token)) {
      this.reset()
    }
    try {
      await this.ensureSession(signal)
    } catch (error) {
      if (!retry || signal?.aborted) throw error
      this.reset()
      await this.ensureSession(signal)
    }
    const id = randomUUID()
    try {
      const { message } = await this.#post(this.server, { jsonrpc: '2.0', id, method, params }, { signal, session: this.session })
      if (message?.error !== undefined) {
        const detail = String(message.error.message ?? 'unknown error')
        const hint = /isn't open in OpenIDEA|isn't served|not served|not open in OpenIDEA/i.test(detail)
          ? ' 请先在 OpenIDEA 中打开该项目（或把它加入 backgroundProjectPaths），然后重试；也可以显式传入另一个已受信任的 projectPath。'
          : ''
        const error = new Error(`OpenIDEA 错误${message.error.code === undefined ? '' : ` ${message.error.code}`}：${detail}${hint}`)
        error.rpc = true
        throw error
      }
      return message?.result
    } catch (error) {
      const stale = error?.rpc !== true && retry && /HTTP (400|404)/.test(String(error?.message)) && /session/i.test(String(error?.message))
      if (!stale) throw error
      this.reset()
      await this.ensureSession(signal)
      return this.#sessionRequest(method, params, signal, { retry: false })
    }
  }

  /**
   * List every tool the running IDE advertises. Cached for this session; the
   * cache clears whenever the IDE registration changes, the session resets, or
   * `refresh: true` is passed.
   */
  async listTools(signal, { refresh = false } = {}) {
    if (refresh) this.tools = undefined
    if (this.tools !== undefined) return this.tools
    const result = await this.#sessionRequest('tools/list', {}, signal)
    const tools = Array.isArray(result?.tools) ? result.tools : []
    this.tools = tools
    return tools
  }

  /**
   * Call one IDE tool and return its model-facing text.
   * @param name - raw MCP tool name.
   * @param args - argument object.
   */
  async callTool(name, args, signal) {
    const result = await this.#sessionRequest('tools/call', { name, arguments: args ?? {} }, signal)
    const text = toolResultText(result)
    if (result?.isError === true) throw new Error(text.length > 0 ? `OpenIDEA 工具 ${name} 失败：${text}` : `OpenIDEA 工具 ${name} 失败`)
    return text.length > 0 ? text : '(OpenIDEA returned no text)'
  }
}
