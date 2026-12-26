import type { EngineInterface } from 'claude-code'

import type { Effort, Level } from '../types'

/** Where the judging model stands, as the person set it. */
export type Judge = { server: string; model: string }

const RULES = `Você mede a dificuldade do que uma pessoa pede a um assistente que programa e mexe no computador dela. Não atenda o pedido.
LEVE: conversa, dúvida ou explicação sobre o que já foi feito, agradecimento, um texto ou tradução curta, uma única ação simples (abrir, ligar, ver se algo está de pé), ou uma resposta curta que não começa trabalho novo.
DIFICIL: projetar ou construir algo; pesquisar e decidir; erro de causa desconhecida; segurança; mudança em vários lugares; servidor, dados ou serviço que outras pessoas usam; muitas exigências ao mesmo tempo; pedido em que um erro custa caro. Um "sim", "pode" ou "continua" vale pelo trabalho que autoriza, descrito no fim da última resposta. É DIFICIL quando esse trabalho ainda está por fazer e é difícil (construir, consertar código, investigar, mudar vários lugares), ou quando pode apagar ou derrubar algo importante. É COMUM quando o principal já está pronto e só falta publicar, instalar, copiar ou enviar.
COMUM: todo o resto.
Na dúvida entre dois níveis, escolha o mais alto. Responda só com uma palavra: LEVE, COMUM ou DIFICIL.`

// The person says it in so many words, and nobody has to be asked.
const MORE = /\b(?:capricha\w*|com calma|pens[ae] (?:bem|bastante|muito)|esfor[cç]o (?:m[aá]ximo|total)|sem errar|ultrathink|take your time|think (?:hard|carefully)|(?:max|maximum|full) effort)\b/i

// Something did not come out right. What was done too lightly is done again with all the care there is.
const WRONG = /(?:\b(?:n|nn|n[aã]o) (?:apare[cç]\w*|abri?u?\b|foi\b|vai\b|t[aá] (?:indo|funcionando|aparecendo)|funcion\w*|deu certo|resolveu|era isso|foi isso|adiantou)|deu (?:errado|erro)|(?:t[aá]|est[aá]|ficou|saiu) (?:errad|ruim|quebrad)\w*|ainda n[aã]o|continua (?:dando|com|errad)|(?:apareceu|funcionou|abriu|foi|deu certo) (?:n|nn|n[aã]o)(?![\wãõáéíóú])|de novo|outra vez|quebrou|parou de funcionar|(?:did|does|is|was)(?:n['’]?t| not) (?:work\w*|show\w*|open\w*|right|fixed)|still (?:not|broken|fail\w*|wrong)|(?:it['’]?s|is) (?:wrong|broken)|\bagain\b)/i

const LADDER: readonly Level[] = ['light', 'common', 'hard']
export const higher = (one: Level, other: Level): Level => (LADDER.indexOf(one) >= LADDER.indexOf(other) ? one : other)

/**
 * How hard a request is, by the local model, or undefined where it could not be told. The text goes to the person's own server alone.
 * Nothing is asked unless the model already stands loaded there, so a server that swaps models is never made to swap.
 */
export async function judged($: EngineInterface, judge: Judge, text: string, before: string): Promise<Level | undefined> {
  if (MORE.test(text) || WRONG.test(text)) return 'hard'
  if (text.length > 4000) return 'hard'
  try {
    const list = await $.http.fetch(`${judge.server}/v1/models`, { timeoutMs: 1200 })
    const all = (JSON.parse(list.text) as { data?: { id: string; status?: { value?: string } }[] }).data ?? []
    if (!all.some(one => one.id === judge.model && (one.status?.value ?? 'loaded') === 'loaded')) return undefined
    const answer = await $.http.fetch(`${judge.server}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      timeoutMs: 4000,
      body: JSON.stringify({
        model: judge.model, temperature: 0, max_tokens: 500,
        messages: [
          { role: 'system', content: `Reasoning effort is set to low.\n${RULES}` },
          { role: 'user', content: `${before ? `Fim da última resposta do assistente: «${before}»\n\n` : ''}Pedido da pessoa: «${text}»` },
        ],
      }),
    })
    const said = (JSON.parse(answer.text) as { choices?: { message?: { content?: string } }[] }).choices?.[0]?.message?.content ?? ''
    const last = said.toUpperCase().match(/LEVE|COMUM|DIF[IÍ]CIL/g)?.at(-1)
    return last === undefined ? undefined : last === 'LEVE' ? 'light' : last === 'COMUM' ? 'common' : 'hard'
  } catch {
    return undefined
  }
}

const ORDER: readonly Effort[] = ['low', 'medium', 'high', 'xhigh', 'max']

/** Never under what the maker of the model gives as its default, never over what the person chose, but for a hard request on a low setting. */
export function fitting(level: Level, own: Effort): Effort {
  const at = (one: Effort) => ORDER.indexOf(one)
  if (level === 'hard') return at(own) < at('high') ? 'high' : own
  const top: Effort = level === 'common' ? 'high' : 'medium'
  return at(own) > at(top) ? top : own
}
