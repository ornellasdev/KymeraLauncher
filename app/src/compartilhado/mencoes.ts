import type { Citados } from './api'
import { t } from './idioma'

/** Alguém ou algum cargo que dá para chamar em uma mensagem. */
export interface Citavel {
  nome: string
  /** O que vai no texto: `<@id>` para uma pessoa e `<@&id>` para um cargo, como no Discord. */
  codigo: string
}

export type Pedaco =
  | { tipo: 'texto' | 'todos'; texto: string }
  | { tipo: 'pessoa'; texto: string; id: string }
  | { tipo: 'cargo'; texto: string; cor: string | null }

const CODIGOS = /<@([\w-]{1,40})>|<@&(\d{1,16})>|(?<![\p{L}\p{N}_])(@everyone|@here)(?![\p{L}\p{N}_])/gu

/** Separa as menções do resto do texto. Sem `aTodos`, @everyone e @here são só palavras. */
export function partirTexto(texto: string, citados?: Citados, aTodos = false): Pedaco[] {
  const pedacos: Pedaco[] = []
  let fim = 0
  const juntar = (novo: string) => {
    const anterior = pedacos.at(-1)
    if (anterior?.tipo === 'texto') anterior.texto += novo
    else if (novo) pedacos.push({ tipo: 'texto', texto: novo })
  }
  for (const achado of texto.matchAll(CODIGOS)) {
    const [inteiro, pessoa, cargo, todos] = achado
    juntar(texto.slice(fim, achado.index))
    fim = achado.index + inteiro.length
    if (pessoa) pedacos.push({ tipo: 'pessoa', texto: `@${citados?.pessoas[pessoa] ?? t('alguém')}`, id: pessoa })
    else if (cargo) pedacos.push({ tipo: 'cargo', texto: `@${citados?.cargos[cargo]?.nome ?? t('cargo apagado')}`, cor: citados?.cargos[cargo]?.cor ?? null })
    else if (aTodos) pedacos.push({ tipo: 'todos', texto: todos! })
    else juntar(inteiro)
  }
  juntar(texto.slice(fim))
  return pedacos
}

/** O texto com os nomes no lugar dos códigos, para onde não cabe destaque. */
export const textoCorrido = (texto: string, citados?: Citados): string =>
  partirTexto(texto, citados)
    .map((p) => p.texto)
    .join('')

const escapar = (nome: string) => nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Troca cada @nome pelo código dele. Com nomes iguais, vale o primeiro da lista. */
export function codificar(texto: string, citaveis: Citavel[]): string {
  const codigos = new Map<string, string>()
  for (const { nome, codigo } of citaveis) if (nome && !codigos.has(nome)) codigos.set(nome, codigo)
  if (codigos.size === 0 || !texto.includes('@')) return texto
  // O nome mais comprido primeiro: “@Ana Clara” não é a Ana.
  const nomes = [...codigos.keys()].sort((a, b) => b.length - a.length).map(escapar)
  return texto.replace(new RegExp(`(?<![\\p{L}\\p{N}_])@(${nomes.join('|')})(?![\\p{L}\\p{N}_])`, 'gu'), (_, nome: string) => codigos.get(nome)!)
}

/** O caminho de volta, para editar. Quem não está mais no servidor fica com o código. */
export function decodificar(texto: string, citados?: Citados): { texto: string; citaveis: Citavel[] } {
  const citaveis: Citavel[] = []
  const nome = (codigo: string, achado: string | undefined) => {
    if (achado === undefined) return codigo
    citaveis.push({ nome: achado, codigo })
    return `@${achado}`
  }
  return {
    texto: texto.replace(CODIGOS, (codigo, pessoa?: string, cargo?: string) =>
      pessoa ? nome(codigo, citados?.pessoas[pessoa]) : cargo ? nome(codigo, citados?.cargos[cargo]?.nome) : codigo
    ),
    citaveis
  }
}
