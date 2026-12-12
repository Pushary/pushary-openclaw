import type { PusharyConnection } from './connection.js'
import { isRecord } from './json-record.js'
import type { OpenClawBeforeToolCallEvent } from './host-api.js'
import { EDIT_TOOL, WRITE_TOOL } from './protected-writes.js'
import { literalTextNamesProtectedState, shellTextNamesProtectedState } from './home-dot-directory-spelling.js'
import type { Fetcher } from './pushary-client.js'
import { redactSecretsDeep } from './redaction.js'
import { EXEC_TOOL, hostToolId } from './settings.js'
import { withHiddenCharactersShown } from './visible-text.js'

export const GATE_PATH = '/api/agent/gate'
export const GATE_WIRE_VERSION = 1
export const GATE_SOURCE = 'openclaw'
export const CONSULT_TIMEOUT_MS = 5_000
export const TOOL_INPUT_MAX_CHARACTERS = 32_000
export const REFUSAL_REASON_MAX = 2_000
export const RULE_REFUSED_REASON = "Pushary's rules refuse this call. Do not retry it or work around it; ask the user what to do instead."

const COMMAND_PARAMETER = 'command'
const WORKDIR_PARAMETER = 'workdir'
const PATH_PARAMETER = 'path'
const ALLOW_KIND = 'allow'
export const WRITTEN_RULE_SOURCE = 'policy'
const WINDOWS_PLATFORM = 'win32'
export const OPENCLAW_PROTECTED_MARKERS: readonly string[] = ['openclaw', 'pushary']
const REFUSAL_KINDS: ReadonlySet<string> = new Set(['deny', 'kill'])

const EXEC_PARAMETERS_THAT_DO_NOT_CHANGE_WHAT_RUNS: ReadonlySet<string> = new Set([
  COMMAND_PARAMETER, WORKDIR_PARAMETER, 'timeout', 'yieldMs', 'background', 'pty',
])

const FILE_TOOLS_RULED_BY_PATH: ReadonlySet<string> = new Set([WRITE_TOOL, EDIT_TOOL])

export interface RuledCall {
  readonly toolName: string
  readonly toolInput: Readonly<Record<string, string>>
  readonly cwd?: string
}

export interface RuledCallScope {
  readonly sessionId?: string
  readonly machineId?: string
}

export interface RuleCheckSurroundings {
  readonly platform: string
  readonly protectedTexts: readonly string[]
}

export type RulesRuling =
  | { readonly kind: 'allow' }
  | { readonly kind: 'refuse'; readonly reason: string }
  | { readonly kind: 'ask' }

export type ConsultRules = (call: RuledCall, scope: RuledCallScope, timeoutMs: number) => Promise<RulesRuling>

export const UNDECIDED: RulesRuling = { kind: 'ask' }

const unchangedByRedaction = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && redactSecretsDeep(value) === value && withHiddenCharactersShown(value) === value

const protectedTextsOf = (surroundings: RuleCheckSurroundings): readonly string[] =>
  [...OPENCLAW_PROTECTED_MARKERS, ...surroundings.protectedTexts]

const isRulableExecCommand = (value: unknown, surroundings: RuleCheckSurroundings): value is string =>
  unchangedByRedaction(value) && !shellTextNamesProtectedState(value, protectedTextsOf(surroundings))

const isRulableExecFolder = (value: unknown, surroundings: RuleCheckSurroundings): value is string =>
  unchangedByRedaction(value) && !literalTextNamesProtectedState(value, protectedTextsOf(surroundings))

const execCallOf = (params: Readonly<Record<string, unknown>>, surroundings: RuleCheckSurroundings): RuledCall | null => {
  if (surroundings.platform === WINDOWS_PLATFORM) return null
  if (!Object.keys(params).every(key => EXEC_PARAMETERS_THAT_DO_NOT_CHANGE_WHAT_RUNS.has(key))) return null
  const command = params[COMMAND_PARAMETER]
  if (!isRulableExecCommand(command, surroundings)) return null
  const workdir = params[WORKDIR_PARAMETER]
  if (workdir === undefined) return { toolName: EXEC_TOOL, toolInput: { command } }
  return isRulableExecFolder(workdir, surroundings) ? { toolName: EXEC_TOOL, toolInput: { command }, cwd: workdir } : null
}

const fileCallOf = (toolId: string, params: Readonly<Record<string, unknown>>): RuledCall | null => {
  const path = params[PATH_PARAMETER]
  return unchangedByRedaction(path) ? { toolName: toolId, toolInput: { path } } : null
}

export const ruledCallOf = (event: OpenClawBeforeToolCallEvent, surroundings: RuleCheckSurroundings): RuledCall | null => {
  const toolId = hostToolId(event.toolName)
  if (toolId === EXEC_TOOL) return execCallOf(event.params, surroundings)
  return FILE_TOOLS_RULED_BY_PATH.has(toolId) ? fileCallOf(toolId, event.params) : null
}

export const isSmallEnoughToSend = (call: RuledCall): boolean =>
  Object.values(call.toolInput).reduce((total, value) => total + value.length, 0) + (call.cwd?.length ?? 0) <= TOOL_INPUT_MAX_CHARACTERS

export const gateRequestBodyOf = (call: RuledCall, scope: RuledCallScope): Readonly<Record<string, unknown>> => ({
  v: GATE_WIRE_VERSION,
  source: GATE_SOURCE,
  toolName: call.toolName,
  toolInputs: [{ ...call.toolInput }],
  ...(call.cwd === undefined ? {} : { cwd: call.cwd }),
  ...(scope.sessionId === undefined ? {} : { sessionId: scope.sessionId }),
  ...(scope.machineId === undefined ? {} : { machineId: scope.machineId }),
})

const refusalReasonOf = (reply: Readonly<Record<string, unknown>>): string => {
  const reason = reply.reason
  return typeof reason === 'string' && reason.trim().length > 0 ? reason.trim().slice(0, REFUSAL_REASON_MAX) : RULE_REFUSED_REASON
}

export const rulingOf = (reply: unknown): RulesRuling => {
  if (!isRecord(reply) || typeof reply.kind !== 'string') return UNDECIDED
  if (reply.kind === ALLOW_KIND) return reply.source === WRITTEN_RULE_SOURCE ? { kind: 'allow' } : UNDECIDED
  return REFUSAL_KINDS.has(reply.kind) ? { kind: 'refuse', reason: refusalReasonOf(reply) } : UNDECIDED
}

const parsedReplyOf = async (response: Response): Promise<unknown> => {
  try {
    return JSON.parse(await response.text())
  } catch {
    return null
  }
}

export const createPusharyRules = (connection: PusharyConnection, fetcher: Fetcher = fetch): ConsultRules =>
  async (call, scope, timeoutMs) => {
    if (timeoutMs <= 0 || !isSmallEnoughToSend(call)) return UNDECIDED
    try {
      const response = await fetcher(`${connection.baseUrl}${GATE_PATH}`, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${connection.apiKey}` },
        body: JSON.stringify(gateRequestBodyOf(call, scope)),
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!response.ok) return UNDECIDED
      return rulingOf(await parsedReplyOf(response))
    } catch {
      return UNDECIDED
    }
  }
