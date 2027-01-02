import type { CanalNaTela, MembroNaTela, ServidorNaTela } from './api'
import { t } from './idioma'

/** Cada permissão é um bit, nesta ordem, como no servidor do Kymera. Uma nova entra sempre no fim. */
export const PERMISSOES = [
  'administrador',
  'ver_canais',
  'gerenciar_canais',
  'gerenciar_cargos',
  'ver_registro',
  'gerenciar_servidor',
  'criar_convite',
  'mudar_apelido',
  'gerenciar_apelidos',
  'expulsar',
  'banir',
  'castigar',
  'enviar',
  'anexar',
  'reagir',
  'gerenciar_mensagens',
  'fixar',
  'historico',
  'sem_modo_lento',
  'conectar',
  'criar_eventos',
  'mencionar_todos',
  'criar_enquetes'
] as const
export type Permissao = (typeof PERMISSOES)[number]

/** O número que soma estas permissões. */
export const somar = (...quais: Permissao[]): number => quais.reduce((soma, p) => soma + 2 ** PERMISSOES.indexOf(p), 0)
// Sem os operadores de bits, que param no trigésimo segundo.
export const tem = (permissoes: number, qual: Permissao): boolean => Math.floor(permissoes / 2 ** PERMISSOES.indexOf(qual)) % 2 === 1
/** O número com esta permissão ligada ou desligada. */
export const trocar = (permissoes: number, qual: Permissao, ligada: boolean): number =>
  permissoes + (Number(ligada) - Number(tem(permissoes, qual))) * somar(qual)

export const TODAS = 2 ** PERMISSOES.length - 1
const DE_MEMBRO = somar('ver_canais', 'enviar', 'anexar', 'reagir', 'historico', 'conectar', 'criar_eventos')
/** O que cada papel podia antes dos cargos, para um servidor do Kymera que ainda não os conhece. */
const ANTES_DOS_CARGOS = {
  dono: TODAS,
  moderador: DE_MEMBRO + somar('criar_convite', 'expulsar', 'gerenciar_mensagens', 'fixar'),
  membro: DE_MEMBRO
}

/** O que a pessoa pode no servidor ou, com um canal, dentro dele. Só decide o que aparece: quem confere é o servidor. */
export function pode({ papel, permissoes }: Pick<ServidorNaTela, 'papel' | 'permissoes'>, qual: Permissao, canal?: Pick<CanalNaTela, 'permissoes'>): boolean {
  return tem(canal?.permissoes ?? permissoes ?? ANTES_DOS_CARGOS[papel], qual)
}

/** O dono fica acima de todos os cargos. */
const ALTURA_DO_DONO = 2 ** 31 - 1
export const alturaDe = ({ papel, cargos }: Pick<MembroNaTela, 'papel' | 'cargos'>): number =>
  papel === 'dono' ? ALTURA_DO_DONO : Math.max(0, ...(cargos ?? []).map((c) => c.posicao))

/** Ninguém age sobre quem está na própria altura ou acima. */
export function podeSobre(servidor: ServidorNaTela, membro: MembroNaTela, qual: Permissao): boolean {
  if (membro.eu || !pode(servidor, qual)) return false
  const minha = servidor.altura ?? { dono: ALTURA_DO_DONO, moderador: 1, membro: 0 }[servidor.papel]
  return minha > (membro.cargos ? alturaDe(membro) : membro.papel === 'moderador' ? 1 : alturaDe(membro))
}

interface Explicada {
  nome: string
  texto: string
}

export const NOMES_DAS_PERMISSOES: Record<Permissao, Explicada> = {
  administrador: { nome: t('Administrador'), texto: t('Tem todas as permissões e passa por cima das regras dos canais. Dê só a quem você confia.') },
  ver_canais: { nome: t('Ver canais'), texto: t('Sem ela, os canais e as mensagens deles não aparecem.') },
  gerenciar_canais: { nome: t('Gerenciar canais'), texto: t('Criar, mudar e apagar canais.') },
  gerenciar_cargos: { nome: t('Gerenciar cargos'), texto: t('Criar, mudar e dar os cargos abaixo do próprio, e mudar as permissões dos canais.') },
  ver_registro: { nome: t('Ver o registro de auditoria'), texto: t('Saber quem mudou o quê no servidor.') },
  gerenciar_servidor: { nome: t('Gerenciar servidor'), texto: t('Mudar o nome, o ícone e o banner, e cancelar os convites de qualquer pessoa.') },
  criar_convite: { nome: t('Criar convites'), texto: t('Chamar pessoas novas para o servidor.') },
  mudar_apelido: { nome: t('Mudar o próprio apelido'), texto: t('Usar outro nome só neste servidor.') },
  gerenciar_apelidos: { nome: t('Gerenciar apelidos'), texto: t('Mudar o apelido de quem está abaixo.') },
  expulsar: { nome: t('Expulsar membros'), texto: t('Quem é expulso pode voltar com um convite.') },
  banir: { nome: t('Banir membros'), texto: t('Quem é banido não volta, nem com um convite.') },
  castigar: { nome: t('Pôr de castigo'), texto: t('De castigo, a pessoa só lê, por um tempo.') },
  enviar: { nome: t('Enviar mensagens'), texto: t('Escrever nos canais.') },
  anexar: { nome: t('Enviar imagens e GIFs'), texto: t('Colocar imagens e GIFs nas mensagens.') },
  reagir: { nome: t('Reagir'), texto: t('Pôr reações nas mensagens.') },
  gerenciar_mensagens: { nome: t('Apagar mensagens dos outros'), texto: t('Apagar as mensagens de qualquer pessoa.') },
  fixar: { nome: t('Fixar mensagens'), texto: t('Fixar e soltar mensagens nos canais.') },
  historico: { nome: t('Ver mensagens antigas'), texto: t('Sem ela, a pessoa só lê o que chega depois que ela abre o canal.') },
  sem_modo_lento: { nome: t('Ignorar o modo lento'), texto: t('Enviar mensagens sem esperar.') },
  conectar: { nome: t('Entrar na voz'), texto: t('Entrar nas salas de voz.') },
  criar_eventos: { nome: t('Criar eventos'), texto: t('Marcar partidas nos canais.') },
  mencionar_todos: { nome: t('Mencionar @everyone, @here e todos os cargos'), texto: t('Avisar todo mundo de uma vez, e chamar também os cargos fechados.') },
  criar_enquetes: { nome: t('Criar enquetes'), texto: t('Fazer perguntas com votação nos canais.') }
}

interface Grupo {
  nome: string
  quais: Permissao[]
}

/** As permissões de um cargo, na ordem da tela. */
export const GRUPOS_DO_CARGO: Grupo[] = [
  { nome: t('Servidor'), quais: ['ver_canais', 'gerenciar_canais', 'gerenciar_cargos', 'ver_registro', 'gerenciar_servidor'] },
  { nome: t('Membros'), quais: ['criar_convite', 'mudar_apelido', 'gerenciar_apelidos', 'expulsar', 'banir', 'castigar'] },
  { nome: t('Canais de texto'), quais: ['enviar', 'anexar', 'reagir', 'gerenciar_mensagens', 'fixar', 'historico', 'sem_modo_lento', 'mencionar_todos', 'criar_enquetes'] },
  { nome: t('Voz e eventos'), quais: ['conectar', 'criar_eventos'] },
  { nome: t('Avançadas'), quais: ['administrador'] }
]

/** As que mudam em um canal. As salas de voz também têm um chat. */
export const permissoesDoCanal = (tipo: CanalNaTela['tipo']): Permissao[] => [
  'ver_canais',
  'gerenciar_canais',
  ...(tipo === 'voz' ? (['conectar'] as const) : []),
  'enviar',
  'anexar',
  'reagir',
  'gerenciar_mensagens',
  'fixar',
  'historico',
  'sem_modo_lento',
  'mencionar_todos',
  'criar_enquetes',
  'criar_eventos'
]
