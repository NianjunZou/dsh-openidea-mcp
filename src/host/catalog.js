/**
 * Human-friendly organization for the OpenIDEA tool directory.
 * The catalog is only rendered when the model explicitly asks for it (or calls
 * a tool without arguments to see its schema), so it costs nothing per turn.
 *
 * @module @pianner/dsh-openidea-mcp/catalog
 */

const GROUPS = [
  {
    key: 'workspace',
    title: 'workspace & files',
    match: (name) => new Set([
      'get_workspace_roots', 'read_file', 'list_directory_tree', 'get_all_open_file_paths', 'get_current_file',
    ]).has(name),
  },
  {
    key: 'search',
    title: 'search, symbols & diagnostics',
    match: (name) => new Set([
      'search_text', 'search_regex', 'search_symbol', 'search_file', 'get_symbol_info', 'find_references',
      'get_call_hierarchy', 'get_file_problems', 'get_project_problems', 'check_files',
    ]).has(name),
  },
  {
    key: 'edit',
    title: 'edit & refactor',
    match: (name) => new Set([
      'create_new_file', 'apply_patch', 'reformat_file', 'optimize_imports', 'rename_refactoring', 'open_file_in_editor',
    ]).has(name),
  },
  { key: 'git', title: 'git', match: (name) => new Set(['get_repositories', 'git_status', 'git_diff']).has(name) },
  { key: 'http', title: 'http requests', match: (name) => name.startsWith('http_') },
  {
    key: 'run',
    title: 'run & terminal',
    match: (name) => new Set([
      'get_run_configurations', 'execute_run_configuration', 'build_project', 'run_command', 'wait_for_run',
      'read_run_output', 'get_run_status', 'send_run_input', 'stop_run', 'list_runs',
    ]).has(name),
  },
  { key: 'debug', title: 'debugger (xdebug)', match: (name) => name.startsWith('xdebug_') },
  {
    key: 'database',
    title: 'database',
    match: (name) => new Set([
      'list_database_connections', 'list_database_schemas', 'list_schema_objects',
      'get_database_object_description', 'execute_sql_query',
    ]).has(name),
  },
  { key: 'devcontainer', title: 'dev containers', match: (name) => name.startsWith('devcontainer_') },
  {
    key: 'automation',
    title: 'automations & plugins',
    match: (name) => new Set([
      'list_automations', 'preview_automation_schedule', 'save_automation', 'control_automation',
      'schedule_next_run', 'list_plugin_views', 'reveal_plugin_view',
    ]).has(name),
  },
]

export const GROUP_KEYS = GROUPS.map((group) => group.key)

/** Find the group a tool belongs to; unknown/new tools land in `other`. */
export function groupOf(name) {
  const found = GROUPS.find((group) => group.match(name))
  return found ?? { key: 'other', title: 'other' }
}

/** First sentence/line of a tool description, whitespace-collapsed and capped. */
export function summaryOf(tool, maxLength = 110) {
  const first = String(tool?.description ?? '').trim().split('\n', 1)[0].replace(/\s+/g, ' ').trim()
  if (first.length <= maxLength) return first
  return `${first.slice(0, Math.max(0, maxLength - 1))}…`
}

/** Compact MCP tool annotation hints when declared by OpenIDEA. */
export function hintsOf(tool) {
  const annotations = tool?.annotations
  if (annotations === null || typeof annotations !== 'object') return ''
  const tags = []
  if (annotations.readOnlyHint === true) tags.push('read-only')
  if (annotations.destructiveHint === true) tags.push('destructive')
  return tags.length > 0 ? ` [${tags.join(', ')}]` : ''
}

/**
 * Render the grouped tool catalog.
 * @param tools - MCP tool descriptors.
 * @param options - optional `group` filter.
 */
export function catalogText(tools, { group } = {}) {
  const list = Array.isArray(tools) ? tools : []
  if (list.length === 0) return 'OpenIDEA 当前没有公布任何工具。'
  const grouped = new Map()
  for (const tool of list) {
    const bucket = groupOf(tool.name)
    if (group !== undefined && bucket.key !== group) continue
    if (!grouped.has(bucket.key)) grouped.set(bucket.key, { title: bucket.title, tools: [] })
    grouped.get(bucket.key).tools.push(tool)
  }
  if (grouped.size === 0) {
    return `没有分组 "${group}"。可用分组：${GROUP_KEYS.join(', ')}；省略 group 查看全部。`
  }
  const lines = [
    `OpenIDEA IDE tools (${list.length} total). Call openidea {tool:"<name>", arguments:{...}} to run one; `
      + 'omit arguments to see its full description and input schema. '
      + 'Pass projectPath (repo/worktree root or subdirectory); when omitted, the current session working directory is used if the tool accepts it.',
    '',
  ]
  for (const [key, bucket] of grouped) {
    lines.push(`[${key}] ${bucket.title}`)
    for (const tool of bucket.tools) {
      const summary = summaryOf(tool)
      const hints = hintsOf(tool)
      lines.push(`  - ${tool.name}${hints}${summary === '' ? '' : ` — ${summary}`}`)
    }
    lines.push('')
  }
  return lines.join('\n').trimEnd()
}

/** Exact (or uniquely case-insensitive) tool lookup. */
export function findTool(tools, name) {
  const list = Array.isArray(tools) ? tools : []
  const exact = list.find((tool) => tool.name === name)
  if (exact !== undefined) return exact
  const lowered = String(name).toLowerCase()
  const matches = list.filter((tool) => String(tool.name).toLowerCase() === lowered)
  return matches.length === 1 ? matches[0] : undefined
}

/** Closest tool names for a typo or an old name. */
export function suggestTools(tools, name, limit = 5) {
  const lower = String(name).toLowerCase()
  const scored = (Array.isArray(tools) ? tools : []).map((tool) => {
    const candidate = String(tool.name).toLowerCase()
    let score = 0
    if (candidate.includes(lower) || lower.includes(candidate)) score = 2
    const a = new Set(candidate.split('_'))
    const b = lower.split('_')
    const overlap = b.filter((part) => a.has(part)).length
    score += overlap
    return { name: tool.name, score }
  }).filter((item) => item.score > 0)
  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
  return scored.slice(0, limit).map((item) => item.name)
}

/** Render one tool's description and exact argument schema. */
export function describeTool(tools, name) {
  const tool = findTool(tools, name)
  if (tool === undefined) {
    const suggestions = suggestTools(tools, name)
    throw new Error(`OpenIDEA 没有工具 "${name}"${suggestions.length > 0 ? `；相近的有：${suggestions.join(', ')}` : ''}。调用 openidea {} 查看全部工具。`)
  }
  const hints = hintsOf(tool)
  return [
    `${tool.name}${hints}`,
    String(tool.description ?? '').trim(),
    '',
    `input schema: ${JSON.stringify(tool.inputSchema ?? { type: 'object', properties: {} })}`,
  ].join('\n').trim()
}
