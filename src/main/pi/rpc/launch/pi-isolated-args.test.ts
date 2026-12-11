import { describe, expect, it } from 'vitest'
import { piIsolatedArgs } from './pi-isolated-args'

describe('piIsolatedArgs', () => {
  it("drops Pi's discovered config and loads only Orca's skills and extensions", () => {
    expect(
      piIsolatedArgs({ skillDirs: ['/bot/.agents/skills'], extensions: ['/x/status.ts'] })
    ).toEqual([
      '--no-skills',
      '--no-extensions',
      '--no-context-files',
      '--no-prompt-templates',
      '--no-themes',
      '--no-mcp',
      '--skill',
      '/bot/.agents/skills',
      '--extension',
      '/x/status.ts'
    ])
  })
})
