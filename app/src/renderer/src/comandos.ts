import type { Resultado } from '../../compartilhado/api'
import { idioma, t } from '../../compartilhado/idioma'
import { normalizar } from './formato'

/** O que um comando pede à conversa aberta. */
export interface ConversaDoComando {
  abrirGifs(busca: string): void
  abrirEnquete(): void
  /** Marca as últimas mensagens para apagar. Sem número, a pessoa escolhe quais. */
  limpar(quantas: number | null): void
}

/** Um comando que começa com uma barra, como no Discord. */
export interface Comando {
  /** O nome no idioma do aplicativo. */
  nome: string
  /** Os outros nomes que também valem. */
  outros: string[]
  descricao: string
  /** O que escrever depois do nome. */
  depois?: string
  /** Sem isso, o comando não roda. */
  precisa?: boolean
  /** O texto que vai na mensagem. */
  mensagem?(escrito: string): string
  /** Devolve um recado para a pessoa, se houver. */
  fazer?(escrito: string, conversa: ConversaDoComando): Promise<Resultado & { recado?: string }> | void
}

/** Cada comando vale com o nome em português e com o do Discord. */
export function criarComando(portugues: string, ingles: string, resto: Omit<Comando, 'nome' | 'outros'>): Comando {
  const nomes = idioma() === 'en' ? [ingles, portugues] : [portugues, ingles]
  return { nome: nomes[0]!, outros: nomes[0] === nomes[1] ? [] : [nomes[1]!], ...resto }
}

const comTexto = (enfeite: string) => (escrito: string) => `${escrito} ${enfeite}`.trim()
const MENSAGEM = t('mensagem, se quiser')

/** Os que valem em qualquer conversa. */
export const COMANDOS_DE_TEXTO: Comando[] = [
  criarComando('shrug', 'shrug', { descricao: t('Põe ¯\\_(ツ)_/¯ no fim da mensagem'), depois: MENSAGEM, mensagem: comTexto('¯\\_(ツ)_/¯') }),
  criarComando('tableflip', 'tableflip', { descricao: t('Põe (╯°□°)╯︵ ┻━┻ no fim da mensagem'), depois: MENSAGEM, mensagem: comTexto('(╯°□°)╯︵ ┻━┻') }),
  criarComando('unflip', 'unflip', { descricao: t('Põe ┬─┬ノ( º _ ºノ) no fim da mensagem'), depois: MENSAGEM, mensagem: comTexto('┬─┬ノ( º _ ºノ)') }),
  criarComando('eu', 'me', { descricao: t('Mostra a mensagem em itálico, como uma ação sua'), depois: t('mensagem'), precisa: true, mensagem: (escrito) => `_${escrito}_` }),
  criarComando('spoiler', 'spoiler', { descricao: t('Esconde a mensagem até a pessoa clicar nela'), depois: t('mensagem'), precisa: true, mensagem: (escrito) => `||${escrito}||` })
]

export const COMANDO_DO_GIF = criarComando('gif', 'giphy', { descricao: t('Busca um GIF para enviar'), depois: t('o que procurar'), fazer: (escrito, conversa) => conversa.abrirGifs(escrito) })

export const COMANDO_DA_ENQUETE = criarComando('enquete', 'poll', { descricao: t('Faz uma pergunta para o canal votar'), fazer: (_, conversa) => conversa.abrirEnquete() })

export const COMANDO_DE_LIMPAR = criarComando('limpar', 'purge', {
  descricao: t('Marca as últimas mensagens para apagar'),
  depois: t('quantas, de 1 a 100'),
  fazer: (escrito, conversa) => {
    const quantas = Number.parseInt(escrito, 10)
    conversa.limpar(quantas > 0 ? quantas : null)
  }
})

/** O comando de uma mensagem e o que veio depois dele. Nulo se ela não for um. */
export function lerComando(texto: string, comandos: Comando[]): { comando: Comando; escrito: string } | null {
  const achado = /^\/(\S+)(?:\s+([\s\S]*))?$/.exec(texto.trim())
  if (!achado) return null
  const nome = normalizar(achado[1]!)
  const comando = comandos.find((c) => [c.nome, ...c.outros].includes(nome))
  return comando ? { comando, escrito: (achado[2] ?? '').trim() } : null
}

/** Os que começam com o que foi escrito, em qualquer um dos nomes. */
export function acharComandos(comandos: Comando[], busca: string): Comando[] {
  const procurado = normalizar(busca)
  return comandos.filter((c) => [c.nome, ...c.outros].some((n) => n.startsWith(procurado)))
}

/** O que um comando escreve depois do nome: a pessoa, com o código da menção, e o resto. */
export function separarPessoa(escrito: string): { id: string; resto: string } | null {
  const achado = /^<@([\w-]{1,40})>\s*([\s\S]*)$/.exec(escrito)
  return achado && { id: achado[1]!, resto: achado[2]!.trim() }
}
