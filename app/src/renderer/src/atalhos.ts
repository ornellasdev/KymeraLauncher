import { useEffect, useRef, useSyncExternalStore } from 'react'
import { t } from '../../compartilhado/idioma'

/** Os atalhos de teclado, com as teclas do Discord. A pessoa troca ou desliga cada um nas Configurações. */
export const GRUPOS_DE_ATALHOS = [
  {
    nome: t('Navegação|atalhos'),
    atalhos: [
      { id: 'busca-rapida', nome: t('Ir para um canal, servidor, amigo ou jogo'), teclas: 'Ctrl+K' },
      { id: 'servidor-anterior', nome: t('Servidor anterior'), teclas: 'Ctrl+Alt+ArrowLeft' },
      { id: 'servidor-proximo', nome: t('Próximo servidor'), teclas: 'Ctrl+Alt+ArrowRight' },
      { id: 'canal-anterior', nome: t('Canal anterior'), teclas: 'Alt+ArrowUp' },
      { id: 'canal-proximo', nome: t('Próximo canal'), teclas: 'Alt+ArrowDown' },
      { id: 'novas-anterior', nome: t('Canal anterior com mensagens novas'), teclas: 'Alt+Shift+ArrowUp' },
      { id: 'novas-proximo', nome: t('Próximo canal com mensagens novas'), teclas: 'Alt+Shift+ArrowDown' },
      { id: 'mencao-anterior', nome: t('Canal anterior em que chamaram você'), teclas: 'Ctrl+Alt+Shift+ArrowUp' },
      { id: 'mencao-proximo', nome: t('Próximo canal em que chamaram você'), teclas: 'Ctrl+Alt+Shift+ArrowDown' },
      { id: 'voltar', nome: t('Voltar ao lugar de antes'), teclas: 'Alt+ArrowLeft' },
      { id: 'avancar', nome: t('Avançar de novo'), teclas: 'Alt+ArrowRight' },
      { id: 'sala', nome: t('Ir para a chamada em que você está'), teclas: 'Ctrl+Alt+Shift+V' }
    ]
  },
  {
    nome: t('Mensagens'),
    atalhos: [
      { id: 'buscar', nome: t('Buscar no canal ou nos jogos'), teclas: 'Ctrl+F' },
      { id: 'buscar-em-todos', nome: t('Buscar em todos os canais do servidor'), teclas: 'Ctrl+Shift+F' },
      { id: 'canal-lido', nome: t('Ir para o fim e marcar o canal como lido'), teclas: 'Escape' },
      { id: 'servidor-lido', nome: t('Marcar o servidor como lido'), teclas: 'Shift+Escape' },
      { id: 'fixadas', nome: t('Mostrar as mensagens fixadas'), teclas: 'Ctrl+P' },
      { id: 'membros', nome: t('Mostrar ou esconder os membros'), teclas: 'Ctrl+U' },
      { id: 'emojis', nome: t('Abrir os emojis'), teclas: 'Ctrl+E' },
      { id: 'gifs', nome: t('Abrir os GIFs'), teclas: 'Ctrl+G' },
      { id: 'imagem', nome: t('Colocar uma imagem'), teclas: 'Ctrl+Shift+U' },
      { id: 'subir', nome: t('Subir pelas mensagens'), teclas: 'Ctrl+ArrowUp' },
      { id: 'descer', nome: t('Descer pelas mensagens'), teclas: 'Ctrl+ArrowDown' }
    ]
  },
  {
    nome: t('Voz e vídeo'),
    atalhos: [
      { id: 'mudo', nome: t('Ligar ou desligar o microfone'), teclas: 'Ctrl+Shift+M' },
      { id: 'surdo', nome: t('Parar de ouvir ou voltar'), teclas: 'Ctrl+Shift+D' }
    ]
  },
  {
    nome: 'Kymera',
    atalhos: [
      { id: 'configuracoes', nome: t('Abrir as Configurações'), teclas: 'Ctrl+,' },
      { id: 'atalhos', nome: t('Ver os atalhos de teclado'), teclas: 'Ctrl+/' },
      { id: 'adicionar-servidor', nome: t('Criar um servidor ou entrar em um'), teclas: 'Ctrl+Shift+N' },
      { id: 'ajuda', nome: t('Abrir a Ajuda'), teclas: 'Ctrl+Shift+H' }
    ]
  }
] as const

/** Os do campo de escrever e da janela, que não mudam. */
export const ATALHOS_FIXOS: { nome: string; teclas: string }[] = [
  { nome: t('Enviar a mensagem'), teclas: 'Enter' },
  { nome: t('Pular uma linha'), teclas: 'Shift+Enter' },
  { nome: t('Editar a sua última mensagem, com o campo vazio'), teclas: 'ArrowUp' },
  { nome: t('Cancelar a edição ou a resposta'), teclas: 'Escape' },
  { nome: t('Negrito no texto selecionado'), teclas: 'Ctrl+B' },
  { nome: t('Itálico no texto selecionado'), teclas: 'Ctrl+I' },
  { nome: t('Sublinhado no texto selecionado'), teclas: 'Ctrl+U' },
  { nome: t('Riscado no texto selecionado'), teclas: 'Ctrl+Shift+X' },
  { nome: t('Chamar alguém'), teclas: '@' },
  { nome: t('Usar um comando'), teclas: '/' },
  { nome: t('Tela cheia'), teclas: 'F11' }
]

export type Atalho = (typeof GRUPOS_DE_ATALHOS)[number]['atalhos'][number]
export type IdDoAtalho = Atalho['id']
export const ATALHOS: Atalho[] = GRUPOS_DE_ATALHOS.flatMap((g): readonly Atalho[] => g.atalhos)

type Tecla = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>

/** As teclas de um evento, como "Ctrl+Shift+M". Nulo enquanto só há Ctrl, Alt ou Shift. */
export function lerAtalho({ key, ctrlKey, metaKey, altKey, shiftKey }: Tecla): string | null {
  if (['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'Dead', 'Process', 'Unidentified'].includes(key)) return null
  const tecla = key === ' ' ? 'Space' : key === '+' ? 'Plus' : key.length === 1 ? key.toUpperCase() : key
  return [(ctrlKey || metaKey) && 'Ctrl', altKey && 'Alt', shiftKey && 'Shift', tecla].filter(Boolean).join('+')
}

/** Uma letra sozinha não vale, porque a pessoa a usa para escrever. */
export const atalhoServe = (teclas: string): boolean => /^(Ctrl|Alt)\+/.test(teclas) || /^(Shift\+)?(F\d{1,2}|Escape|PageUp|PageDown)$/.test(teclas)

const SETAS: Record<string, string> = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Space: t('Espaço'), Plus: '+' }
export const teclasNaTela = (teclas: string): string[] => teclas.split('+').map((tecla) => SETAS[tecla] ?? tecla)

/** O que a pessoa mudou. Nulo é um atalho desligado. */
type Mudancas = Partial<Record<IdDoAtalho, string | null>>
const CHAVE = 'atalhos'

function lerMudancas(): Mudancas {
  try {
    const lido: unknown = JSON.parse(localStorage.getItem(CHAVE) ?? '{}')
    if (typeof lido !== 'object' || lido === null) return {}
    return Object.fromEntries(Object.entries(lido).filter(([id, v]) => ATALHOS.some((a) => a.id === id) && (v === null || (typeof v === 'string' && atalhoServe(v)))))
  } catch {
    return {}
  }
}

let mudancas: Mudancas | null = null
const verMudancas = () => (mudancas ??= lerMudancas())
const ouvintes = new Set<() => void>()
const ouvir = (avisar: () => void) => {
  ouvintes.add(avisar)
  return () => void ouvintes.delete(avisar)
}

export const teclasDe = (id: IdDoAtalho, feitas: Mudancas = verMudancas()): string | null => {
  const mudado = feitas[id]
  return mudado === undefined ? ATALHOS.find((a) => a.id === id)!.teclas : mudado
}
/** Outro atalho ligado que usa as mesmas teclas. */
export const quemJaUsa = (teclas: string, menos: IdDoAtalho, feitas: Mudancas = verMudancas()): Atalho | undefined =>
  ATALHOS.find((a) => a.id !== menos && teclasDe(a.id, feitas) === teclas)

export function mudarAtalho(id: IdDoAtalho, teclas: string | null | undefined): void {
  const novas = { ...verMudancas(), [id]: teclas }
  if (teclas === undefined || teclas === ATALHOS.find((a) => a.id === id)!.teclas) delete novas[id]
  mudancas = novas
  localStorage.setItem(CHAVE, JSON.stringify(novas))
  for (const avisar of ouvintes) avisar()
}
export function voltarAoPadrao(): void {
  mudancas = {}
  localStorage.removeItem(CHAVE)
  for (const avisar of ouvintes) avisar()
}
export const useMudancas = (): Mudancas => useSyncExternalStore(ouvir, verMudancas)

/** Falso quando não há o que fazer agora, e outra parte da tela pode usar o mesmo atalho. */
type Acao = () => void | boolean
const acoes = new Map<IdDoAtalho, { current: Acao }[]>()

/** O que um atalho faz enquanto esta parte da tela estiver aberta. A que abriu por último vale primeiro. */
export function useAtalho(id: IdDoAtalho, acao: Acao): void {
  const atual = useRef(acao)
  atual.current = acao
  useEffect(() => {
    acoes.set(id, [...(acoes.get(id) ?? []), atual])
    return () => void acoes.set(id, acoes.get(id)!.filter((a) => a !== atual))
  }, [id])
}

/** Verdadeiro se alguma parte da tela usou o atalho. */
export const usarAtalho = (id: IdDoAtalho): boolean => (acoes.get(id) ?? []).toReversed().some(({ current }) => current() !== false)

/** Ouve o teclado. Só no computador, e em um lugar só. */
export function useTeclado(): void {
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      // Um diálogo aberto fica com as teclas.
      if (e.defaultPrevented || e.isComposing || document.querySelector('dialog[open]')) return
      const teclas = lerAtalho(e)
      const atalho = teclas && ATALHOS.find((a) => teclasDe(a.id) === teclas)
      if (atalho && usarAtalho(atalho.id)) e.preventDefault()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [])
}
