import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, after } from 'node:test'

import { apply } from '../src/host/index.js'
import { normalizeLoopbackAddress, readServerInfo, resolveDataDir, toolResultText } from '../src/host/client.js'

const TOOLS = [
  {
    name: 'get_workspace_roots', description: 'Returns the root directories of the IDE workspace.',
    inputSchema: { type: 'object', properties: { projectPath: { type: 'string' } }, required: ['projectPath'] },
  },
  {
    name: 'search_symbol', description: 'Searches for symbols (classes, methods, fields).\nUse for semantic lookup.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, projectPath: { type: 'string' } }, required: ['query'] },
  },
  {
    name: 'git_status', description: 'Retrieves Git status for one or more repositories.',
    inputSchema: { type: 'object', properties: { projectPath: { type: 'string' } } },
  },
  { name: 'xdebug_get_stack', description: 'Returns the call stack.', inputSchema: { type: 'object', properties: { projectPath: { type: 'string' } } } },
]

function startServer({ token = 'test-token', tools = TOOLS, delay = 0 } = {}) {
  const seen = []
  const server = createServer((request, response) => {
    if (request.url !== '/mcp') return response.writeHead(404).end('not found')
    if (request.headers.authorization !== `Bearer ${token}`) {
      return response.writeHead(401).end('missing or wrong bearer token')
    }
    let body = ''
    request.on('data', (chunk) => { body += chunk })
    request.on('end', () => {
      const message = JSON.parse(body)
      seen.push({ method: message.method, params: message.params, session: request.headers['mcp-session-id'] })
      if (message.id === undefined) return response.writeHead(202).end()
      const reply = (payload) => {
        const timer = delay > 0 ? setTimeout : (fn) => fn()
        timer(() => {
          response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: message.id, ...payload }))
        }, delay)
      }
      if (message.method === 'initialize') {
        response.setHeader('mcp-session-id', 'session-1')
        return reply({ result: { protocolVersion: '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'OpenIDEA', version: 'test' } } })
      }
      if (message.method === 'tools/list') return reply({ result: { tools: typeof tools === 'function' ? tools() : tools } })
      if (message.method === 'tools/call') {
        const name = message.params?.name
        if (name === 'get_workspace_roots') {
          return reply({ result: { content: [{ type: 'text', text: JSON.stringify({ projectRoot: message.params.arguments.projectPath }) }], isError: false } })
        }
        if (name === 'not_served') return reply({ error: { code: -32001, message: "this folder isn't open in OpenIDEA and isn't served" } })
        if (name === 'boom') return reply({ result: { content: [{ type: 'text', text: 'tool failed' }], isError: true } })
        return reply({ result: { content: [{ type: 'text', text: JSON.stringify({ tool: name, args: message.params.arguments }) }] } })
      }
      return reply({ error: { code: -32601, message: 'method not found' } })
    })
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port
      resolve({
        server, port, token, seen,
        async close() { server.closeAllConnections(); await new Promise((done) => server.close(done)) },
      })
    })
  })
}

function writeRegistration(port, token, extra = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'openidea-mcp-test-'))
  const file = join(dir, 'server.json')
  writeFileSync(file, JSON.stringify({ address: '127.0.0.1', port, token, pid: process.pid, version: 'test', ...extra }))
  return file
}

function mount(serverInfoFile, { workingDirectory = '/workspace/repo' } = {}) {
  const registered = []
  const effects = []
  const workingDirectoryService = { get: () => workingDirectory }
  const ctx = {
    tools: {
      register: (tool) => {
        registered.push(tool)
        return () => {
          const index = registered.indexOf(tool)
          if (index >= 0) registered.splice(index, 1)
        }
      },
    },
    effect: (factory) => {
      const dispose = factory()
      if (typeof dispose === 'function') effects.push(dispose)
    },
    get: (name) => (name === 'workingDirectory' ? workingDirectoryService : undefined),
  }
  const dispose = apply(ctx)
  assert.equal(registered.length, 1)
  const tool = registered[0]
  const exec = { agent: { session: { id: 'session-1' } }, signal: undefined }
  return {
    tool,
    exec,
    registered,
    effects,
    dispose,
    workingDirectoryService,
    call: (args) => tool.execute(args, exec),
  }
}

const originalEnv = process.env.OPENIDEA_MCP_SERVER_JSON
const originalDataDir = process.env.OPENIDEA_DATA_DIR

test('registers one compact gateway tool with guidance and no static MODEL-visible catalog', async () => {
  const server = await startServer()
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(server.port, server.token)
  const { tool } = mount(process.env.OPENIDEA_MCP_SERVER_JSON)
  assert.equal(tool.name, 'openidea')
  assert.deepEqual(Object.keys(tool.parameters.properties), ['tool', 'arguments', 'group', 'refresh'])
  assert.equal(tool.parameters.properties.arguments.additionalProperties, true)
  assert.equal(tool.guidance.section, 'mcp:openidea:usage')
  assert.equal(tool.guidance.order, 'MCP_SERVERS')
  assert.match(tool.guidance.text, /openidea \{\}/)
  assert.match(tool.description, /search_symbol|symbol/i)
  // Constructing the plugin must not contact the IDE or spawn anything.
  assert.equal(server.seen.length, 0)
  await server.close()
})

test('catalog is grouped and filterable; no arguments lists all tool names', async () => {
  const server = await startServer()
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(server.port, server.token)
  const { call } = mount(process.env.OPENIDEA_MCP_SERVER_JSON)
  const text = await call({})
  assert.match(text, /^OpenIDEA IDE tools \(4 total\)/)
  assert.match(text, /\[workspace\] workspace & files/)
  assert.match(text, /get_workspace_roots/)
  assert.match(text, /\[search\] search, symbols & diagnostics/)
  assert.match(text, /search_symbol/)
  assert.match(text, /\[debug\] debugger \(xdebug\)/)
  const debug = await call({ group: 'debug' })
  assert.match(debug, /xdebug_get_stack/)
  assert.doesNotMatch(debug, /search_symbol/)
  assert.match(debug, /4 total/)
  await server.close()
})

test('tool given without arguments describes the live schema and does not execute', async () => {
  const server = await startServer()
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(server.port, server.token)
  const { call } = mount(process.env.OPENIDEA_MCP_SERVER_JSON)
  const text = await call({ tool: 'search_symbol' })
  assert.match(text, /^search_symbol\n/)
  assert.match(text, /"query":\{"type":"string"\}/)
  assert.equal(server.seen.filter((entry) => entry.method === 'tools/call').length, 0)
  await server.close()
})

test('a call fills projectPath from the session working directory only when the live schema accepts it', async () => {
  const server = await startServer()
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(server.port, server.token)
  const { call } = mount(process.env.OPENIDEA_MCP_SERVER_JSON, { workingDirectory: '/repo/feature' })
  const out = await call({ tool: 'search_symbol', arguments: { query: 'ClusterService' } })
  const payload = JSON.parse(out)
  assert.deepEqual(payload.args, { query: 'ClusterService', projectPath: '/repo/feature' })
  const explicit = await call({ tool: 'search_symbol', arguments: { query: 'X', projectPath: '/other' } })
  assert.equal(JSON.parse(explicit).args.projectPath, '/other')
  const noSchema = await call({ tool: 'unknown_without_schema', arguments: {} }).catch((error) => error.message)
  assert.match(noSchema, /没有工具/)
  assert.ok(!JSON.stringify(server.seen.filter((entry) => entry.method === 'tools/call'))
    .includes('unknown_without_schema'))
  assert.ok(server.seen.some((entry) => entry.method === 'notifications/initialized'))
  await server.close()
})

test('tool errors, MCP errors and unknown names are reported clearly and suggestions are offered', async () => {
  const tools = [...TOOLS, {
    name: 'not_served', description: 'Error case.', inputSchema: { type: 'object', properties: { projectPath: { type: 'string' } } },
  }, { name: 'boom', description: 'Error case.', inputSchema: { type: 'object', properties: {} } }]
  const server = await startServer({ tools })
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(server.port, server.token)
  const { call } = mount(process.env.OPENIDEA_MCP_SERVER_JSON)
  await assert.rejects(() => call({ tool: 'not_served', arguments: {} }), /isn't served/)
  await assert.rejects(() => call({ tool: 'boom', arguments: {} }), /boom 失败：tool failed/)
  await assert.rejects(() => call({ tool: 'search_symbal', arguments: {} }), /相近的有.*search_symbol/)
  await server.close()
})

test('a restarted IDE (new port/token in server.json) is picked up without reloading the plugin', async () => {
  const first = await startServer({ token: 'one' })
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(first.port, first.token)
  const { call } = mount(process.env.OPENIDEA_MCP_SERVER_JSON)
  await call({ tool: 'git_status', arguments: {} })
  assert.equal(first.seen.filter((entry) => entry.method === 'tools/call').length, 1)
  await first.close()
  const second = await startServer({ token: 'two' })
  writeFileSync(process.env.OPENIDEA_MCP_SERVER_JSON, JSON.stringify({ address: '127.0.0.1', port: second.port, token: second.token, pid: process.pid }))
  const out = await call({ tool: 'git_status', arguments: {} })
  assert.match(out, /git_status/)
  assert.equal(second.seen.filter((entry) => entry.method === 'tools/call').length, 1)
  assert.ok(second.seen.every((entry) => entry.method === 'initialize' || entry.method === 'notifications/initialized' || entry.method === 'tools/list' || entry.method === 'tools/call'))
  await second.close()
})

test('readServerInfo never leaks the token in an error and reports a missing registration', () => {
  const dir = mkdtempSync(join(tmpdir(), 'openidea-mcp-missing-'))
  assert.throws(() => readServerInfo({ OPENIDEA_MCP_SERVER_JSON: join(dir, 'nope.json') }), /无法读取 OpenIDEA 的 MCP 登记文件/)
  const file = writeRegistration(0, '')
  assert.throws(() => readServerInfo({ OPENIDEA_MCP_SERVER_JSON: file }), /缺少 port 或 token/)
  const okay = writeRegistration(26371, 'secret-token-value')
  const info = readServerInfo({ OPENIDEA_MCP_SERVER_JSON: okay })
  assert.equal(info.url, 'http://127.0.0.1:26371/mcp')
  assert.ok(!JSON.stringify({ ...info, token: undefined }).includes('secret-token-value'))
})

test('a 404 session rejection re-initializes once and retries the call', async () => {
  const server = await startServer()
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(server.port, server.token)
  const { call } = mount(process.env.OPENIDEA_MCP_SERVER_JSON)
  await call({ tool: 'git_status', arguments: {} })
  const original = server.server.listeners('request')[0]
  let rejectedOnce = false
  server.server.removeAllListeners('request')
  server.server.on('request', (request, response) => {
    if (!rejectedOnce && request.method === 'POST') {
      let body = ''
      request.on('data', (chunk) => { body += chunk })
      request.on('end', () => {
        const message = JSON.parse(body)
        if (message.method === 'tools/call') {
          rejectedOnce = true
          response.writeHead(404).end('session not found')
          return
        }
        original.call(server.server, request, response)
      })
      return
    }
    original.call(server.server, request, response)
  })
  const out = await call({ tool: 'git_status', arguments: {} })
  assert.match(out, /git_status/)
  assert.equal(rejectedOnce, true)
  await server.close()
})

test('OPENIDEA_DATA_DIR resolves cross-platform paths, falls back to live servers/*.json, and enforces loopback hosts', () => {
  assert.equal(resolveDataDir({ OPENIDEA_DATA_DIR: '/custom/openidea' }, 'linux', '/home/u'), '/custom/openidea')
  assert.equal(resolveDataDir({ XDG_DATA_HOME: '/xdg' }, 'linux', '/home/u'), '/xdg/ai.l0ng.openidea')
  assert.equal(resolveDataDir({ APPDATA: 'C:\\AppData' }, 'win32', 'C:\\Home\\u'), join('C:\\AppData', 'ai.l0ng.openidea'))

  assert.equal(normalizeLoopbackAddress('0.0.0.0'), '127.0.0.1')
  assert.equal(normalizeLoopbackAddress('::'), '[::1]')
  assert.throws(() => normalizeLoopbackAddress('192.0.2.10'), /仅允许连接本机回环地址/)

  const dataDir = mkdtempSync(join(tmpdir(), 'openidea-data-dir-'))
  const mcpDir = join(dataDir, 'mcp')
  const serversDir = join(mcpDir, 'servers')
  mkdirSync(serversDir, { recursive: true })
  // Stale primary file with non-existent PID; live fallback inside servers/.
  writeFileSync(join(mcpDir, 'server.json'), JSON.stringify({ address: '0.0.0.0', port: 19999, token: 'dead-token', pid: 999999 }))
  writeFileSync(join(serversDir, `${process.pid}-26372.json`), JSON.stringify({ address: '0.0.0.0', port: 26372, token: 'live-token', pid: process.pid }))

  const info = readServerInfo({ OPENIDEA_DATA_DIR: dataDir })
  assert.equal(info.url, 'http://127.0.0.1:26372/mcp')
  assert.equal(info.token, 'live-token')
})

test('annotations, resource_link/image results, and refresh:true catalog reload are surfaced accurately', async () => {
  let listCalls = 0
  const dynamicTools = () => {
    listCalls += 1
    const base = [{
      name: 'read_file',
      description: 'Reads a file.',
      annotations: { readOnlyHint: true },
      inputSchema: { type: 'object', properties: { projectPath: { type: 'string' } } },
    }]
    if (listCalls > 1) {
      base.push({
        name: 'apply_patch',
        description: 'Applies a patch.',
        annotations: { destructiveHint: true },
        inputSchema: { type: 'object', properties: { projectPath: { type: 'string' } } },
      })
    }
    return base
  }
  const server = await startServer({ tools: dynamicTools })
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(server.port, server.token)
  const { call } = mount(process.env.OPENIDEA_MCP_SERVER_JSON)

  const initial = await call({})
  assert.match(initial, /read_file \[read-only\]/)
  assert.doesNotMatch(initial, /apply_patch/)

  const refreshed = await call({ refresh: true })
  assert.match(refreshed, /apply_patch \[destructive\]/)
  assert.match(await call({ tool: 'apply_patch' }), /^apply_patch \[destructive\]/)

  assert.equal(
    toolResultText({
      content: [
        { type: 'resource_link', name: 'main.rs', uri: 'file:///repo/main.rs' },
        { type: 'image', mimeType: 'image/png' },
      ],
    }),
    '[resource_link: main.rs (file:///repo/main.rs)]\n[image (image/png) content from OpenIDEA omitted]',
  )
  await server.close()
})

test('plugin lifecycle dispose reverses registration cleanly without mutating host state', async () => {
  const server = await startServer()
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(server.port, server.token)
  const baseline = '/workspace/unchanged'
  const { registered, effects, dispose, workingDirectoryService, call } = mount(
    process.env.OPENIDEA_MCP_SERVER_JSON,
    { workingDirectory: baseline },
  )
  assert.equal(registered.length, 1)
  assert.equal(effects.length, 1)
  await call({})
  dispose()
  for (const fn of effects) fn()
  assert.equal(registered.length, 0)
  assert.equal(workingDirectoryService.get(), baseline)
  await server.close()
})

after(() => {
  if (originalEnv === undefined) delete process.env.OPENIDEA_MCP_SERVER_JSON
  else process.env.OPENIDEA_MCP_SERVER_JSON = originalEnv
  if (originalDataDir === undefined) delete process.env.OPENIDEA_DATA_DIR
  else process.env.OPENIDEA_DATA_DIR = originalDataDir
})
