// A bot that skips its host's user-level Claude config still needs Orca's own skills (orca-cli,
// orchestration, ...). They reach a chat today only through the user's Claude skills folder, so
// this folder links in just those, for Claude to load as an added directory.
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import { readdir, realpath } from 'node:fs/promises'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import type { Bot } from '../../shared/bot-types'
import type { LinkedSkills } from '../native-chat/native-chat-skill-roots'
import { serialized, syncLinks } from './bot-skill-projects'

let bundledNames: Promise<ReadonlySet<string>> | null = null

// Loaded on first use: the sources carry every bundled SKILL.md.
function orcaBundledSkillNames(): Promise<ReadonlySet<string>> {
  bundledNames ??= import('../skills/bundled-skill-install/bundled-skill-sources').then(
    ({ BUNDLED_SKILL_SOURCES }) =>
      new Set(BUNDLED_SKILL_SOURCES.flatMap((source) => [source.name, ...(source.aliases ?? [])]))
  )
  return bundledNames
}

export function botIsolatedOrcaSkillsFolder(botId: string): string {
  return join(
    getProfileUserDataPath(),
    'bot-orca-skills',
    botId.replace(/[^A-Za-z0-9._-]+/g, '-') || 'bot'
  )
}

/** An isolated bot's chats skip the host's user-level Claude config, even without linked skills. */
export function withBotIsolation(
  bot: Pick<Bot, 'id' | 'isolatedAgentConfig'>,
  linked: LinkedSkills
): LinkedSkills {
  return bot.isolatedAgentConfig === true
    ? { ...linked, isolated: { orcaSkillsFolder: botIsolatedOrcaSkillsFolder(bot.id) } }
    : linked
}

/** The user-level skills folder of the Claude config a launch reads. */
export function claudeUserSkillsFolder(configDir: string | undefined): string {
  return join(configDir?.trim() || join(homedir(), '.claude'), 'skills')
}

/** Orca's skills in a Claude skills folder: bundled ones by name, and plugin ones by where they
 *  resolve. Each maps to its real folder. */
async function orcaSkillsIn(
  skillsFolder: string,
  pluginsFolder?: string
): Promise<Map<string, string>> {
  const bundled = await orcaBundledSkillNames()
  pluginsFolder ??= (await import('../plugins/discovery/plugin-discovery')).getUserPluginsDir(
    getAppEnvironment().getPath('userData')
  )
  const pluginsReal = await realpath(pluginsFolder).catch(() => pluginsFolder)
  const found = new Map<string, string>()
  for (const entry of await readdir(skillsFolder, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) {
      continue
    }
    const real = await realpath(join(skillsFolder, entry.name)).catch(() => null)
    if (real && (bundled.has(entry.name) || real.startsWith(pluginsReal + sep))) {
      found.set(entry.name, real)
    }
  }
  return found
}

/** Brings `<folder>/.claude/skills` to exactly Orca's skills from the launch's Claude config. */
export function linkIsolatedOrcaSkills(
  folder: string,
  claudeSkillsFolder: string,
  pluginsFolder?: string
): Promise<void> {
  return serialized(folder, async () =>
    syncLinks(
      join(folder, '.claude', 'skills'),
      await orcaSkillsIn(claudeSkillsFolder, pluginsFolder)
    )
  )
}
