import {
  MENSAGENS_POR_VEZ,
  type CanalNaTela,
  type CargoNaTela,
  type Citados,
  type MembroNaTela,
  type MensagemNaTela,
  type MensagemNova,
  type PessoaNaTela,
  type ReacaoNaTela,
  type Resultado,
  type ResultadoCom,
  type ResultadoEnvio,
  type ResultadoMensagens,
  type ServidorNaTela
} from '../../compartilhado/api'
import { pode } from '../../compartilhado/permissoes'
import type { Citavel } from '../../compartilhado/mencoes'
import { contar, descreverMinutos, formatarMomento, normalizar } from './formato'
import { localidade, t } from '../../compartilhado/idioma'

/** Depois desta pausa, a hora aparece de novo. */
const PAUSA_MS = 10 * 60_000

/** Onde as mensagens estão: a conversa com um amigo ou um canal de um servidor. */
export interface Lugar {
  id: string
  /** Que tipo de mensagem é esta, para denunciar uma. */
  tipo: 'conversa' | 'canal'
  /** Nome da lista de mensagens, para o leitor de tela. */
  titulo: string
  /** Nome do campo de escrever. */
  campo: string
  /** O texto do campo vazio. */
  convite: string
  /** Quem escreveu as mensagens sem autor. */
  outro: PessoaNaTela
  /** O que acontece ao apagar uma mensagem. */
  aoApagar: string
  apagaTodas: boolean
  ler(antes?: number): Promise<ResultadoMensagens>
  enviar(mensagem: MensagemNova, chave: string): Promise<ResultadoEnvio>
  marcarLida(ate: number): Promise<Resultado>
  apagar(id: number): Promise<Resultado>
  editar(id: number, texto: string): Promise<Resultado>
  /** Só para quem apaga as dos outros. */
  apagarVarias?(ids: number[]): Promise<Resultado>
  /** Só nos canais. */
  enquetes?: {
    /** A pessoa pode fazer uma. */
    cria: boolean
    votar(mensagem: number, opcoes: number[]): Promise<Resultado>
    verVotos(mensagem: number, opcao: number): Promise<ResultadoCom<{ pessoas: PessoaNaTela[] }>>
    encerrar(mensagem: number): Promise<Resultado>
  }
  reagir(id: number, emoji: string, por: boolean): Promise<Resultado>
  /** Por que a pessoa não pode escrever aqui. */
  mudo?: string
  /** De castigo, a pessoa também não vota. */
  castigo?: boolean
  /** O que ela escreve, mas com um limite. */
  nota?: string
  semImagens?: boolean
  semReacoes?: boolean
  /** Só em um canal, para quem pode fixar. */
  fixar?(id: number, fixada: boolean): Promise<Resultado>
  /** Avisa quando as mensagens mudam. Devolve a função que cancela o aviso. */
  ouvir(avisar: () => void): () => void
}

const ALGUEM: PessoaNaTela = { id: '', nome: t('Alguém'), avatar: null }

export const conversaCom = ({ id, nome, avatar, verificacao }: PessoaNaTela): Lugar => ({
  id,
  tipo: 'conversa',
  titulo: t('Conversa com {nome}', { nome }),
  campo: t('Mensagem para {nome}', { nome }),
  convite: t('Conversar com {nome}', { nome }),
  outro: { id, nome, avatar, verificacao },
  aoApagar: t('Ela some para você e para {nome}.', { nome }),
  apagaTodas: false,
  ler: (antes) => window.kymera.lerConversa(id, antes),
  enviar: (mensagem, chave) => window.kymera.enviarMensagem(id, mensagem, chave),
  marcarLida: (ate) => window.kymera.marcarLida(id, ate),
  apagar: (mensagem) => window.kymera.apagarMensagem(mensagem),
  editar: (mensagem, texto) => window.kymera.editarMensagem(mensagem, texto),
  reagir: (mensagem, emoji, por) => window.kymera.reagirNaConversa(mensagem, emoji, por),
  ouvir: (avisar) => window.kymera.aoMudarConversas(avisar)
})

const descreverMeuCastigo = (ate: string) => t('Você está de castigo até {quando} e, por enquanto, só pode ler.', { quando: formatarMomento(ate) })
const descreverSegundos = (segundos: number) => (segundos < 60 ? contar(segundos, t('segundo'), t('segundos')) : descreverMinutos(segundos / 60))

export const mensagensDoCanal = (servidor: ServidorNaTela, canal: CanalNaTela): Lugar => ({
  id: `canal:${canal.id}`,
  tipo: 'canal',
  titulo: t('Mensagens de {nome}', { nome: canal.nome }),
  campo: t('Mensagem em {nome}', { nome: canal.nome }),
  convite: canal.tipo === 'voz' ? t('Enviar mensagem') : t('Conversar em #{nome}', { nome: canal.nome }),
  outro: ALGUEM,
  aoApagar: t('Ela some para todos do servidor.'),
  apagaTodas: pode(servidor, 'gerenciar_mensagens', canal),
  ...(servidor.castigoAte && { castigo: true }),
  ...(!pode(servidor, 'enviar', canal) && {
    mudo: servidor.castigoAte ? descreverMeuCastigo(servidor.castigoAte) : t('Você não pode enviar mensagens neste canal.')
  }),
  ...(canal.lento && !pode(servidor, 'sem_modo_lento', canal) && { nota: t('Modo lento: uma mensagem a cada {quanto}.', { quanto: descreverSegundos(canal.lento) }) }),
  semImagens: !pode(servidor, 'anexar', canal),
  semReacoes: !pode(servidor, 'reagir', canal),
  ler: (antes) => window.kymera.servidores.lerCanal(canal.id, antes),
  enviar: (mensagem, chave) => window.kymera.servidores.enviarNoCanal(canal.id, mensagem, chave),
  marcarLida: (ate) => window.kymera.servidores.marcarCanalLido(canal.id, ate),
  apagar: (mensagem) => window.kymera.servidores.apagarDoCanal(canal.id, mensagem),
  editar: (mensagem, texto) => window.kymera.servidores.editarNoCanal(canal.id, mensagem, texto),
  ...(pode(servidor, 'gerenciar_mensagens', canal) && { apagarVarias: (ids) => window.kymera.servidores.apagarVarias(canal.id, ids) }),
  enquetes: {
    cria: pode(servidor, 'criar_enquetes', canal) && pode(servidor, 'enviar', canal),
    votar: (mensagem, opcoes) => window.kymera.servidores.votar(canal.id, mensagem, opcoes),
    verVotos: (mensagem, opcao) => window.kymera.servidores.verVotos(canal.id, mensagem, opcao),
    encerrar: (mensagem) => window.kymera.servidores.encerrarEnquete(canal.id, mensagem)
  },
  reagir: (mensagem, emoji, por) => window.kymera.servidores.reagirNoCanal(canal.id, mensagem, emoji, por),
  ...(pode(servidor, 'fixar', canal) && { fixar: (mensagem, fixada) => window.kymera.servidores.fixarNoCanal(canal.id, mensagem, fixada) }),
  ouvir: (avisar) => window.kymera.aoMudarCanal((mudou) => mudou === canal.id && avisar())
})

/** Uma linha da lista que aparece ao escrever @. */
export interface OpcaoDeMencao extends Citavel {
  tipo: 'pessoa' | 'cargo' | 'todos'
  pessoa?: PessoaNaTela
  cor?: string | null
  /** O que a menção faz, ou o nome da conta de quem tem um apelido. */
  detalhe?: string
}

/** Quem a pessoa pode chamar em um canal: os membros, os cargos abertos e, com a permissão, todo mundo. */
export function quemDaParaChamar(servidor: ServidorNaTela, canal: CanalNaTela, membros: MembroNaTela[] | null, cargos: CargoNaTela[]): OpcaoDeMencao[] {
  const todos = pode(servidor, 'mencionar_todos', canal)
  return [
    ...(membros ?? []).map((m) => ({
      tipo: 'pessoa' as const,
      nome: m.nome,
      codigo: `<@${m.id}>`,
      pessoa: m,
      cor: m.cor,
      ...(m.conta && m.conta !== m.nome && { detalhe: m.conta })
    })),
    ...cargos
      .filter((c) => !c.todos && (todos || c.mencionavel))
      .map((c) => ({ tipo: 'cargo' as const, nome: c.nome, codigo: `<@&${c.id}>`, cor: c.cor, detalhe: t('Avisa quem tem este cargo') })),
    ...(todos
      ? [
          { tipo: 'todos' as const, nome: 'everyone', codigo: '@everyone', detalhe: t('Avisa todos que veem este canal') },
          { tipo: 'todos' as const, nome: 'here', codigo: '@here', detalhe: t('Avisa só quem está online') }
        ]
      : [])
  ]
}

/** As opções cujo nome começa com o que foi escrito depois do @, ou tem uma palavra que começa assim. */
export function acharMencoes(opcoes: OpcaoDeMencao[], busca: string, maximo = 8): OpcaoDeMencao[] {
  const procurado = normalizar(busca)
  const ordem = (o: OpcaoDeMencao) => {
    const nomes = [o.nome, o.tipo === 'pessoa' ? (o.detalhe ?? '') : ''].map(normalizar)
    return nomes.some((n) => n.startsWith(procurado)) ? 0 : nomes.some((n) => n.includes(` ${procurado}`)) ? 1 : 2
  }
  return opcoes
    .map((opcao) => ({ opcao, lugar: ordem(opcao) }))
    .filter((o) => o.lugar < 2)
    .sort((a, b) => a.lugar - b.lugar)
    .slice(0, maximo)
    .map((o) => o.opcao)
}

/** Os nomes do que a pessoa acabou de escrever, antes de o servidor responder. */
export function citadosEm(opcoes: OpcaoDeMencao[]): Citados {
  const pessoas = opcoes.filter((o) => o.tipo === 'pessoa').map((o) => [o.codigo.slice(2, -1), o.nome])
  const cargos = opcoes.filter((o) => o.tipo === 'cargo').map((o) => [o.codigo.slice(3, -1), { nome: o.nome, cor: o.cor ?? null }])
  return { pessoas: Object.fromEntries(pessoas), cargos: Object.fromEntries(cargos) }
}

export interface Historico {
  mensagens: MensagemNaTela[]
  /** Há mensagens mais antigas no servidor. */
  temAntigas: boolean
}

/** Troca o fim do histórico pelas mensagens mais novas, para as apagadas também sumirem. */
export function receberNovas(antes: Historico | null, novas: MensagemNaTela[]): Historico {
  const primeira = novas[0]
  // Menos que o máximo quer dizer que a conversa inteira veio.
  if (!antes || !primeira || novas.length < MENSAGENS_POR_VEZ) {
    return { mensagens: novas, temAntigas: novas.length === MENSAGENS_POR_VEZ }
  }
  const antigas = antes.mensagens.filter((m) => m.id < primeira.id)
  // Se nada se repete, faltam mensagens no meio, e as antigas são buscadas de novo quando a pessoa subir.
  if (antigas.length === antes.mensagens.length) return { mensagens: novas, temAntigas: true }
  return {
    mensagens: [...antigas, ...novas],
    temAntigas: antigas.length > 0 ? antes.temAntigas : true
  }
}

export function receberAntigas(antes: Historico, antigas: MensagemNaTela[]): Historico {
  const primeira = antes.mensagens[0]
  return {
    mensagens: [...antigas.filter((m) => !primeira || m.id < primeira.id), ...antes.mensagens],
    temAntigas: antigas.length === MENSAGENS_POR_VEZ
  }
}

const dia = (iso: string) => new Date(iso).toDateString()

/** Dia, quando ele muda, e se a mensagem começa um bloco com a própria hora. */
export function separar(anterior: MensagemNaTela | undefined, mensagem: MensagemNaTela) {
  const novoDia = !anterior || dia(anterior.em) !== dia(mensagem.em)
  const pausa = !anterior || Date.parse(mensagem.em) - Date.parse(anterior.em) > PAUSA_MS
  return { novoDia, novoBloco: novoDia || pausa || mensagem.resposta !== undefined || anterior.minha !== mensagem.minha || anterior.autor?.id !== mensagem.autor?.id }
}

export function formatarDia(iso: string, agora = new Date()): string {
  const ontem = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() - 1)
  if (dia(iso) === agora.toDateString()) return t('Hoje')
  if (dia(iso) === ontem.toDateString()) return t('Ontem')
  const data = new Date(iso)
  const ano = data.getFullYear() === agora.getFullYear() ? undefined : 'numeric'
  return data.toLocaleDateString(localidade(), { weekday: 'long', day: 'numeric', month: 'long', year: ano })
}

const CORES_DOS_NOMES = ['#d98cff', '#7bf3bb', '#5cc8ff', '#ffb35c', '#ff8fb0', '#f0d264', '#9fb4ff', '#7fe3e3']

/** Cada pessoa tem sempre a mesma cor. */
export function corDoNome(id: string): string {
  let soma = 0
  for (const letra of id) soma = (soma * 31 + letra.charCodeAt(0)) >>> 0
  return CORES_DOS_NOMES[soma % CORES_DOS_NOMES.length]!
}

/** Põe ou tira a reação antes de o servidor responder. */
export function mudarReacao(reacoes: ReacaoNaTela[], emoji: string, por: boolean, eu: string): ReacaoNaTela[] {
  const antes = reacoes.find((r) => r.emoji === emoji)
  if ((antes?.minha ?? false) === por) return reacoes
  if (!antes) return [...reacoes, { emoji, quantas: 1, minha: true, nomes: [eu] }]
  const depois = { ...antes, minha: por, quantas: antes.quantas + (por ? 1 : -1), nomes: por ? [...antes.nomes, eu] : antes.nomes.filter((n) => n !== eu) }
  return reacoes.map((r) => (r === antes ? depois : r)).filter((r) => r.quantas > 0)
}

export const formatarHora = (iso: string) =>
  new Date(iso).toLocaleTimeString(localidade(), { hour: '2-digit', minute: '2-digit' })
