// An isolated bot's agy runs on a home of its own (`--gemini-dir`), so the host's ~/.gemini rules,
// skills and settings stay out; only Orca's skills are linked in, where each chat's slot reads them.
// agy's login is in the OS keyring, which every home shares; where it is a file, the existing
// login copy serves the home.
import { join } from 'node:path'
import { ANTIGRAVITY_ACP_HOME } from '../../shared/agent-session/lifecycle/provider-handles/antigravity-session-origin'
import { copyAgyLoginIntoAppDataDir } from './agy-login-copy'
import { antigravityUserHome, linkAntigravityFolder } from './antigravity-chat-user-skills'

const ISOLATED_HOME_FLAG = '--gemini-dir'

export async function antigravityIsolatedArgs(input: {
  configDir: string
  skillsFolders: readonly string[]
}): Promise<string[]> {
  const appData = join(input.configDir, ANTIGRAVITY_ACP_HOME)
  const [orcaSkills] = input.skillsFolders
  if (orcaSkills) {
    await linkAntigravityFolder(join(appData, 'skills'), orcaSkills, process.platform).catch(
      (error: unknown) =>
        console.warn('[antigravity] Orca skills not linked into the bot home:', error)
    )
  }
  await copyAgyLoginIntoAppDataDir(appData, antigravityUserHome(process.env), true)
  return [ISOLATED_HOME_FLAG, input.configDir, '--app-data-dir', ANTIGRAVITY_ACP_HOME]
}

/** The home an isolated bot's launch arguments name, absent for any other launch. */
export function antigravityIsolatedHomeFromArgs(args: readonly string[]): string | undefined {
  const index = args.lastIndexOf(ISOLATED_HOME_FLAG)
  return index !== -1 ? args[index + 1] : undefined
}
