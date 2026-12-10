import { SHARE_BY_BOT } from '../../../../shared/bots/bot-share-rpc-methods'
// bots.tools.setIsolatedAgentConfig: whether a bot's Claude sessions skip the host user's own
// Claude config (user skills, plugins, MCP servers). Owner-only, as bots.tools.setHostMcpServers:
// any agent's `orca` CLI is refused, so a bot never changes what it inherits from its host.
import { BotToolsSetIsolatedAgentConfig } from '../../../../shared/rpc-contract/bots-tools-params'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { botHomeFolder } from '../../../bots/bot-home'
import { advanceBotToolsEpoch } from '../../../bots/bot-tools-revision'
import { retireAtRestCommandContext } from '../../../native-chat/agent-session-wire/options/at-rest-command-context'
import { defineMethod, InvalidArgumentError } from '../core'
import { isAgentRpcCaller } from '../callers/rpc-caller-identity'
import { targetBot } from './bots-tools-target'

export const BOT_TOOLS_ISOLATION_METHODS = [
  defineMethod({
    name: 'bots.tools.setIsolatedAgentConfig',
    permission: 'workspace',
    share: SHARE_BY_BOT,
    params: BotToolsSetIsolatedAgentConfig,
    handler: async (params, context) => {
      if (!context.caller || isAgentRpcCaller(context.caller)) {
        throw new InvalidArgumentError('Change what a bot inherits in Orca.')
      }
      let changed = false
      const bot = await context.runtime.bots.update(targetBot(params, context).id, (current) => {
        changed = (current.isolatedAgentConfig === true) !== params.enabled
        return { isolatedAgentConfig: params.enabled ? true : undefined }
      })
      if (changed) {
        // Running chats relaunch on their next turn; resting `/` menus reread what loads.
        advanceBotToolsEpoch(botHomeFolder(bot))
        retireAtRestCommandContext(folderWorkspaceKey(bot.folderWorkspaceId))
      }
      return { isolatedAgentConfig: bot.isolatedAgentConfig === true }
    }
  })
]
