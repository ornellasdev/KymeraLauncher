import { CANAIS } from '../../compartilhado/api'
import { ACOES_DO_OVERLAY } from '../../compartilhado/overlay'
import { limparAmbiente } from '../comando'
import { enviarAPrincipal as enviar, janelaPrincipal, mostrarKymera } from '../janela-principal'
import { descobrirSistema, procurarFerramentas } from '../linux'
import { Medidor } from '../overlay/desempenho'
import { Janelas } from '../overlay/janelas'
import { MangoHud } from '../overlay/mangohud'
import { Overlay } from '../overlay/overlay'
import { JanelasDeFora } from '../overlay/processo'
import { atenderAcoes, nosDados, type Partes } from './comum'

/** O overlay por cima do jogo e o que ele mostra de desempenho. */
export function criarOverlay(partes: Partes): Pick<Partes, 'overlay' | 'prepararFps'> {
  const mangohud = process.platform === 'linux' ? new MangoHud(nosDados('fps')) : null
  // No Wayland, só o XWayland deixa uma janela ficar por cima das outras.
  const wayland = process.platform === 'linux' && Boolean(process.env.WAYLAND_DISPLAY)
  const medidor = new Medidor(
    (desempenho) => overlay.medir(desempenho),
    async () => (await mangohud?.ler()) ?? null
  )
  const overlay: Overlay = new Overlay({
    arquivo: nosDados('overlay.json'),
    wayland,
    indisponivel: wayland && !process.env.DISPLAY,
    criarJanelas: (avisos, aoCair) =>
      wayland ? new JanelasDeFora(avisos, partes.imagens.responder, aoCair) : new Janelas(avisos),
    medidor,
    verFps: () =>
      mangohud && {
        instalado: procurarFerramentas(limparAmbiente(process.env), []).mangohud,
        opcoesDaSteam: mangohud.opcoesDaSteam,
        sistema: descobrirSistema()
      },
    aoMudar: (estado) => enviar(CANAIS.overlayMudou, estado),
    aoGuardar: ({ ligado, geral, jogos }) => mangohud?.preparar(ligado && [geral, ...Object.values(jogos)].some((a) => a.fps)),
    aoMudarVez: (vez) => {
      void mangohud?.limpar()
      // Atrás do jogo, a interface ficaria lenta para contar quem está falando.
      janelaPrincipal()?.webContents.setBackgroundThrottling(!vez.ativo)
      enviar(CANAIS.overlayVez, vez)
    },
    aoPedir: (pedido) => enviar(CANAIS.overlayPediu, pedido),
    aoSinalizar: (janela, sinal) => enviar(CANAIS.overlaySinalizou, { janela, sinal }),
    mostrarKymera
  })
  atenderAcoes(CANAIS.overlay, ACOES_DO_OVERLAY, overlay)
  return {
    overlay,
    prepararFps: () => {
      mangohud?.preparar(true)
      return mangohud?.configuracao ?? null
    }
  }
}
