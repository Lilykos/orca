// What an isolated bot's ACP agent skips from its host user's own config, per agent.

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
