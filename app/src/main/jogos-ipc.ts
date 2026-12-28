import { clipboard, shell } from 'electron'
import { CANAIS } from '../compartilhado/api'
import { atender } from './canais'
import { Conta } from './conta'
import { LojaSteam } from './loja-steam'
import type { Overlay } from './overlay/overlay'
import { Abertos } from './partes/abertos'
import { registrarAdicionar } from './partes/adicionar'
import { cofre } from './partes/cofre'
import { buscar, nosDados, SERVIDOR, type Partes } from './partes/comum'
import { Conquistas } from './partes/conquistas'
import { Entrada } from './partes/entrada'
import { Imagens } from './partes/imagens'
import { JogosDaqui } from './partes/jogos'
import { criarOverlay } from './partes/overlay'
import { registrarPagina } from './partes/pagina'
import { ParteDosSaves } from './partes/saves'
import { Social } from './partes/social'

/** O máximo que o Kymera espera pelo servidor ao fechar. */
const ESPERA_AO_FECHAR_MS = 1500

interface Jogos {
  algumAberto(): boolean
  /** Abre a partida de um link, agora ou quando a pessoa entrar na conta. */
  abrirPartida(codigo: string): void
  /** O que aparece por cima do jogo. */
  overlay: Overlay
  /** O overlay e o que vem da Steam estavam no idioma anterior. */
  idiomaMudou(): void
  /** Avisa os amigos de que o Kymera vai fechar. Demora pouco mesmo sem internet. */
  despedir(): Promise<void>
}

/** Monta as partes do processo principal e passa a responder à interface. */
export function registrarJogos(): Jogos {
  const partes = {} as Partes
  partes.conta = new Conta({
    arquivo: nosDados('conta.json'),
    servidor: SERVIDOR,
    cofre,
    abrirNavegador: (endereco) => shell.openExternal(endereco),
    buscar,
    aoReceberJogos: () => void partes.conquistas.atualizar(),
    aoMudar: () => partes.entrada.mudou()
  })
  partes.loja = new LojaSteam(buscar)
  partes.imagens = new Imagens(partes)
  Object.assign(partes, criarOverlay(partes))
  partes.jogos = new JogosDaqui(partes)
  partes.abertos = new Abertos(partes)
  partes.conquistas = new Conquistas(partes)
  partes.saves = new ParteDosSaves(partes)
  partes.social = new Social(partes)
  partes.entrada = new Entrada(partes)

  // Com todas prontas, elas começam a trabalhar.
  partes.jogos.registrar()
  registrarAdicionar(partes)
  registrarPagina(partes)
  partes.conquistas.registrar()
  partes.saves.registrar()
  partes.social.registrar()
  partes.imagens.registrar()
  partes.entrada.registrar()
  partes.abertos.registrar()
  atender(CANAIS.copiarTexto, (_, texto: unknown) => clipboard.writeText(String(texto)))

  const { abertos, conquistas, loja, overlay, social } = partes
  return {
    algumAberto: () => abertos.sessoes.algumaAberta,
    abrirPartida: social.abrirPartida,
    overlay,
    idiomaMudou: () => {
      void social.voz.despedir()
      overlay.abrirDeNovo()
      loja.esquecer()
      // Os nomes das conquistas também vêm da Steam no idioma da pessoa.
      conquistas.esquecer()
      void conquistas.atualizar()
    },
    despedir: () =>
      Promise.race([social.despedir(), new Promise<void>((pronto) => setTimeout(pronto, ESPERA_AO_FECHAR_MS))])
  }
}
