import { describe, expect, it } from 'vitest'
import { ompIsolatedArgs, openCodeIsolatedEnv } from './acp-isolated-args'

describe('ompIsolatedArgs', () => {
  it("drops OMP's discovered config and adds Orca's skills and servers back", () => {
    expect(
      ompIsolatedArgs({
        skillsFolders: ['/bot/.agents/skills', '/chat/skills'],
        mcpServerNames: ['orca', 'tools']
      })
    ).toEqual([
      '--no-skills',
      '--no-rules',
      '--no-context-files',
      '--only-mcp=orca,tools',
      '--skill=/bot/.agents/skills',
      '--skill=/chat/skills'
    ])
  })

  it('names no host server when Orca has none', () => {
    expect(ompIsolatedArgs({ skillsFolders: [], mcpServerNames: [] })).toContain(
      '--only-mcp=orca-no-host-mcp-servers'
    )
  })
})

describe('openCodeIsolatedEnv', () => {
  it("swaps in the bot's config dir and denies every skill but Orca's, keeping inline config", () => {
    const env = openCodeIsolatedEnv({
      configDir: '/bot/agent-config',
      inlineConfig: JSON.stringify({ skills: { paths: ['/s'] }, permission: 'allow' }),
      skillNames: ['orca-cli']
    })
    expect(env).toMatchObject({
      OPENCODE_CONFIG_DIR: '/bot/agent-config',
      OPENCODE_DISABLE_CLAUDE_CODE: '1',
      OPENCODE_DISABLE_PROJECT_CONFIG: '1'
    })
    expect(JSON.parse(env.OPENCODE_CONFIG_CONTENT!)).toEqual({
      skills: { paths: ['/s'] },
      permission: { '*': 'allow', skill: { '*': 'deny', 'orca-cli': 'allow' } }
    })
  })
})
