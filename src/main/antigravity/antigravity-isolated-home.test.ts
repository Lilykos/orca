import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  antigravityIsolatedArgs,
  antigravityIsolatedHomeFromArgs
} from './antigravity-isolated-home'
import { ANTIGRAVITY_SESSION_STORE_HOOKS } from './antigravity-session-store-hooks'

let root = ''
afterEach(() => rm(root, { recursive: true, force: true }))

async function setup() {
  root = await realpath(await mkdtemp(join(tmpdir(), 'agy-isolated-')))
  const host = join(root, 'host')
  await mkdir(join(host, '.gemini', 'antigravity-cli', 'skills', 'host-skill'), { recursive: true })
  await mkdir(join(host, '.gemini', 'config', 'skills', 'host-config-skill'), { recursive: true })
  await writeFile(join(host, '.gemini', 'GEMINI.md'), 'HOST-RULES')
  const orcaSkills = join(root, 'orca-skills')
  await mkdir(join(orcaSkills, 'orca-cli'), { recursive: true })
  return { host, orcaSkills, botHome: join(root, 'bot', 'agent-config') }
}

describe('antigravityIsolatedArgs', () => {
  it("names a home of the bot's own whose skills are Orca's alone", async () => {
    const { host, orcaSkills, botHome } = await setup()
    const previous = process.env.HOME
    process.env.HOME = host
    try {
      const args = await antigravityIsolatedArgs({
        configDir: botHome,
        skillsFolders: [orcaSkills]
      })
      expect(args).toEqual(['--gemini-dir', botHome, '--app-data-dir', 'antigravity-acp'])
    } finally {
      process.env.HOME = previous
    }
    expect(await readdir(join(botHome, 'antigravity-acp', 'skills'))).toEqual(['orca-cli'])
    expect(await readdir(botHome)).toEqual(['antigravity-acp'])
  })

  it("gives each chat's session slot the bot home's skills, not the host's", async () => {
    const { host, orcaSkills, botHome } = await setup()
    const baseArgs = await antigravityIsolatedArgs({
      configDir: botHome,
      skillsFolders: [orcaSkills]
    })
    expect(antigravityIsolatedHomeFromArgs(baseArgs)).toBe(botHome)
    const store = await ANTIGRAVITY_SESSION_STORE_HOOKS.prepareSessionStore!({
      sessionId: 'chat-1',
      dataDirectory: join(root, 'data'),
      args: baseArgs,
      env: { HOME: host },
      assertCurrent: () => undefined
    })
    const slot = store!.args![3]
    expect(store!.args!.slice(0, 2)).toEqual(['--gemini-dir', botHome])
    expect(await readdir(join(botHome, slot, 'skills'))).toEqual(['orca-cli'])
    await expect(readFile(join(botHome, 'GEMINI.md'), 'utf8')).rejects.toThrow()
  })

  it('leaves a launch without an isolated home on the host', () => {
    expect(antigravityIsolatedHomeFromArgs(['acp'])).toBeUndefined()
  })
})
