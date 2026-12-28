/**
 * @pianner/dsh-openidea-mcp — a compact gateway to the running OpenIDEA IDE's MCP server.
 *
 * Why this shape:
 * - Direct HTTP to the IDE's own loopback MCP endpoint (`server.json` / `servers/*.json`)
 *   instead of spawning `openidea --mcp-stdio`: no extra process, no startup wait,
 *   and a new connection is opened automatically when the IDE restarts with a new
 *   port or token.
 * - One always-present `openidea` tool instead of an on-demand catalog in the
 *   system prompt. Discovery (`openidea {}`), schema help (omit `arguments`) and
 *   invocation (`tool` + `arguments`) all live behind that single schema.
 * - The workspace still owns all source/search/edit/run operations; this plugin
 *   only translates tool calls and injects concise usage guidance.
 *
 * @module @pianner/dsh-openidea-mcp
 */
import { OpenIdeaClient } from './client.js'
import { catalogText, describeTool } from './catalog.js'

export const name = 'openidea-mcp'

/** Only the tool registry is a hard dependency; the IDE is contacted lazily. */
export const inject = ['tools']

const USAGE = `## OpenIDEA IDE tools — \`openidea\`
The user's OpenIDEA IDE indexes the projects it has open or serves in the background. For code work in those projects, use \`openidea\` before falling back to shell \`grep\`/\`find\`/\`read\`: it searches symbols, references, call hierarchies, files and text through the IDE's live index and language servers, and can also inspect problems, git diffs, run/debug sessions, databases and dev containers.

- \`openidea {}\` → grouped catalog of all tools (add \`group\`, e.g. "search", "git", "debug", "database"; pass \`refresh: true\` if IDE plugins changed).
- \`openidea {tool:"search_symbol"}\` → that tool's description and exact argument schema (omitting \`arguments\` never executes).
- \`openidea {tool:"search_symbol", arguments:{query:"ClusterService", projectPath:"/abs/repo"}}\` → run it.
- Always pass \`projectPath\` (repo/worktree root or subdirectory). If omitted, the current session working directory is used when the tool accepts \`projectPath\`.
- A useful default sequence: \`search_symbol\`/\`get_symbol_info\`/\`find_references\`/\`get_call_hierarchy\` or \`search_text\`/\`search_regex\` → \`read_file\` → after edits \`check_files\`/\`get_project_problems\` and \`git_diff\`.
- If the result says the folder is not served or the IDE is not running, do not retry with guesses: ask the user to open that project in OpenIDEA (or fall back to ordinary file/shell tools). Never spawn or restart OpenIDEA yourself.`

function currentWorkingDirectory(ctx, exec) {
  try {
    const directory = ctx.get?.('workingDirectory')?.get?.(exec?.agent?.session)
    return typeof directory === 'string' && directory.length > 0 ? directory : undefined
  } catch {
    return undefined
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/**
 * Register the gateway tool and bind client cleanup to the plugin lifecycle.
 * @param ctx - Cordis plugin context (needs `tools`).
 */
export function apply(ctx) {
  const client = new OpenIdeaClient()

  const tool = {
    name: 'openidea',
    description: 'Use the user\'s OpenIDEA IDE for code in projects it serves: search symbols/references/call hierarchy, search and read files, git status/diff, diagnostics, plus run/debug/database/devcontainer/automation actions. Call with no arguments to list the grouped tool catalog; pass tool (and arguments) to run one. Prefer this over shell grep/find/read for code work in the IDE\'s projects.',
    parameters: {
      type: 'object',
      properties: {
        tool: {
          type: 'string',
          description: 'OpenIDEA tool name, e.g. search_symbol. Omit to list the grouped catalog. When given without arguments, returns that tool\'s description and input schema instead of executing.',
        },
        arguments: {
          type: 'object',
          additionalProperties: true,
          description: 'Arguments object passed to the OpenIDEA tool. Pass it (even {}) to execute; omit it to inspect the tool schema first.',
        },
        group: {
          type: 'string',
          description: 'Catalog filter: workspace, search, git, edit, run, debug, database, devcontainer, automation, http, other. Only used when tool is omitted.',
        },
        refresh: {
          type: 'boolean',
          description: 'Force-refresh the cached OpenIDEA tool catalog before listing or inspecting schemas.',
        },
      },
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render: (_args, result) => [{ type: 'text', text: String(result) }],
    },
    guidance: {
      section: 'mcp:openidea:usage',
      order: 'MCP_SERVERS',
      text: USAGE,
    },
    async execute(args, exec) {
      if (!isPlainObject(args)) throw new Error('openidea 的参数必须是一个对象。')
      const toolName = typeof args.tool === 'string' ? args.tool.trim() : ''
      const group = typeof args.group === 'string' && args.group.trim().length > 0 ? args.group.trim() : undefined
      const refresh = args.refresh === true
      const signal = exec?.signal

      const tools = await client.listTools(signal, { refresh })
      if (toolName === '') {
        return catalogText(tools, { group })
      }

      if (args.arguments === undefined) return describeTool(tools, toolName)
      if (!isPlainObject(args.arguments)) throw new Error('`arguments` 必须是对象；查看参数结构请省略 arguments 再调用一次。')

      // Everything about the tool (including whether it has projectPath) comes from
      // the IDE's own live schema, never from a hard-coded list here.
      const definition = tools.find((candidate) => candidate.name === toolName)
      if (definition === undefined) return describeTool(tools, toolName)
      const params = { ...args.arguments }
      const acceptsProjectPath = definition.inputSchema?.properties?.projectPath !== undefined
      if (acceptsProjectPath && (params.projectPath === undefined || params.projectPath === '')) {
        const directory = currentWorkingDirectory(ctx, exec)
        if (directory !== undefined) params.projectPath = directory
      }
      return client.callTool(toolName, params, signal)
    },
  }

  const unregister = ctx.tools.register(tool)
  const cleanup = () => {
    if (typeof unregister === 'function') unregister()
    client.reset()
  }
  if (typeof ctx.effect === 'function') {
    ctx.effect(() => () => client.reset())
  }
  return cleanup
}
