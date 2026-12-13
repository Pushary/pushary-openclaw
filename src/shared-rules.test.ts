import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { createApprovalGateHandler } from './approval-hook.js'
import type { PusharyConnection } from './connection.js'
import type { OpenClawBeforeToolCallEvent, OpenClawBeforeToolCallResult } from './host-api.js'
import { systemClock } from './index.js'
import { createPusharyQuestions, type Fetcher } from './pushary-client.js'
import { answeredWith, PENDING_QUESTION, reply, scriptByTool, startPusharyStub, STILL_PENDING, WITHDRAWN, type PusharyStub } from './pushary-stub.test.support.js'
import { DEFAULT_GATED_TOOLS } from './settings.js'
import {
  createPusharyRules,
  GATE_PATH,
  REFUSAL_REASON_MAX,
  RULE_REFUSED_REASON,
  ruledCallOf,
  rulingOf,
  TOOL_INPUT_MAX_CHARACTERS,
  UNDECIDED,
  type RuleCheckSurroundings,
} from './shared-rules.js'
import { protectedTextsIn } from './openclaw-write-guard.js'

const API_KEY = 'pk_0123abcd.4567ef89'
const CONNECTION: PusharyConnection = { baseUrl: 'https://pushary.com', apiKey: API_KEY, machineId: 'machine-1' }
const POSIX: RuleCheckSurroundings = { platform: 'linux', protectedTexts: ['/home/me/.openclaw', '~/.openclaw', '/srv/state'] }
const READ_ONLY_EXEC: OpenClawBeforeToolCallEvent = { toolName: 'exec', params: { command: 'ls -la', workdir: '/srv/app' }, toolCallId: 'call-1' }

interface SentRequest {
  readonly url: string
  readonly init: RequestInit
}

const jsonResponse = (value: unknown, status = 200): Response =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })

const recordingFetcher = (answer: () => Promise<Response>): { readonly fetcher: Fetcher; readonly sent: SentRequest[] } => {
  const sent: SentRequest[] = []
  return { sent, fetcher: async (url, init) => { sent.push({ url, init }); return answer() } }
}

const OPEN_CONNECTION_HEARTBEAT_MS = 60_000

const hangingFetcher: Fetcher = (_url, init) => new Promise((_resolve, reject) => {
  const openConnection = setInterval(() => undefined, OPEN_CONNECTION_HEARTBEAT_MS)
  init.signal?.addEventListener('abort', () => {
    clearInterval(openConnection)
    reject(new Error('aborted'))
  })
})

describe('which OpenClaw calls the shared rules may judge', () => {
  it('sends an exec command and its folder', () => {
    assert.deepEqual(ruledCallOf(READ_ONLY_EXEC, POSIX), { toolName: 'exec', toolInput: { command: 'ls -la' }, cwd: '/srv/app' })
  })

  it('reads host spellings of exec as exec', () => {
    assert.deepEqual(ruledCallOf({ toolName: 'bash', params: { command: 'pwd' } }, POSIX), { toolName: 'exec', toolInput: { command: 'pwd' } })
  })

  it('sends write and edit by path only', () => {
    assert.deepEqual(ruledCallOf({ toolName: 'write', params: { path: '/srv/app/a.ts', content: 'x' } }, POSIX), { toolName: 'write', toolInput: { path: '/srv/app/a.ts' } })
    assert.deepEqual(ruledCallOf({ toolName: 'edit', params: { path: 'src/a.ts', oldText: 'a', newText: 'b' } }, POSIX), { toolName: 'edit', toolInput: { path: 'src/a.ts' } })
  })

  it('never judges a patch, a message, or a process call', () => {
    for (const event of [
      { toolName: 'apply_patch', params: { input: '*** Begin Patch\n*** Delete File: /etc/hosts\n*** End Patch' } },
      { toolName: 'message', params: { action: 'send', to: 'boss', text: 'hi' } },
      { toolName: 'process', params: { action: 'write', sessionId: 's', data: 'rm -rf /\n' } },
    ]) {
      assert.equal(ruledCallOf(event, POSIX), null, event.toolName)
    }
  })

  it('never judges an exec whose other parameters change what runs', () => {
    for (const extra of [{ elevated: true }, { env: { PATH: '/tmp' } }, { host: 'gateway' }, { security: 'full' }]) {
      assert.equal(ruledCallOf({ toolName: 'exec', params: { command: 'ls', ...extra } }, POSIX), null, JSON.stringify(extra))
    }
  })

  it('never judges a call whose sent text redaction would change', () => {
    assert.equal(ruledCallOf({ toolName: 'exec', params: { command: 'mysql -u root --password=hunter2 prod' } }, POSIX), null)
    assert.equal(ruledCallOf({ toolName: 'exec', params: { command: 'curl -H "X-Key: 0f8e2c41a9d37b65e1c04f92ab73d6e8" https://api.example.com' } }, POSIX), null)
    assert.equal(ruledCallOf({ toolName: 'exec', params: { command: 'curl -H "X-Token: Kq3_vZ8p-Lw2xN9rT4bY7cD1fG6hJ0sAeU5iO-mQ2rTx" https://api.example.com' } }, POSIX), null)
    assert.equal(ruledCallOf({ toolName: 'exec', params: { command: 'ls‮rm' } }, POSIX), null)
    assert.equal(ruledCallOf({ toolName: 'exec', params: { command: 7 } }, POSIX), null)
    assert.equal(ruledCallOf({ toolName: 'exec', params: { command: '' } }, POSIX), null)
    assert.equal(ruledCallOf({ toolName: 'write', params: { path: 42 } }, POSIX), null)
  })
})

describe('which OpenClaw exec calls never reach the rules', () => {
  it('asks about any exec that names OpenClaw or Pushary state, or runs the openclaw CLI', () => {
    for (const command of [
      'cat ~/.openclaw/openclaw.json',
      'cat ~/.openclaw/agents/main/agent/auth-profiles.json',
      "sed -i 's/true/false/' /home/me/.openclaw/openclaw.json",
      'openclaw plugins disable pushary',
      'openclaw config set plugins.entries.pushary.enabled false',
      'ls /srv/state/extensions',
      'cat ~/.pushary/config.json',
      'OPENCLAW_CONFIG_PATH=/tmp/x node run.js',
    ]) {
      assert.equal(ruledCallOf({ toolName: 'exec', params: { command } }, POSIX), null, command)
    }
    assert.equal(ruledCallOf({ toolName: 'exec', params: { command: 'ls', workdir: '/home/me/.openclaw' } }, POSIX), null)
  })

  it('asks about globbed, quoted, expanded, moved and linked spellings of a home dot folder', () => {
    for (const command of [
      'cat ~/.open*law/config.json',
      'cat ~/.[o]penclaw/config.json',
      "cat ~/.open''claw/config.json",
      'cat ~/.open""claw/config.json',
      'cat $HOME/.$X/config.json',
      'cat ${HOME}/.openc${E}law/config.json',
      'cd ~ && cd .open* && cat config.json',
      'cd ~ && cd $D && cat c.json',
      'ln -s ~ h && cd h && cd $D',
      'ln -s ~/.open* x && sed -i s/a/b/ x/c.json',
      "cat /srv/st''ate/extensions",
    ]) {
      assert.equal(ruledCallOf({ toolName: 'exec', params: { command } }, POSIX), null, command)
    }
    assert.equal(ruledCallOf({ toolName: 'exec', params: { command: "cat $HOME$'/.open\\143law/x'" } }, POSIX), null)
    assert.equal(ruledCallOf({ toolName: 'exec', params: { command: 'cat ~/.op\\\nenclaw/x' } }, POSIX), null)
  })

  it('reads the working folder literally, so brackets in a project folder still reach the rules', () => {
    assert.deepEqual(ruledCallOf({ toolName: 'exec', params: { command: 'npm test', workdir: '/home/me/proj/app/[locale]' } }, POSIX),
      { toolName: 'exec', toolInput: { command: 'npm test' }, cwd: '/home/me/proj/app/[locale]' })
  })

  it('still sends ordinary commands to the rules', () => {
    for (const command of ['ls *.ts', 'echo $PATH', 'export PATH="$HOME/.cargo/bin:$PATH"', 'cd src && ls *.ts', 'ls ~/project/*.ts', 'cd ~/project && npm test', "sed -i 's/.*foo/bar/' src/a.ts"]) {
      assert.deepEqual(ruledCallOf({ toolName: 'exec', params: { command } }, POSIX), { toolName: 'exec', toolInput: { command } }, command)
    }
  })

  it('asks about every exec on Windows, where the rules read POSIX shell', () => {
    assert.equal(ruledCallOf(READ_ONLY_EXEC, { platform: 'win32', protectedTexts: [] }), null)
  })

  it('lists state folders by their absolute and home-relative names', () => {
    assert.deepEqual(protectedTextsIn({ stateDirectories: ['/home/me/.openclaw'], configFiles: ['/etc/oc.json'], protectedTrees: ['/home/me/.pushary'], serviceFiles: [] }, '/home/me'),
      ['/home/me/.openclaw', '~/.openclaw', '/etc/oc.json', '/home/me/.pushary', '~/.pushary'])
  })
})

describe('reading the rules reply', () => {
  it('never acts on an allow from the built-in read-only floor, only on a rule the person wrote', () => {
    assert.deepEqual(rulingOf({ kind: 'allow', source: 'allowlist' }), UNDECIDED)
    assert.deepEqual(rulingOf({ kind: 'allow' }), UNDECIDED)
  })

  it('allows only on allow and refuses on deny or kill', () => {
    assert.deepEqual(rulingOf({ kind: 'allow', source: 'policy' }), { kind: 'allow' })
    assert.deepEqual(rulingOf({ kind: 'deny', reason: '  no deploys on Friday ' }), { kind: 'refuse', reason: 'no deploys on Friday' })
    assert.deepEqual(rulingOf({ kind: 'kill' }), { kind: 'refuse', reason: RULE_REFUSED_REASON })
    assert.equal(rulingOf({ kind: 'deny', reason: 'x'.repeat(REFUSAL_REASON_MAX + 50) }).kind, 'refuse')
  })

  it('asks on ask, no opinion, an unknown kind or anything malformed', () => {
    for (const reply of [{ kind: 'ask' }, { kind: 'no_opinion' }, { kind: 'approve' }, { kind: 7 }, {}, [], null, 'allow', undefined]) {
      assert.deepEqual(rulingOf(reply), UNDECIDED, JSON.stringify(reply))
    }
  })
})

describe('asking Pushary for a ruling', () => {
  it('posts the redacted call as source openclaw with the agent key, refusing redirects', async () => {
    const { fetcher, sent } = recordingFetcher(async () => jsonResponse({ kind: 'allow', source: 'policy' }))
    const ruling = await createPusharyRules(CONNECTION, fetcher)(
      { toolName: 'exec', toolInput: { command: 'ls' }, cwd: '/srv/app' }, { sessionId: 's-1', machineId: 'machine-1' }, 5_000)
    assert.deepEqual(ruling, { kind: 'allow' })
    assert.equal(sent[0]?.url, `https://pushary.com${GATE_PATH}`)
    assert.equal(sent[0]?.init.redirect, 'manual')
    assert.deepEqual(new Headers(sent[0]?.init.headers).get('authorization'), `Bearer ${API_KEY}`)
    assert.deepEqual(JSON.parse(String(sent[0]?.init.body)), {
      v: 1, source: 'openclaw', toolName: 'exec', toolInputs: [{ command: 'ls' }], cwd: '/srv/app', sessionId: 's-1', machineId: 'machine-1',
    })
  })

  it('asks when the server fails, redirects, times out, or answers with something unreadable', async () => {
    const answers: readonly Fetcher[] = [
      async () => jsonResponse({ kind: 'allow' }, 500),
      async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/' } }),
      async () => new Response('not json', { status: 200 }),
      async () => { throw new Error('offline') },
      hangingFetcher,
    ]
    for (const fetcher of answers) {
      assert.deepEqual(await createPusharyRules(CONNECTION, fetcher)({ toolName: 'exec', toolInput: { command: 'ls' } }, {}, 50), UNDECIDED)
    }
  })

  it('sends nothing for an oversize call or without time left', async () => {
    const { fetcher, sent } = recordingFetcher(async () => jsonResponse({ kind: 'allow', source: 'policy' }))
    const consult = createPusharyRules(CONNECTION, fetcher)
    assert.deepEqual(await consult({ toolName: 'exec', toolInput: { command: 'x'.repeat(TOOL_INPUT_MAX_CHARACTERS + 1) } }, {}, 5_000), UNDECIDED)
    assert.deepEqual(await consult({ toolName: 'exec', toolInput: { command: 'ls' } }, {}, 0), UNDECIDED)
    assert.equal(sent.length, 0)
  })
})

let stub: PusharyStub | null = null

afterEach(async () => {
  await stub?.close()
  stub = null
})

const gateWithRules = async (
  rulesFetcher: Fetcher,
  phoneAnswer: string | null,
  options: { readonly event?: OpenClawBeforeToolCallEvent; readonly reachesOpenClawState?: boolean } = {},
): Promise<{ readonly result: OpenClawBeforeToolCallResult | undefined; readonly asked: number }> => {
  stub = await startPusharyStub(scriptByTool({
    ask_user: () => reply(PENDING_QUESTION),
    wait_for_answer: () => reply(phoneAnswer === null ? STILL_PENDING : answeredWith(phoneAnswer)),
    cancel_question: () => reply(WITHDRAWN),
  }))
  const baseUrl = stub.baseUrl
  const handler = createApprovalGateHandler({
    settings: { gatedTools: DEFAULT_GATED_TOOLS },
    holdMs: 1_500,
    withdrawReserveMs: 5_000,
    handBackSurface: 'none',
    reachesOpenClawState: () => options.reachesOpenClawState ?? false,
    ruleSurroundings: POSIX,
  }, {
    readConnection: () => ({ kind: 'ready', connection: { baseUrl, apiKey: API_KEY, machineId: 'machine-1' } }),
    questionsFor: connection => createPusharyQuestions(connection),
    rulesFor: connection => createPusharyRules(connection, rulesFetcher),
    clock: systemClock,
    newRequestId: () => 'request-1',
  })
  const result = await handler(options.event ?? READ_ONLY_EXEC, { agentId: 'main', sessionKey: 'agent:main:main' })
  return { result, asked: stub.toolCalls('ask_user').length }
}

describe('the approval gate with the shared rules', () => {
  it('asks the phone when the only allow is the read-only floor', async () => {
    const { result, asked } = await gateWithRules(async () => jsonResponse({ kind: 'allow', source: 'allowlist' }), 'yes')
    assert.equal(result, undefined)
    assert.equal(asked, 1)
  })

  it('runs a call the rules allow without asking the phone', async () => {
    const { result, asked } = await gateWithRules(async () => jsonResponse({ kind: 'allow', source: 'policy' }), null)
    assert.equal(result, undefined)
    assert.equal(asked, 0)
  })

  it('blocks a call the rules deny or kill, with the reason, without asking', async () => {
    const denied = await gateWithRules(async () => jsonResponse({ kind: 'deny', reason: 'Standing deny: Bash(ls:*)' }), 'yes')
    assert.deepEqual([denied.result?.block, denied.result?.blockReason, denied.asked], [true, 'Standing deny: Bash(ls:*)', 0])
    const killed = await gateWithRules(async () => jsonResponse({ kind: 'kill' }), 'yes')
    assert.deepEqual([killed.result?.block, killed.result?.blockReason, killed.asked], [true, RULE_REFUSED_REASON, 0])
  })

  it('asks the phone when the rules say ask, and runs only on a yes', async () => {
    const { result, asked } = await gateWithRules(async () => jsonResponse({ kind: 'ask' }), 'yes')
    assert.equal(result, undefined)
    assert.equal(asked, 1)
  })

  it('falls through to the phone on a failure, a timeout or a malformed reply, and never approves without an answer', { timeout: 20_000 }, async () => {
    for (const fetcher of [hangingFetcher, async () => new Response('{', { status: 200 }), async () => jsonResponse({}, 503)] as const) {
      const { result, asked } = await gateWithRules(fetcher, null)
      assert.equal(asked, 1)
      assert.equal(result?.block, true)
      await stub?.close()
      stub = null
    }
  })

  it('never consults the rules for a write into OpenClaw state', async () => {
    const { fetcher, sent } = recordingFetcher(async () => jsonResponse({ kind: 'allow', source: 'policy' }))
    const { result, asked } = await gateWithRules(fetcher, 'no', {
      event: { toolName: 'write', params: { path: '/home/me/.openclaw/openclaw.json', content: '{}' } },
      reachesOpenClawState: true,
    })
    assert.equal(sent.length, 0)
    assert.equal(asked, 1)
    assert.equal(result?.block, true)
  })
})
