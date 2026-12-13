import { mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  isolatedClaudeSettings,
  linkIsolatedAgentsSkills,
  linkIsolatedOrcaSkills
} from './bot-isolated-orca-skills'

let root = ''

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

async function skill(folder: string): Promise<string> {
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'SKILL.md'), '---\nname: x\ndescription: x\n---\n')
  return folder
}

describe('linkIsolatedOrcaSkills', () => {
  it("keeps Orca's bundled and plugin skills from the user's Claude folder, and only those", async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-isolated-skills-'))
    const userSkills = join(root, 'claude', 'skills')
    const plugins = join(root, 'plugins')
    await mkdir(userSkills, { recursive: true })
    const link = (target: string, name: string) =>
      symlink(target, join(userSkills, name), process.platform === 'win32' ? 'junction' : 'dir')
    await link(await skill(join(root, 'agents', 'skills', 'orca-cli')), 'orca-cli')
    await skill(join(userSkills, 'orchestration'))
    await link(await skill(join(plugins, 'acme.fishbone', 'v1', 'skills', 'fishbone')), 'fishbone')
    await skill(join(userSkills, 'my-own-skill'))
    await link(await skill(join(root, 'elsewhere', 'other')), 'other')

    const folder = join(root, 'bot')
    await linkIsolatedOrcaSkills(folder, userSkills, plugins)
    const linked = join(folder, '.claude', 'skills')
    expect((await readdir(linked)).toSorted()).toEqual(['fishbone', 'orca-cli', 'orchestration'])

    await rm(join(userSkills, 'orca-cli'))
    await linkIsolatedOrcaSkills(folder, userSkills, plugins)
    expect((await readdir(linked)).toSorted()).toEqual(['fishbone', 'orchestration'])
  })
})

describe('isolatedClaudeSettings', () => {
  it("excludes the host's CLAUDE.md, CLAUDE.local.md and rules above the bot, keeping the user's settings and the bot's own CLAUDE.md", async () => {
    root = await mkdtemp(join(tmpdir(), 'iso-settings-'))
    const home = await realpath(root)
    const link = join(root, 'link')
    await symlink(home, link)
    const bot = join(home, '.orca', 'bots', 'b')
    const merged = JSON.parse(
      await isolatedClaudeSettings(
        ['--settings', '{"model":"x","claudeMdExcludes":["/mine/CLAUDE.md"]}'],
        bot,
        link
      )
    )
    const level = (dir: string) => [
      join(dir, 'CLAUDE.md'),
      join(dir, 'CLAUDE.local.md'),
      join(dir, '.claude', 'CLAUDE.md'),
      `${dir.replaceAll('\\', '/')}/.claude/rules/**`
    ]
    expect(merged.model).toBe('x')
    expect(merged.claudeMdExcludes).toEqual(
      expect.arrayContaining([
        '/mine/CLAUDE.md',
        ...level(link),
        ...level(home),
        ...level(join(home, '.orca')),
        ...level(join(home, '.orca', 'bots')),
        ...level(dirname(home)),
        join(bot, 'CLAUDE.local.md')
      ])
    )
    expect(merged.claudeMdExcludes).not.toContain(join(bot, 'CLAUDE.md'))
  })
})

describe('linkIsolatedAgentsSkills', () => {
  it("keeps only Orca's skills from the shared agents folder, in the bot's own agents folder", async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-isolated-agents-skills-'))
    const shared = join(root, 'home', '.agents', 'skills')
    await skill(join(shared, 'orca-cli'))
    await skill(join(shared, 'my-own-skill'))
    const botFolder = join(root, 'bot')

    const folder = await linkIsolatedAgentsSkills(botFolder, shared, join(root, 'plugins'))

    expect(folder).toBe(join(botFolder, '.agents', 'skills'))
    expect(await readdir(folder)).toEqual(['orca-cli'])
  })
})
