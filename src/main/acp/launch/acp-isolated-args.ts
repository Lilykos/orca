// What an isolated bot's ACP agent skips from its host user's own config, per agent.
import { readOpenCodeInlineConfig } from '../../opencode/opencode-inline-config'

export type IsolatedArgsBuilder = (input: {
  configDir: string
  skillsFolders: readonly string[]
  mcpServerNames: readonly string[]
}) => string[] | Promise<string[]>

export type IsolatedEnvBuilder = (input: {
  configDir: string
  inlineConfig: string | undefined
  skillNames: readonly string[]
}) => Record<string, string>

export type IsolatedConfigPreparer = (input: {
  configDir: string
  env: Readonly<Record<string, string>>
}) => Promise<void>

// A name no server has, so an agent with no Orca servers still loads none of the host's.
const NO_MCP_SERVER = 'orca-no-host-mcp-servers'

/** OMP: no skills, rules, context files (AGENTS.md, CLAUDE.md) or discovered MCP servers; Orca's skills come back by --skill, which also
 *  covers the roots --plugin-dir would load, since --no-skills drops those. */
export function ompIsolatedArgs(input: {
  skillsFolders: readonly string[]
  mcpServerNames: readonly string[]
}): string[] {
  return [
    '--no-skills',
    '--no-rules',
    '--no-context-files',
    `--only-mcp=${input.mcpServerNames.join(',') || NO_MCP_SERVER}`,
    ...input.skillsFolders.map((folder) => `--skill=${folder}`)
  ]
}

/** OpenCode: a config dir of the bot's own replaces the global one, and the Claude Code and project
 *  config switches stay off. It has no switch for ~/.agents/skills, so its skill permission denies
 *  every skill but Orca's, named in `skillNames`, which hides the rest from the model. */
export function openCodeIsolatedEnv(input: {
  configDir: string
  inlineConfig: string | undefined
  skillNames: readonly string[]
}): Record<string, string> {
  const config = readOpenCodeInlineConfig(input.inlineConfig) ?? {}
  const permission: unknown = config.permission
  const rules =
    typeof permission === 'string'
      ? { '*': permission }
      : typeof permission === 'object' && permission !== null
        ? permission
        : {}
  const skill = {
    '*': 'deny',
    ...Object.fromEntries(input.skillNames.map((name) => [name, 'allow']))
  }
  return {
    OPENCODE_CONFIG_DIR: input.configDir,
    OPENCODE_DISABLE_CLAUDE_CODE: '1',
    OPENCODE_DISABLE_PROJECT_CONFIG: '1',
    OPENCODE_CONFIG_CONTENT: JSON.stringify({
      ...config,
      permission: { ...rules, skill }
    })
  }
}
