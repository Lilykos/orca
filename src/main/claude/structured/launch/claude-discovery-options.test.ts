import { describe, expect, it } from 'vitest'
import { claudeDiscoveryArgs, claudeDiscoveryOptions } from './claude-discovery-options'

const linkedRoot = { skillsRoot: '/bots/a/skills', pluginDir: '/bots/a' }

describe('claudeDiscoveryOptions', () => {
  it("keeps the host user's config for a bot that inherits it", () => {
    const options = claudeDiscoveryOptions({ configuredArgs: [], linkedRoot })
    expect(options.settingSources).toEqual(['user', 'project', 'local'])
    expect(options.strictMcpConfig).toBeUndefined()
    expect(options.additionalDirectories).toEqual(['/bots/a'])
    expect(claudeDiscoveryArgs(options)).not.toContain('--strict-mcp-config')
  })

  it("drops the host user's config and MCP servers for an isolated bot, keeping Orca's skills", () => {
    const options = claudeDiscoveryOptions({
      configuredArgs: [],
      linkedRoot,
      isolated: { orcaSkillsFolder: '/orca/bot-orca-skills/a', settings: '{"x":1}' }
    })
    expect(options.settingSources).toEqual(['project', 'local'])
    expect(options.strictMcpConfig).toBe(true)
    expect(options.additionalDirectories).toEqual(['/bots/a', '/orca/bot-orca-skills/a'])
    expect(claudeDiscoveryArgs(options)).toEqual([
      '--settings',
      '{"x":1}',
      '--add-dir',
      '/bots/a',
      '--add-dir',
      '/orca/bot-orca-skills/a',
      '--setting-sources=project,local',
      '--strict-mcp-config'
    ])
  })
})
