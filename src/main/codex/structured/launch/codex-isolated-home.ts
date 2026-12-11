// An isolated Codex bot runs with a CODEX_HOME of its own, so the owner's AGENTS.md, config.toml
// (MCP servers, hooks, plugins) and skills folder stay out. The login is linked, never copied.
import {
  lstat,
  mkdir,
  readFile,
  readdir,
  readlink,
  realpath,
  rm,
  symlink,
  writeFile
} from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parse, stringify } from 'smol-toml'
import {
  agentSessionAccountHome,
  type LegacyAgentSessionAccountHome
} from '../../../../shared/agent-session/lifecycle/accounts/agent-session-account-home'
import { getSystemCodexHomePath } from '../../configuration/homes/codex-home-paths'
import { CODEX_STRUCTURED_AGENT } from './codex-structured-agent-definition'
import { orcaSkillsIn } from '../../../bots/bot-isolated-orca-skills'
import { syncLinks } from '../../../bots/bot-skill-projects'

// Keys that name how to reach a model; everything else in config.toml stays behind.
const CARRIED_KEYS = [
  'model',
  'model_provider',
  'model_providers',
  'model_reasoning_effort',
  'oss_provider'
]
const SECRET_KEY = /api[-_]?key$|token|secret|password|authorization/i
// `env_key` and `env_http_headers` name environment variables, which hold the secrets.
const NAMES_AN_ENVIRONMENT_VARIABLE = /^env_/

function withoutSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withoutSecrets)
  }
  if (typeof value === 'object' && value !== null && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, entry]) =>
        SECRET_KEY.test(key) && !NAMES_AN_ENVIRONMENT_VARIABLE.test(key)
          ? []
          : [[key, withoutSecrets(entry)]]
      )
    )
  }
  return value
}

async function readHostConfig(hostHome: string): Promise<Record<string, unknown>> {
  try {
    return parse(await readFile(join(hostHome, 'config.toml'), 'utf8'))
  } catch {
    return {}
  }
}

/** Every skill in the host's shared skills folder that is not Orca's, as Codex's skills.config
 *  turns them off: by SKILL.md path, which Codex matches after resolving links. */
async function hostSkillsToDisable(
  sharedSkills: string,
  orcaNames: ReadonlySet<string>
): Promise<{ path: string; enabled: false }[]> {
  const entries = await readdir(sharedSkills, { withFileTypes: true }).catch(() => [])
  const found: { path: string; enabled: false }[] = []
  for (const entry of entries) {
    if (orcaNames.has(entry.name)) {
      continue
    }
    const file = join(sharedSkills, entry.name, 'SKILL.md')
    const real = await realpath(file).catch(() => null)
    for (const path of new Set([file, real])) {
      if (path) {
        found.push({ path, enabled: false })
      }
    }
  }
  return found
}

async function linkLogin(hostHome: string, botHome: string): Promise<void> {
  const target = join(hostHome, 'auth.json')
  const link = join(botHome, 'auth.json')
  const present = await lstat(link).catch(() => null)
  if (present?.isSymbolicLink() && (await readlink(link)) === target) {
    return
  }
  await rm(link, { force: true })
  if (await lstat(target).catch(() => null)) {
    await symlink(target, link)
  }
}

/** Brings `botHome` to: the owner's login linked, their model providers, every host skill off, and
 *  Orca's skills in `skills/`. `home` is where the user's `.agents/skills` lives. */
export async function prepareIsolatedCodexHome(input: {
  botHome: string
  hostHome: string
  home?: string
  pluginsFolder?: string
}): Promise<void> {
  const { botHome, hostHome } = input
  const sharedSkills = join(input.home ?? homedir(), '.agents', 'skills')
  await mkdir(botHome, { recursive: true })
  await linkLogin(hostHome, botHome)
  const orca = await orcaSkillsIn(sharedSkills, input.pluginsFolder)
  await syncLinks(join(botHome, 'skills'), orca)
  const host = await readHostConfig(hostHome)
  const carried = Object.fromEntries(
    CARRIED_KEYS.filter((key) => key in host).map((key) => [key, withoutSecrets(host[key])])
  )
  const config = {
    ...carried,
    skills: { config: await hostSkillsToDisable(sharedSkills, new Set(orca.keys())) }
  }
  await writeFile(join(botHome, 'config.toml'), stringify(config))
}

/** The per-bot home an isolated bot's Codex runs on, ready; the login is the selected account's,
 *  else the environment's, else the system's. */
export async function isolatedCodexHome(
  botFolder: string,
  host: { selected: string; environment: Record<string, string | undefined> | undefined }
): Promise<LegacyAgentSessionAccountHome> {
  const botHome = join(botFolder, 'codex-home')
  const hostHome = host.selected || host.environment?.CODEX_HOME || getSystemCodexHomePath()
  await prepareIsolatedCodexHome({ botHome, hostHome })
  return agentSessionAccountHome(CODEX_STRUCTURED_AGENT, botHome)
}
