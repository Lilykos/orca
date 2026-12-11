// An isolated OpenCode bot swaps the owner's config dir for its own, which would lose the custom
// providers and models defined there; this carries those sections over, minus anything secret.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parse as parseJsonc } from 'jsonc-parser'
import { resolveOpenCodeConfigDirectory } from '../../shared/agent-launch/plugins/opencode/opencode-config-directory'

const CARRIED_KEYS = ['provider', 'model', 'small_model', 'enabled_providers', 'disabled_providers']
const SECRET_KEY = /api[-_]?key|token|secret|password|authorization|credential|cookie/i
// A reference to an environment variable names the secret without holding it.
const ENV_REFERENCE = /^\{env:[^}]+\}$/

function withoutSecrets(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(withoutSecrets)
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).flatMap(([key, entry]) =>
        SECRET_KEY.test(key) && !(typeof entry === 'string' && ENV_REFERENCE.test(entry))
          ? []
          : [[key, withoutSecrets(entry)]]
      )
    )
  }
  return value
}

async function readConfig(file: string): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = parseJsonc(await readFile(file, 'utf8'))
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? Object.fromEntries(Object.entries(parsed))
      : {}
  } catch {
    return {}
  }
}

/** Writes `<configDir>/opencode.json` holding the provider and model sections of the owner's
 *  global config (and of an explicit OPENCODE_CONFIG_DIR), with secrets left out. */
export async function writeIsolatedOpenCodeConfig(
  configDir: string,
  env: Readonly<Record<string, string | undefined>>
): Promise<void> {
  const sources = [resolveOpenCodeConfigDirectory(env), env.OPENCODE_CONFIG_DIR?.trim()]
  const carried: Record<string, unknown> = {}
  for (const dir of new Set(sources)) {
    if (!dir || dir === configDir) {
      continue
    }
    for (const name of ['config.json', 'opencode.json', 'opencode.jsonc']) {
      const config = await readConfig(join(dir, name))
      for (const key of CARRIED_KEYS) {
        if (key in config) {
          const next = withoutSecrets(config[key])
          const prior = carried[key]
          carried[key] =
            key === 'provider' && typeof prior === 'object' && typeof next === 'object'
              ? { ...prior, ...next }
              : next
        }
      }
    }
  }
  await writeFile(join(configDir, 'opencode.json'), JSON.stringify(carried, null, 2))
}
