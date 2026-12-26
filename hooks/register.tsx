import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Counts, Effort, Gear, Level } from '../types'
import { fitting, higher, judged } from './judge'

const gear = atom({ plugin: 'auto-effort', key: 'gear' } as const, null)
const isOff = atom({ plugin: 'auto-effort', key: 'isOff' } as const, false)
const counts = atom({ plugin: 'auto-effort', key: 'counts' } as const, { light: 0, common: 0, hard: 0 })

const EN = {
  levels: { light: 'light', common: 'common', hard: 'hard' } as Record<Level, string>,
  efforts: { low: 'low', medium: 'medium', high: 'high', xhigh: 'xhigh', max: 'max' } as Record<Effort, string>,
  line: (sent: string, level: string, own?: string) => `Effort ${sent} for this request (${level})${own === undefined ? '' : `, instead of ${own}`}.`,
  on: 'Auto effort is on.', off: 'Auto effort is off.', turnOn: 'Turn on', turnOff: 'Turn off',
  unset: 'No server or model is set yet: fill them in under /config.',
  last: (level: string, sent: string, own: string) => ` Last request: ${level}, sent on ${sent}; yours is ${own}.`,
  counts: (n: Counts) => ` In this conversation: ${n.light} light, ${n.common} common, ${n.hard} hard.`,
}
const PT: typeof EN = {
  levels: { light: 'leve', common: 'comum', hard: 'difícil' },
  efforts: { low: 'baixo', medium: 'médio', high: 'alto', xhigh: 'extra', max: 'máximo' },
  line: (sent, level, own) => `Esforço ${sent} neste pedido (${level})${own === undefined ? '' : `, no lugar do ${own}`}.`,
  on: 'Esforço automático ligado.', off: 'Esforço automático desligado.', turnOn: 'Ligar', turnOff: 'Desligar',
  unset: 'Falta informar o servidor e o modelo, em /config.',
  last: (level, sent, own) => ` Último pedido: ${level}, saiu no ${sent}; o seu é ${own}.`,
  counts: n => ` Nesta conversa: leves ${n.light}, comuns ${n.common}, difíceis ${n.hard}.`,
}

/**
 * Whether a person wrote it. The app hands a prompt over the way a program does (`sdk`), and so do the programs that use Claude by themselves in the background.
 * Those are no conversation, and judging them would load the server for nothing: only the app's own sessions count, and none that a session started.
 */
async function isPerson($: EngineInterface, kind: string): Promise<boolean> {
  if (kind === 'composer' || kind === 'bridge') return true
  if (kind !== 'sdk') return false
  return /^claude-(?:desktop|vscode)/.test((await $.env.get('CLAUDE_CODE_ENTRYPOINT')) ?? '') && (await $.env.get('CLAUDECODE')) === undefined
}

export const register: Register = (on, options) => {
  const judge = { server: String(options.server ?? '').trim().replace(/\/+$/, ''), model: String(options.model ?? '').trim() }
  const isSet = judge.server !== '' && judge.model !== ''
  const words = options.language === 'pt' ? PT : EN
  const told = (now: Gear) => words.line(words.efforts[now.sent], words.levels[now.level], now.sent === now.own ? undefined : words.efforts[now.own])

  // What the request now going out was judged as. The question is asked while the prompt is on its way, and waited for at its first step alone.
  let asked: { found: Promise<Level | undefined>; isMidway: boolean } | undefined
  let level: Level | undefined

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'auto-effort', description: 'Effort set for each request: /auto-effort, /auto-effort on, /auto-effort off' })
    return next(e)
  })

  on('command.run', { command: 'auto-effort' }, async ($, e) => {
    const word = (e.args ?? '').trim().toLowerCase()
    if (/^(?:desliga|off)/.test(word)) await update($, isOff, () => true)
    if (/^(?:liga|on)/.test(word)) await update($, isOff, () => false)
    const n = await read($, counts), last = await read($, gear)
    if (!isSet) return { text: words.unset }
    return { text: ((await read($, isOff)) ? words.off : words.on) + (last === null ? '' : words.last(words.levels[last.level], words.efforts[last.sent], words.efforts[last.own])) + words.counts(n) }
  })

  on('prompt.submit', async ($, e, next) => {
    // Commands, notices of the app and messages of other sessions are no request of the person. One that starts work of its own goes out as the person set it:
    // in the gear of a "thanks" before it, a hard job would be taken up again on medium.
    const isTheirs = e.command === undefined && e.isMeta !== true && (await isPerson($, e.origin.kind))
    if (!isTheirs && e.turnId === undefined) [asked, level] = [undefined, undefined]
    if (isTheirs && isSet && !(await read($, isOff))) {
      const hasPicture = (e.attachments ?? []).length > 0
      const found = (async () => {
        const rows = await $.session.messages({ last: 6 }).catch(() => undefined)
        const before = (Array.isArray(rows) ? [...rows] : []).reverse().find(row => row.role === 'assistant' && row.text.trim() !== '')?.text ?? ''
        const level = await judged($, judge, e.text, before.slice(-700))
        // What a picture shows is not told to the judge.
        return hasPicture && level === 'light' ? 'common' : level
      })().catch(() => undefined)
      asked = { found, isMidway: e.turnId !== undefined }
    }
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    if (e.agentId !== undefined || typeof e.effort !== 'string' || (await read($, isOff))) return yield* next(e)
    let isNews = false
    if (asked !== undefined) {
      const { found: judging, isMidway } = asked, found = await judging
      asked = undefined
      // A word put in while work goes on is about that work, however light it sounds. It can only raise it.
      const was = level
      level = isMidway ? level !== undefined && found !== undefined ? higher(level, found) : undefined : found
      isNews = !isMidway || level !== was
      if (found !== undefined) await update($, counts, n => ({ ...n, [found]: n[found] + 1 }))
    }
    if (level === undefined) {
      await update($, gear, () => null)
      return yield* next(e)
    }
    const own = e.effort, sent = fitting(level, own), now = level
    const set: Gear = { level: now, sent, own }
    await update($, gear, () => set)
    // The app's own effort menu keeps showing what the person chose, and the row over the prompt is not drawn on a phone. This line is, and the model never reads it.
    if (isNews) $.ui.log(told(set))
    return yield* next(sent === own ? e : { ...e, effort: sent })
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await read($, gear), off = await read($, isOff)
    if (e.props.hasSurvey || (now === null && !off)) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    return (
      <Box gap="sm">
        <Text dimColor>
          {off || now === null ? words.off : told(now)}
        </Text>
        <Button key="switch" label={off ? words.turnOn : words.turnOff} onPress={() => update($, isOff, was => !was)} />
      </Box>
    )
  })
}
