import type { AmigosNaTela, ConversaNaTela, JogoNaTela, PessoaNaTela, ServidorNaTela } from '../../compartilhado/api'
import { t } from '../../compartilhado/idioma'
import { normalizar } from './formato'

/** Um lugar do Kymera a que a busca-rápida leva. */
export type Destino = {
  chave: string
  nome: string
  /** Onde ele fica, ou o que a pessoa está fazendo. */
  detalhe?: string
  novas: number
  mencoes: number
} & ({ tipo: 'canal' | 'voz'; servidor: string; canal: number } | { tipo: 'servidor'; servidor: ServidorNaTela } | { tipo: 'amigo'; pessoa: PessoaNaTela } | { tipo: 'jogo'; jogo: string })

/** Como no Discord, a primeira letra escolhe o que procurar. */
const SO: Record<string, Destino['tipo']> = { '@': 'amigo', '#': 'canal', '!': 'voz', '*': 'servidor' }
const MAXIMO = 12

interface Tudo {
  servidores: ServidorNaTela[]
  amigos: AmigosNaTela['amigos']
  conversas: ConversaNaTela[]
  jogos: JogoNaTela[]
}

export function juntarDestinos({ servidores, amigos, conversas, jogos }: Tudo): Destino[] {
  return [
    ...amigos.map((a): Destino => {
      const conversa = conversas.find((c) => c.amigo === a.id)
      return { tipo: 'amigo', chave: `amigo ${a.id}`, nome: a.nome, pessoa: a, novas: conversa?.novas ?? 0, mencoes: conversa?.novas ?? 0, ...(a.jogo && { detalhe: a.jogo.nome }) }
    }),
    ...servidores.flatMap((s): Destino[] => [
      ...s.canais.map((c): Destino => ({
        tipo: c.tipo === 'voz' ? 'voz' : 'canal',
        chave: `canal ${c.id}`,
        nome: c.nome,
        detalhe: s.nome,
        servidor: s.id,
        canal: c.id,
        novas: c.silenciado ? 0 : c.novas,
        mencoes: c.mencoes ?? 0
      })),
      { tipo: 'servidor', chave: `servidor ${s.id}`, nome: s.nome, detalhe: t('Servidor'), servidor: s, novas: 0, mencoes: 0 }
    ]),
    ...jogos.map((j): Destino => ({ tipo: 'jogo', chave: `jogo ${j.id}`, nome: j.nome, detalhe: t('Jogo'), jogo: j.id, novas: 0, mencoes: 0 }))
  ]
}

/** Sem nada escrito, o que espera pela pessoa: quem a chamou e depois as mensagens novas. */
export function acharDestinos(destinos: Destino[], busca: string, conversas: ConversaNaTela[] = []): Destino[] {
  const so = SO[busca.trim()[0] ?? '']
  const procurado = normalizar(so ? busca.trim().slice(1).trim() : busca.trim())
  const daVez = so ? destinos.filter((d) => d.tipo === so) : destinos
  const espera = (d: Destino) => (d.mencoes > 0 ? 2 : d.novas > 0 ? 1 : 0)
  if (!procurado) {
    if (so) return daVez.toSorted((a, b) => espera(b) - espera(a)).slice(0, MAXIMO)
    const recentes = conversas.map((c) => `amigo ${c.amigo}`)
    const lugar = (d: Destino) => (recentes.includes(d.chave) ? recentes.indexOf(d.chave) : recentes.length)
    return daVez
      .filter((d) => espera(d) > 0 || recentes.includes(d.chave) || d.tipo === 'servidor')
      .toSorted((a, b) => espera(b) - espera(a) || lugar(a) - lugar(b))
      .slice(0, MAXIMO)
  }
  const nota = (d: Destino) => {
    const nome = normalizar(d.nome)
    if (nome === procurado) return 0
    if (nome.startsWith(procurado)) return 1
    if (nome.split(/[\s\-_]+/).some((palavra) => palavra.startsWith(procurado))) return 2
    return nome.includes(procurado) ? 3 : 4
  }
  return daVez
    .map((d) => ({ d, nota: nota(d) }))
    .filter((x) => x.nota < 4)
    .sort((a, b) => a.nota - b.nota || espera(b.d) - espera(a.d))
    .slice(0, MAXIMO)
    .map((x) => x.d)
}

/** O vizinho na lista, dando a volta. Com `serve`, pula os que não servem. */
export function vizinho<T>(lista: T[], atual: number, sentido: 1 | -1, serve: (item: T) => boolean = () => true): T | undefined {
  for (let i = 1; i <= lista.length; i++) {
    const inicio = atual < 0 ? (sentido === 1 ? -1 : 0) : atual
    const item = lista[(inicio + sentido * i + lista.length * 2) % lista.length]!
    if (serve(item)) return item
  }
  return undefined
}
