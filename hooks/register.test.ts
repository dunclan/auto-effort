import { expect, test } from 'claude-code/testing'

import { fitting } from './judge'

type Seen = { effort?: unknown }

const SET = { options: { server: 'http://localhost:8080/', model: 'judge-model' } }
const APP: Record<string, string | undefined> = { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }
let ENV = APP
let lines: string[] = []
let fetched = 0

/** One request of the person, on a session set to `own`, while the local server answers `word`. Gives what went out to the model. */
async function sent($: any, on: any, word: string, own: string, over: { origin?: string; agentId?: string; status?: string; text?: string; fails?: boolean } = {}): Promise<Seen[]> {
  const seen: Seen[] = []
  on('command.register', () => ({ value: { command: 'auto-effort' } }))
  on('env.get', (_: unknown, e: any) => ({ value: ENV[e.name] }))
  on('ui.log', (_: unknown, e: any) => {
    lines.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('http.fetch', (_: unknown, e: any) => {
    fetched += 1
    if (over.fails) throw new Error('down')
    const body = e.url.endsWith('/v1/models') ? { data: [{ id: 'judge-model', status: { value: over.status ?? 'loaded' } }] } : { choices: [{ message: { content: word } }] }
    return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify(body) } }
  })
  on('turn.step', async function* (_: unknown, e: any) {
    seen.push({ effort: e.effort })
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.prompt.submit({ text: over.text ?? 'do a thing', wait: false, origin: { kind: over.origin ?? 'sdk' } })
  for (const index of [0, 1]) {
    const step = $.turn.step({ turnId: 't', index, model: 'claude-opus-5-6', effort: own, messageCount: 1, ...(over.agentId ? { agentId: over.agentId } : {}) })
    for await (const _ of step) void _
  }
  return seen
}

test('the effort never falls under the default and never rises over the person’s, but for a hard request on a low setting', () => {
  const table = [['light', 'max', 'medium'], ['common', 'max', 'high'], ['hard', 'max', 'max'], ['light', 'medium', 'medium'], ['common', 'medium', 'medium'], ['hard', 'medium', 'high'], ['light', 'low', 'low'], ['common', 'xhigh', 'high'], ['hard', 'xhigh', 'xhigh']] as const
  for (const [level, own, wanted] of table) expect(fitting(level, own)).toBe(wanted)
})
test('a light request goes out on medium, for all its steps', SET, async ($, on) => { expect(await sent($, on, 'LEVE', 'max')).toEqual([{ effort: 'medium' }, { effort: 'medium' }]) })
test('a common one goes out on high', SET, async ($, on) => { expect((await sent($, on, 'COMUM', 'max'))[0]).toEqual({ effort: 'high' }) })
test('a hard one keeps what the person chose', SET, async ($, on) => { expect((await sent($, on, 'DIFICIL', 'max'))[0]).toEqual({ effort: 'max' }) })
test('a server that is down changes nothing', SET, async ($, on) => { expect((await sent($, on, 'LEVE', 'max', { fails: true }))[0]).toEqual({ effort: 'max' }) })
test('nothing is asked while another model stands on the card', SET, async ($, on) => { expect((await sent($, on, 'LEVE', 'max', { status: 'unloaded' }))[0]).toEqual({ effort: 'max' }) })
test('an answer that is no level changes nothing', SET, async ($, on) => { expect((await sent($, on, 'no idea', 'max'))[0]).toEqual({ effort: 'max' }) })
test('a notice of the app is not judged', SET, async ($, on) => { expect((await sent($, on, 'LEVE', 'max', { origin: 'task-notification' }))[0]).toEqual({ effort: 'max' }) })
test('a subagent is left alone', SET, async ($, on) => { expect((await sent($, on, 'LEVE', 'max', { agentId: 'a1' }))[0]).toEqual({ effort: 'max' }) })
test('asked for care, it does not go down', SET, async ($, on) => { expect((await sent($, on, 'LEVE', 'max', { text: 'think carefully and tell me' }))[0]).toEqual({ effort: 'max' }) })

/** Several prompts one after the other in one session, each with the word the judge gives and whether it falls into the turn that runs. Gives the effort after each. */
async function line($: any, on: any, own: string, prompts: { text: string; word: string; origin?: string; midway?: boolean }[]): Promise<unknown[]> {
  let word = '', turn = 0
  const seen: unknown[] = []
  on('command.register', () => ({ value: { command: 'auto-effort' } }))
  on('env.get', (_: unknown, e: any) => ({ value: ENV[e.name] }))
  on('ui.log', (_: unknown, e: any) => {
    lines.push(e.text)
    return { value: undefined }
  })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('http.fetch', (_: unknown, e: any) => ({ value: { status: 200, ok: true, headers: {}, text: JSON.stringify(e.url.endsWith('/v1/models') ? { data: [{ id: 'judge-model', status: { value: 'loaded' } }] } : { choices: [{ message: { content: word } }] }) } }))
  on('turn.step', async function* (_: unknown, e: any) {
    seen.push(e.effort)
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] }
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  for (const one of prompts) {
    word = one.word
    if (!one.midway) turn += 1
    await $.prompt.submit({ text: one.text, wait: false, origin: { kind: one.origin ?? 'sdk' }, ...(one.midway ? { turnId: `t${turn}` } : {}) })
    for await (const _ of $.turn.step({ turnId: `t${turn}`, index: one.midway ? 1 : 0, model: 'claude-opus-5-6', effort: own, messageCount: 1 })) void _
  }
  return seen
}

test('a light word put in while a hard job runs does not bring it down', SET, async ($, on) => {
  expect(await line($, on, 'max', [{ text: 'rewrite the sync', word: 'DIFICIL' }, { text: 'turn the lamp on, please', word: 'LEVE', midway: true }])).toEqual(['max', 'max'])
})
test('a hard word put in while a light job runs raises it', SET, async ($, on) => {
  expect(await line($, on, 'max', [{ text: 'what time is it', word: 'LEVE' }, { text: 'and rewrite the parser', word: 'DIFICIL', midway: true }])).toEqual(['medium', 'max'])
})
test('a job nobody graded stays as the person set it, whatever is put in', SET, async ($, on) => {
  expect(await line($, on, 'max', [{ text: 'do it', word: '?' }, { text: 'thanks', word: 'LEVE', midway: true }])).toEqual(['max', 'max'])
})
test('a notice after a light request goes out as the person set it', SET, async ($, on) => {
  expect(await line($, on, 'max', [{ text: 'thanks', word: 'LEVE' }, { text: 'the task ended', word: 'LEVE', origin: 'task-notification' }])).toEqual(['medium', 'max'])
})
test('a notice that falls into running work changes nothing', SET, async ($, on) => {
  expect(await line($, on, 'max', [{ text: 'tidy this up', word: 'COMUM' }, { text: 'the task ended', word: 'LEVE', origin: 'task-notification', midway: true }])).toEqual(['high', 'high'])
})
test('what did not come out right is done again with all the care', SET, async ($, on) => {
  const said = ['it didn’t work', 'that is wrong', 'still broken', 'do it again', 'não funcionou', 'deu errado', 'de novo']
  expect(await line($, on, 'max', said.map(text => ({ text, word: 'LEVE' })))).toEqual(said.map(() => 'max'))
})

test('thanks and plain words are no complaint', SET, async ($, on) => {
  const said = ['thank you!', 'it works', 'it opened, great', 'obrigado!', 'funcionou']
  expect(await line($, on, 'max', said.map(text => ({ text, word: 'LEVE' })))).toEqual(said.map(() => 'medium'))
})

test('each request leaves one line in the conversation, with the effort it went out on', SET, async ($, on) => {
  lines = []
  await line($, on, 'max', [{ text: 'what time is it', word: 'LEVE' }, { text: 'fix the date', word: 'COMUM' }, { text: 'rewrite the parser', word: 'DIFICIL' }])
  expect(lines).toEqual(['Effort medium for this request (light), instead of max.', 'Effort high for this request (common), instead of max.', 'Effort max for this request (hard).'])
})
test('a word put in while work goes on leaves a line only where it raised the effort', SET, async ($, on) => {
  lines = []
  await line($, on, 'max', [{ text: 'tidy this up', word: 'COMUM' }, { text: 'thanks', word: 'LEVE', midway: true }, { text: 'and rewrite the parser', word: 'DIFICIL', midway: true }])
  expect(lines).toEqual(['Effort high for this request (common), instead of max.', 'Effort max for this request (hard).'])
})
test('a program that uses Claude by itself is neither judged nor changed', SET, async ($, on) => {
  ENV = { CLAUDE_CODE_ENTRYPOINT: 'sdk-ts' }; fetched = 0; lines = []
  const seen = await sent($, on, 'LEVE', 'max')
  ENV = APP
  expect([seen[0], fetched, lines]).toEqual([{ effort: 'max' }, 0, []])
})
test('nor is one that a session of the app started', SET, async ($, on) => {
  ENV = { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop', CLAUDECODE: '1' }; fetched = 0
  const seen = await sent($, on, 'LEVE', 'max')
  ENV = APP
  expect([seen[0], fetched]).toEqual([{ effort: 'max' }, 0])
})
test('what is typed at a terminal or on the phone is judged wherever the session came from', SET, async ($, on) => {
  ENV = {}
  const seen = await line($, on, 'max', [{ text: 'what time is it', word: 'LEVE', origin: 'composer' }, { text: 'and the day?', word: 'LEVE', origin: 'bridge' }])
  ENV = APP
  expect(seen).toEqual(['medium', 'medium'])
})

test('with no server set, nothing is asked and nothing changes', async ($, on) => {
  fetched = 0
  expect([(await sent($, on, 'LEVE', 'max'))[0], fetched]).toEqual([{ effort: 'max' }, 0])
})
test('the line can be read in Portuguese', { options: { ...SET.options, language: 'pt' } }, async ($, on) => {
  lines = []
  await line($, on, 'max', [{ text: 'what time is it', word: 'LEVE' }])
  expect(lines).toEqual(['Esforço médio neste pedido (leve), no lugar do máximo.'])
})
