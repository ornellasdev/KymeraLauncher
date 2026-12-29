import type { Resultado } from '@app/compartilhado/api'
import { localidade, t } from '@app/compartilhado/idioma'
import type { JogoAbertoNoCelular, JogoDaPlayStore } from './celular'
import type { Partes } from './tipos'

/** O que só existe no celular: os jogos instalados, o jogo aberto e as notificações do Android. */
export class Telefone {
  /** O servidor sabe avisar com o Kymera fechado. */
  private temAvisos = false

  constructor(private readonly partes: Partes) {}

  async listarJogos(): Promise<JogoDaPlayStore[]> {
    const { jogos } = await this.partes.opcoes.celular.listarJogos()
    return jogos.sort((a, b) => a.nome.localeCompare(b.nome, localidade()))
  }

  async abrirJogo(pacote: string): Promise<Resultado> {
    try {
      await this.partes.opcoes.celular.abrirJogo({ pacote })
      return { ok: true }
    } catch {
      return { ok: false, erro: t('Esse jogo não está mais no celular.') }
    }
  }

  async abrirPlayStore(): Promise<Resultado> {
    try {
      await this.partes.opcoes.celular.abrirFora({ endereco: 'https://play.google.com/store/games' })
      return { ok: true }
    } catch {
      return { ok: false, erro: t('Não foi possível abrir a Play Store.') }
    }
  }

  verJogoAberto(): Promise<JogoAbertoNoCelular> {
    return this.partes.opcoes.celular.verJogoAberto()
  }

  async mostrarJogoAberto(mostrar: boolean): Promise<void> {
    const { opcoes, servidor } = this.partes
    if (mostrar) return opcoes.celular.ligarJogoAberto({ servidor: opcoes.servidor })
    await opcoes.celular.desligarJogoAberto()
    // Para o jogo sumir na hora. Sem internet, o servidor o esquece em 7 minutos.
    await servidor.pedirPelaPessoa('POST', '/celular', { jogo: null })
  }

  ligarAvisos(firebase: Parameters<Partes['opcoes']['celular']['ligarAvisos']>[0]['firebase']): void {
    const { celular, servidor } = this.partes.opcoes
    this.temAvisos = true
    // Sem os serviços do Google, o celular só recebe com o Kymera aberto.
    celular.ligarAvisos({ servidor, firebase }).catch((erro) => console.error('Avisos:', erro))
  }

  /** `null` se o servidor ainda não tiver como avisar. */
  async verAvisos(): Promise<{ permitidos: boolean } | null> {
    return this.temAvisos ? this.partes.opcoes.celular.verAvisos() : null
  }

  /** Pergunta na primeira conversa, quando a pessoa entende para que serve. */
  async pedirAvisos(): Promise<void> {
    const { guarda, celular } = this.partes.opcoes
    if (!this.temAvisos || (await guarda.ler('avisos-pedidos'))) return
    await guarda.gravar('avisos-pedidos', true)
    await celular.pedirAvisos()
  }
}
