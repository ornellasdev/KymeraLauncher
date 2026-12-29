import { join } from 'node:path'
import { app, dialog, net, type OpenDialogOptions } from 'electron'
import type { Resultado } from '../../compartilhado/api'
import { arquivoDaConta } from '../arquivo-da-conta'
import { atender } from '../canais'
import type { Conta } from '../conta'
import { janelaPrincipal } from '../janela-principal'
import type { LojaSteam } from '../loja-steam'
import type { Overlay } from '../overlay/overlay'
import type { Abertos } from './abertos'
import type { Conquistas } from './conquistas'
import type { Entrada } from './entrada'
import type { Imagens } from './imagens'
import type { JogosDaqui } from './jogos'
import type { ParteDosSaves } from './saves'
import type { Social } from './social'

/** Servidor do Kymera. Com a variável vazia, o login não aparece. */
export const SERVIDOR = process.env.KYMERA_SERVIDOR ?? 'https://kymera.ornsoft.com.br/api'
export const PREFIXO_STEAM = 'steam:'

/**
 * O processo principal, dividido por assunto. Cada parte recebe esta lista e fala com as outras por ela. Um construtor
 * só pode usar as que `registrarJogos` já montou antes dele. O que roda depois, como `registrar`, pode usar todas.
 */
export interface Partes {
  conta: Conta
  loja: LojaSteam
  /** Entrar, sair e trocar de conta. */
  entrada: Entrada
  /** A biblioteca deste computador e os jogos das lojas. */
  jogos: JogosDaqui
  /** O que está aberto agora e quanto tempo faz. */
  abertos: Abertos
  /** Conquistas da Steam, do Kymera e do RetroAchievements. */
  conquistas: Conquistas
  saves: ParteDosSaves
  /** Amigos, conversas, servidores, voz e partidas. */
  social: Social
  imagens: Imagens
  overlay: Overlay
  /** A configuração do contador de FPS para um jogo que vai abrir, ou nulo se este sistema não o tiver. */
  prepararFps(): string | null
}

export const buscar = (url: string, opcoes?: RequestInit) => net.fetch(url, opcoes)

export const nosDados = (nome: string) => join(app.getPath('userData'), nome)
export const arquivoDe = (nome: string, conta: string | null) => arquivoDaConta(app.getPath('userData'), nome, conta)

/** Sem ninguém na conta, nada de quem saiu aparece. Sem servidor, o Kymera funciona sem conta. */
export const ninguemEntrou = (conta: Conta) => SERVIDOR !== '' && !conta.conectada

/** A interface pede cada ação pelo nome, e só as da lista existem. `barrar` devolve o motivo para nem tentar. */
export function atenderAcoes<T extends object>(
  canal: string,
  acoes: readonly (keyof T)[],
  alvo: T,
  barrar?: () => Resultado | null
): void {
  atender(canal, (_, pedida: unknown, ...dados: unknown[]) => {
    const acao = acoes.find((a) => a === pedida)
    if (!acao) throw new Error('Ação desconhecida.')
    return barrar?.() ?? (alvo[acao] as (...dados: unknown[]) => unknown).apply(alvo, dados)
  })
}

/** Abre a janela do sistema para a pessoa escolher um arquivo ou uma pasta. */
export async function escolherNoSistema(opcoes: OpenDialogOptions): Promise<string | null> {
  const janela = janelaPrincipal()
  if (!janela) return null
  const { filePaths } = await dialog.showOpenDialog(janela, opcoes)
  return filePaths[0] ?? null
}
