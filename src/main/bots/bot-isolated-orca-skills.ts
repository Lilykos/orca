// A bot that skips its host's user-level Claude config still needs Orca's own skills (orca-cli,
// orchestration, ...). They reach a chat today only through the user's Claude skills folder, so
// this folder links in just those, for Claude to load as an added directory.
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import { readdir, readFile, realpath } from 'node:fs/promises'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { getProfileUserDataPath } from '../orca-profiles/profile-storage-paths'
import type { Bot } from '../../shared/bot-types'
import type { LinkedSkills } from '../native-chat/native-chat-skill-roots'
import { claudeStructuredLaunchArgs } from '../claude/structured/launch/claude-structured-launch-args'
import { serialized, syncLinks } from './bot-skill-projects'

let bundledNames: Promise<ReadonlySet<string>> | null = null

// Loaded on first use: the sources carry every bundled SKILL.md.
export function orcaBundledSkillNames(): Promise<ReadonlySet<string>> {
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
export async function orcaSkillsIn(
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

/** Where Orca installs its skills for every agent but Claude. */
export function sharedAgentsSkillsFolder(home = homedir()): string {
  return join(home, '.agents', 'skills')
}

/** The skills folder an isolated non-Claude agent loads, holding only Orca's skills. */
export function isolatedAgentsSkillsFolder(botFolder: string): string {
  return join(botFolder, '.agents', 'skills')
}

/** The folder an isolated bot's agent keeps its own config in, instead of its host user's. */
export function isolatedAgentConfigFolder(botFolder: string): string {
  return join(botFolder, 'agent-config')
}

/** Brings the bot's agents skills folder to exactly Orca's skills from the shared agents folder. */
export function linkIsolatedAgentsSkills(
  botFolder: string,
  sharedSkillsFolder = sharedAgentsSkillsFolder(),
  pluginsFolder?: string
): Promise<string> {
  const folder = isolatedAgentsSkillsFolder(botFolder)
  return serialized(botFolder, async () => {
    await syncLinks(folder, await orcaSkillsIn(sharedSkillsFolder, pluginsFolder))
    return folder
  })
}

/** Claude's ancestor walk ignores setting sources, so a bot home under HOME still loads these. */
async function hostClaudeMdExcludes(home: string): Promise<string[]> {
  const homes = new Set([home, await realpath(home).catch(() => home)])
  return [...homes].flatMap((dir) => [join(dir, 'CLAUDE.md'), join(dir, '.claude', 'CLAUDE.md')])
}

/** The launch's `--settings` with the host's CLAUDE.md files excluded, merged into the user's own
 *  `--settings`, which would otherwise replace ours. */
export async function isolatedClaudeSettings(
  configuredArgs: readonly string[],
  home = homedir()
): Promise<string> {
  const existing = claudeStructuredLaunchArgs(configuredArgs).extraArgs.settings
  let base: Record<string, unknown> = {}
  if (existing) {
    try {
      const text = existing.trimStart().startsWith('{')
        ? existing
        : await readFile(existing, 'utf8')
      const parsed: unknown = JSON.parse(text)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        base = Object.fromEntries(Object.entries(parsed))
      }
    } catch {
      // Unreadable settings are dropped: isolation wins over a settings file we can't merge.
    }
  }
  const prior = Array.isArray(base.claudeMdExcludes) ? base.claudeMdExcludes : []
  return JSON.stringify({
    ...base,
    claudeMdExcludes: [...prior, ...(await hostClaudeMdExcludes(home))]
  })
}
