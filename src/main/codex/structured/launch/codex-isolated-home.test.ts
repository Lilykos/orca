import { mkdir, mkdtemp, readdir, readFile, readlink, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'smol-toml'
import { afterEach, describe, expect, it } from 'vitest'
import { prepareIsolatedCodexHome } from './codex-isolated-home'

let root = ''

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

async function skill(folder: string): Promise<void> {
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'SKILL.md'), '---\nname: x\ndescription: x\n---\n')
}

describe('prepareIsolatedCodexHome', () => {
  it("links the login, keeps only the owner's providers, and leaves Orca's skills as the only ones on", async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-codex-iso-'))
    const hostHome = join(root, 'host-codex')
    const botHome = join(root, 'bot', 'codex-home')
    await mkdir(hostHome, { recursive: true })
    await writeFile(join(hostHome, 'auth.json'), '{"OPENAI_API_KEY":"sk-x"}')
    await writeFile(join(hostHome, 'AGENTS.md'), 'host rules')
    await writeFile(
      join(hostHome, 'config.toml'),
      [
        'model = "m1"',
        'model_provider = "acme"',
        'developer_instructions = "host"',
        '[mcp_servers.leaky]',
        'command = "x"',
        '[model_providers.acme]',
        'base_url = "http://llm.local/v1"',
        'env_key = "ACME_KEY"',
        'experimental_bearer_token = "sk-secret"'
      ].join('\n')
    )
    const shared = join(root, 'home', '.agents', 'skills')
    await skill(join(shared, 'orca-cli'))
    await skill(join(shared, 'my-own-skill'))

    await prepareIsolatedCodexHome({
      botHome,
      hostHome,
      home: join(root, 'home'),
      pluginsFolder: join(root, 'plugins')
    })

    expect(await readlink(join(botHome, 'auth.json'))).toBe(join(hostHome, 'auth.json'))
    expect(await readdir(botHome)).not.toContain('AGENTS.md')
    expect(await readdir(join(botHome, 'skills'))).toEqual(['orca-cli'])
    expect(parse(await readFile(join(botHome, 'config.toml'), 'utf8'))).toEqual({
      model: 'm1',
      model_provider: 'acme',
      model_providers: { acme: { base_url: 'http://llm.local/v1', env_key: 'ACME_KEY' } },
      skills: {
        config: expect.arrayContaining([
          { path: join(shared, 'my-own-skill', 'SKILL.md'), enabled: false }
        ])
      }
    })
  })
})
