import { mkdir } from 'node:fs/promises'
import { overlayLaunchEnvironment } from '../../../shared/shell/launch/environment-overlay'
import type { StructuredAgentSessionLogger } from '../../native-chat/agent-session-wire/host/structured-agent-session-logger'
import type { PrepareNativeChatVisuals } from '../../native-chat/conversation-files/native-chat-visuals-delivery'
import { resolveProviderChildEnv } from '../../provider-process/provider-process-launch'
import type { AcpLaunchSpec } from './acp-launch-contract'
import type { AcpSkillRootsLaunch } from './acp-skill-roots'
import type { LinkedSkills, NativeChatSkillRoot } from '../../native-chat/native-chat-skill-roots'
import {
  isolatedAgentConfigFolder,
  linkIsolatedAgentsSkills,
  orcaBundledSkillNames
} from '../../bots/bot-isolated-orca-skills'
import { NATIVE_CHAT_VISUALS_SKILL_NAME } from '../../native-chat/conversation-files/native-chat-visuals-skill-location'

export type AcpLaunchVisualsDeps = {
  prepareVisuals?: PrepareNativeChatVisuals
  logger?: StructuredAgentSessionLogger
}

/** What the child will see: inherited values under the launch's, less the removed keys. */
export function childEnvironmentView(
  env: Readonly<Record<string, string>>,
  inherited: NodeJS.ProcessEnv,
  envToDelete: readonly string[]
): Record<string, string> {
  const resolved = resolveProviderChildEnv({ env, envToDelete }, inherited)
  const view: Record<string, string> = {}
  for (const [key, value] of Object.entries(resolved)) {
    if (value !== undefined) {
      view[key] = value
    }
  }
  return view
}

/** Loading failures leave the chat without visuals and its linked skills in its instructions. */
export async function loadAcpSkillRoots(
  spec: AcpLaunchSpec,
  deps: AcpLaunchVisualsDeps,
  input: {
    sessionId: string
    roots: readonly NativeChatSkillRoot[]
    /** Orca's visuals skill, when it is one of the roots. */
    visualsRoot: NativeChatSkillRoot | null
    version: string | null
    env: Readonly<Record<string, string>>
    envToDelete: readonly string[]
    inherited: NodeJS.ProcessEnv
  }
): Promise<AcpSkillRootsLaunch | null> {
  const { skillRoots } = spec
  if (!skillRoots || input.roots.length === 0) {
    return null
  }
  try {
    const launch = await skillRoots({
      roots: input.roots,
      version: input.version,
      env: childEnvironmentView(input.env, input.inherited, input.envToDelete)
    })
    if (input.visualsRoot && !launch?.loaded.includes(input.visualsRoot)) {
      deps.logger?.warn(`${spec.agent} cannot load the visuals skill; the chat has no visuals`, {
        scope: 'nativeChatVisuals.acp',
        sessionId: input.sessionId,
        version: input.version
      })
    }
    return launch
  } catch (error) {
    deps.logger?.warn(`${spec.agent} skill folders could not be prepared`, {
      scope: 'nativeChatVisuals.acp',
      sessionId: input.sessionId,
      error
    })
    return null
  }
}

/** The agent's own arguments; an isolated bot's skip the host user's config, and its skill roots
 *  load by --skill, since an isolated agent drops the --plugin-dir ones. */
export async function args(
  spec: AcpLaunchSpec,
  base: { fullAccess: boolean; additionalDirs?: readonly string[]; model: string | undefined },
  skill: AcpSkillRootsLaunch | null,
  linked: LinkedSkills,
  mcpServerNames: readonly string[]
): Promise<string[]> {
  if (!linked.isolated || !spec.isolatedArgs) {
    return spec.args({ ...base, pluginDirs: skill?.pluginDirs ?? [] })
  }
  const configDir = isolatedAgentConfigFolder(linked.isolated.orcaSkillsFolder)
  await mkdir(configDir, { recursive: true })
  return [
    ...spec.args({ ...base, pluginDirs: [] }),
    ...(await spec.isolatedArgs({
      configDir,
      skillsFolders: [
        await linkIsolatedAgentsSkills(linked.isolated.orcaSkillsFolder),
        ...(skill?.loaded ?? []).map((root) => root.skillsRoot)
      ],
      mcpServerNames
    }))
  ]
}

/** The launch environment with the skill roots' own variables, and an isolated bot's, laid over it. */
export async function env(
  spec: AcpLaunchSpec,
  linked: LinkedSkills,
  skill: AcpSkillRootsLaunch | null,
  base: { env: Readonly<Record<string, string>>; envToDelete: readonly string[] },
  inherited: NodeJS.ProcessEnv
): Promise<{ env: Record<string, string>; envToDelete: string[] }> {
  if (!linked.isolated || !spec.isolatedEnv) {
    return overlayLaunchEnvironment(base, process.platform, skill?.env)
  }
  const configDir = isolatedAgentConfigFolder(linked.isolated.orcaSkillsFolder)
  await mkdir(configDir, { recursive: true })
  const view = childEnvironmentView(base.env, inherited, base.envToDelete)
  await spec.prepareIsolatedConfig?.({ configDir, env: view })
  const isolated = spec.isolatedEnv({
    configDir,
    inlineConfig: skill?.env?.OPENCODE_CONFIG_CONTENT ?? view.OPENCODE_CONFIG_CONTENT,
    skillNames: [
      ...(await orcaBundledSkillNames()),
      NATIVE_CHAT_VISUALS_SKILL_NAME,
      ...linked.projects.flatMap((project) => project.skills.map((entry) => entry.name))
    ]
  })
  return overlayLaunchEnvironment(base, process.platform, skill?.env, isolated)
}
