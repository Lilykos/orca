// What an isolated bot's Pi skips from its host user's own config. Orca's own skills and status
// extension are passed back explicitly. Pi's MCP support is a built-in extension, so skipping
// extensions also drops every MCP server, the tool servers Orca registers for a bot included.
import { linkIsolatedAgentsSkills } from '../../../bots/bot-isolated-orca-skills'
import type { LinkedSkills } from '../../../native-chat/native-chat-skill-roots'

export type PiIsolation = {
  /** Folders holding Orca's own skills, which --no-skills would otherwise leave out. */
  skillDirs: readonly string[]
  /** Orca's extensions, which discovery would otherwise have loaded from the agent dir. */
  extensions: readonly string[]
}

export function piIsolatedArgs(isolation: PiIsolation): string[] {
  return [
    '--no-skills',
    '--no-extensions',
    '--no-context-files',
    '--no-prompt-templates',
    '--no-themes',
    '--no-mcp',
    ...isolation.skillDirs.flatMap((dir) => ['--skill', dir]),
    ...isolation.extensions.flatMap((file) => ['--extension', file])
  ]
}

/** An isolated bot's Pi isolation; null when the bot is not isolated. */
export async function resolvePiIsolation(
  linked: LinkedSkills,
  statusExtension: string | undefined
): Promise<PiIsolation | null> {
  return linked.isolated
    ? {
        skillDirs: [await linkIsolatedAgentsSkills(linked.isolated.orcaSkillsFolder)],
        extensions: statusExtension ? [statusExtension] : []
      }
    : null
}
