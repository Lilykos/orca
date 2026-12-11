import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { writeIsolatedOpenCodeConfig } from './opencode-isolated-config'

let root = ''

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('writeIsolatedOpenCodeConfig', () => {
  it("carries the owner's providers and models over without secrets or anything else", async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-oc-iso-'))
    const global = join(root, 'xdg', 'opencode')
    const botDir = join(root, 'bot')
    await mkdir(global, { recursive: true })
    await mkdir(botDir, { recursive: true })
    await writeFile(
      join(global, 'opencode.jsonc'),
      `{
        // custom provider
        "model": "acme/big",
        "instructions": ["/home/me/rules.md"],
        "mcp": { "leaky": { "command": ["x"] } },
        "provider": { "acme": {
          "options": { "baseURL": "http://llm.local/v1", "apiKey": "sk-secret", "headers": { "Authorization": "Bearer t", "X-Team": "a" } },
          "models": { "big": { "name": "Big" } }
        } }
      }`
    )
    await writeIsolatedOpenCodeConfig(botDir, { XDG_CONFIG_HOME: join(root, 'xdg') })
    expect(JSON.parse(await readFile(join(botDir, 'opencode.json'), 'utf8'))).toEqual({
      model: 'acme/big',
      provider: {
        acme: {
          options: { baseURL: 'http://llm.local/v1', headers: { 'X-Team': 'a' } },
          models: { big: { name: 'Big' } }
        }
      }
    })
  })

  it('keeps an environment-variable reference', async () => {
    root = await mkdtemp(join(tmpdir(), 'orca-oc-iso-'))
    const global = join(root, 'xdg', 'opencode')
    await mkdir(global, { recursive: true })
    await writeFile(
      join(global, 'opencode.json'),
      JSON.stringify({ provider: { a: { options: { apiKey: '{env:A_KEY}' } } } })
    )
    await writeIsolatedOpenCodeConfig(root, { XDG_CONFIG_HOME: join(root, 'xdg') })
    expect(JSON.parse(await readFile(join(root, 'opencode.json'), 'utf8'))).toEqual({
      provider: { a: { options: { apiKey: '{env:A_KEY}' } } }
    })
  })
})
