import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, after } from 'node:test'

import { apply } from '../src/host/index.js'
import { readServerInfo } from '../src/host/client.js'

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
      if (message.method === 'tools/list') return reply({ result: { tools } })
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

function writeRegistration(port, token) {
  const dir = mkdtempSync(join(tmpdir(), 'openidea-mcp-test-'))
  const file = join(dir, 'server.json')
  writeFileSync(file, JSON.stringify({ address: '127.0.0.1', port, token, pid: process.pid, version: 'test' }))
  return file
}

function mount(serverInfoFile, { workingDirectory = '/workspace/repo' } = {}) {
  const registered = []
  const ctx = {
    tools: { register: (tool) => registered.push(tool) },
    get: (name) => (name === 'workingDirectory' ? { get: () => workingDirectory } : undefined),
  }
  apply(ctx)
  assert.equal(registered.length, 1)
  const tool = registered[0]
  const exec = { agent: { session: { id: 'session-1' } }, signal: undefined }
  return { tool, exec, call: (args) => tool.execute(args, exec) }
}

const originalEnv = process.env.OPENIDEA_MCP_SERVER_JSON
test('registers one compact gateway tool with guidance and no static MODEL-visible catalog', async () => {
  const server = await startServer()
  process.env.OPENIDEA_MCP_SERVER_JSON = writeRegistration(server.port, server.token)
  const { tool } = mount(process.env.OPENIDEA_MCP_SERVER_JSON)
  assert.equal(tool.name, 'openidea')
  assert.deepEqual(Object.keys(tool.parameters.properties), ['tool', 'arguments', 'group'])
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
  // Simulate OpenIDEA restarting with a new port and token.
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
  await call({ tool: 'git_status', arguments: {} }) // warm session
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

after(() => {
  if (originalEnv === undefined) delete process.env.OPENIDEA_MCP_SERVER_JSON
  else process.env.OPENIDEA_MCP_SERVER_JSON = originalEnv
})
