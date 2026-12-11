import { describe, expect, it } from 'vitest'
import { ompIsolatedArgs } from './acp-isolated-args'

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
