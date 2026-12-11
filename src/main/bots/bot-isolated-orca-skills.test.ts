import { mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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
  it("excludes the host's CLAUDE.md files and keeps the user's own settings and excludes", async () => {
    root = await mkdtemp(join(tmpdir(), 'iso-settings-'))
    const home = await realpath(root)
    const link = join(root, 'link')
    await symlink(home, link)
    const merged = JSON.parse(
      await isolatedClaudeSettings(
        ['--settings', '{"model":"x","claudeMdExcludes":["/mine/CLAUDE.md"]}'],
        link
      )
    )
    expect(merged).toEqual({
      model: 'x',
      claudeMdExcludes: [
        '/mine/CLAUDE.md',
        join(link, 'CLAUDE.md'),
        join(link, '.claude', 'CLAUDE.md'),
        join(home, 'CLAUDE.md'),
        join(home, '.claude', 'CLAUDE.md')
      ]
    })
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
