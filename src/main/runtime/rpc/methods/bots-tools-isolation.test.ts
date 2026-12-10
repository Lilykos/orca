import { describe, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../shared/bot-types'
import { BotUpdate } from '../../../../shared/rpc-contract/bots-lifecycle-params'
import type { RpcContext } from '../core'
import { BOT_TOOLS_ISOLATION_METHODS } from './bots-tools-isolation'

const [setIsolatedAgentConfig] = BOT_TOOLS_ISOLATION_METHODS
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the method reads only id, folder, folderWorkspaceId and isolatedAgentConfig.
const BOT = { id: 'scout', folder: 'scout', folderWorkspaceId: 'w1' } as unknown as Bot

function contextFor(caller: RpcContext['caller']) {
  const update = vi.fn(async (_id: string, edit: (bot: Bot) => Partial<Bot>) => ({
    ...BOT,
    ...edit(BOT)
  }))
  const runtime = { bots: { assertEnabled: () => {}, list: () => [BOT], update } }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the method reads only runtime.bots and caller.
  return { update, context: { runtime, caller } as unknown as RpcContext }
}

describe('bots.tools.setIsolatedAgentConfig', () => {
  it('lets only a person change what a bot inherits, never an agent’s CLI', async () => {
    for (const caller of [
      { kind: 'local-cli' as const },
      { kind: 'paired-device' as const, deviceId: 'd', agent: true as const },
      undefined
    ]) {
      const { context, update } = contextFor(caller)
      await expect(
        setIsolatedAgentConfig!.handler({ botId: BOT.id, enabled: true }, context)
      ).rejects.toThrow('Change what a bot inherits in Orca.')
      expect(update).not.toHaveBeenCalled()
    }
    const { context } = contextFor({ kind: 'desktop' })
    await expect(
      setIsolatedAgentConfig!.handler({ botId: BOT.id, enabled: true }, context)
    ).resolves.toEqual({ isolatedAgentConfig: true })
  })

  it('is refused by bots.update, so a bot cannot set it on itself', () => {
    expect(
      BotUpdate.safeParse({ botId: BOT.id, updates: { isolatedAgentConfig: true } }).success
    ).toBe(false)
  })
})
