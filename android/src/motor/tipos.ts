import type {
  AssinaturaNaTela,
  ApiDoGuard,
  ApiKymera,
  Conquistas,
  LoginNaTela,
  Verificacao,
  VersaoAnterior
} from '@app/compartilhado/api'
import type { Idioma } from '@app/compartilhado/idioma'
import type { QuemVeRedes, Redes } from '@app/compartilhado/redes'
import type { Motor as MotorDeAtualizacao } from '@app/main/atualizacao'
import type { LojaSteam } from '@app/main/loja-steam'
import type { Partidas } from '@app/main/partidas'
import type { Retro } from '@app/main/retro'
import type { AmigosDoCelular } from './amigos'
import type { Biblioteca } from './biblioteca'
import type { Celular } from './celular'
import type { ConquistasDoCelular } from './conquistas'
import type { ContaDoCelular } from './conta'
import type { Guard } from './guard'
import type { Guarda } from './guarda'
import type { ApiDosSavesNoCelular, Saves } from './saves'
import type { Servidor } from './servidor'

export const PREFIXO_STEAM = 'steam:'
/** Serve aos jogos que saíram da loja, que não respondem mais com o endereço das imagens. */
const IMAGENS_STEAM = 'https://cdn.cloudflare.steamstatic.com/steam/apps'
export const capaNaSteam = (appId: string) => `${IMAGENS_STEAM}/${appId}/library_600x900.jpg`
export const arteNaSteam = (appId: string) => `${IMAGENS_STEAM}/${appId}/library_hero.jpg`
export const appIdDe = (id: string) => id.slice(PREFIXO_STEAM.length)

/** O que o celular faz do que o aplicativo de computador faz. */
export type ApiDoCelular = Pick<
  ApiKymera,
  | 'listarJogos'
  | 'aoMudarJogos'
  | 'favoritarJogo'
  | 'abrirJogo'
  | 'verConquistas'
  | 'verColecao'
  | 'aoMudarColecao'
  | 'verCarregamento'
  | 'aoMudarCarregamento'
  | 'verConta'
  | 'aoMudarConta'
  | 'entrar'
  | 'pedirCodigoEmail'
  | 'entrarComEmail'
  | 'escolherNome'
  | 'editarPerfil'
  | 'confirmarEtapa'
  | 'pedirCodigoDaEtapa'
  | 'conferirGuard'
  | 'cancelarEtapa'
  | 'etapas'
  | 'juntarContas'
  | 'desligarLogin'
  | 'cancelarEntrada'
  | 'apagarDadosDeAmigos'
  | 'verAmigos'
  | 'aoMudarAmigos'
  | 'aoReceberPedido'
  | 'adicionarAmigo'
  | 'aceitarAmigo'
  | 'desfazerAmigo'
  | 'copiarCodigo'
  | 'trocarCodigo'
  | 'verConversas'
  | 'aoMudarConversas'
  | 'lerConversa'
  | 'enviarMensagem'
  | 'anexos'
  | 'aoMudarAnexos'
  | 'marcarLida'
  | 'apagarMensagem'
  | 'editarMensagem'
  | 'reagirNaConversa'
  | 'servidores'
  | 'administracao'
  | 'protecao'
  | 'perfis'
  | 'backlog'
  | 'relatos'
  | 'partidas'
  | 'aoMudarPartidas'
  | 'aoMudarPartida'
  | 'pegarPartida'
  | 'aoReceberPartida'
  | 'pagina'
  | 'retro'
  | 'aoMudarRetro'
  | 'aoMudarServidores'
  | 'pegarConvite'
  | 'aoReceberConvite'
  | 'aoMudarSaves'
  | 'aoMudarCanal'
  | 'voz'
  | 'aoMudarVoz'
  | 'aoAvisarVoz'
  | 'copiarTexto'
  | 'sair'
  | 'sairDosOutros'
  | 'verAtualizacao'
  | 'procurarAtualizacao'
  | 'baixarAtualizacao'
  | 'instalarAtualizacao'
  | 'aoMudarAtualizacao'
  | 'verNovidades'
  | 'novidadesVistas'
  | 'mudarIdioma'
> & { saves: ApiDosSavesNoCelular; guard: ApiDoGuard }

export interface JogoDaConta {
  appId: string
  nome: string
  minutosJogados: number
  ultimaVez: string | null
}

export interface DadosDaConta {
  perfil: {
    /** Falta nas contas salvas até a versão 0.16.0. */
    id?: string
    /** `null` para quem não ligou a Steam. */
    steamId: string | null
    nome: string
    avatar: string | null
    logins?: LoginNaTela[]
    semNome?: boolean
    /** Faltam nas contas salvas até a versão 0.20.0. */
    fotoEscolhida?: boolean
    descricao?: string
    fundo?: string | null
    /** Faltam nas contas salvas até a versão 0.48.0. */
    redes?: Redes
    redesPara?: QuemVeRedes
    /** Faltam nas contas salvas até a versão 0.23.0. */
    administra?: boolean
    assinatura?: AssinaturaNaTela | null
    /** Falta nas contas salvas até a versão 0.31.0. */
    verificacao?: Verificacao | null
  }
  /** `null` quando os detalhes de jogos da conta são privados na Steam. */
  jogos: JogoDaConta[] | null
  /** Por jogo, com o tempo de jogo da consulta. O total é zero nos que não têm conquistas. */
  conquistas: Record<string, Conquistas & { minutosJogados: number }>
}

export interface Opcoes {
  /** Endereço do servidor do Kymera, sem barra no fim. */
  servidor: string
  guarda: Guarda
  celular: Celular
  buscar(url: string, opcoes?: RequestInit): Promise<Response>
  /** Abre a página por cima do aplicativo, no navegador da pessoa. */
  abrirPagina(endereco: string): Promise<void>
  /** Guarda o idioma e abre o aplicativo de novo. */
  mudarIdioma(idioma: Idioma): Promise<void>
  /** Falhas que não têm uma ação da pessoa esperando a resposta. */
  aoFalhar(erro: string): void
  /** O login feito no navegador é de outra conta da pessoa. Falta ela confirmar com `juntarContas`. */
  aoPrecisarJuntar(): void
  versao: string
  /** Novidades da versão aberta. */
  novidades: string[]
  anteriores: VersaoAnterior[]
  atualizador: MotorDeAtualizacao
  abrirSoquete?(endereco: string): WebSocket
  /** Falso com o aplicativo em segundo plano, quando nada deve gastar bateria. */
  visivel?(): boolean
}

/**
 * O motor, dividido por assunto. Cada parte recebe esta lista e fala com as outras por ela. Um construtor só pode usar
 * as que o `Motor` já montou antes dele.
 */
export interface Partes {
  opcoes: Opcoes
  /** Os pedidos à internet, com ou sem a sessão. */
  servidor: Servidor
  loja: LojaSteam
  /** Entrar, sair, o perfil e a sessão. */
  conta: ContaDoCelular
  guard: Guard
  biblioteca: Biblioteca
  conquistas: ConquistasDoCelular
  amigos: AmigosDoCelular
  partidas: Partidas
  saves: Saves
  retro: Retro
  /** Falso em segundo plano. */
  visivel(): boolean
  /** Liga ou desliga o que recebe avisos do servidor na hora. */
  ligarAvisosNaHora(ligado: boolean): void
}
