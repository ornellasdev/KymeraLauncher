import {
  ACOES_DAS_ETAPAS,
  CANAIS,
  PROVEDORES,
  type ContaNaTela,
  type Provedor,
  type RespostaDoGuard,
  type Resultado,
  type ResultadoLogin
} from '../../compartilhado/api'
import { fecharAvisosDeAmizade } from '../avisos-de-amizade'
import { fecharAvisosDeConquista } from '../avisos-de-conquista'
import { fecharAvisosDePartida } from '../avisos-de-partida'
import { atender } from '../canais'
import { enviarAPrincipal as enviar } from '../janela-principal'
import { DuasEtapas } from '../duas-etapas'
import { atenderAcoes, type Partes } from './comum'

/** Entrar, sair, trocar de conta e o que muda no resto do Kymera com isso. */
export class Entrada {
  private aberta: string | null = null

  constructor(private readonly partes: Partes) {}

  registrar(): void {
    const { conta, conquistas } = this.partes
    /** Lê a conta salva. Enquanto isso, não dá para saber se é preciso entrar. */
    const carregada = conta.carregar()
    void carregada.then(() => conquistas.abrirRetro())
    void carregada.then(() => conta.atualizar()).then(() => conquistas.atualizar())

    atender(CANAIS.verConta, async (): Promise<ContaNaTela> => {
      await carregada
      void conta.buscarProvedores()
      return conta.naTela()
    })
    atender(CANAIS.entrar, async (_, pedido: unknown): Promise<ResultadoLogin> => {
      const provedor = PROVEDORES.find((p) => p === pedido)
      if (!provedor || provedor === 'email') return { ok: false, erro: 'Opção inválida.' }
      return this.mudar(() => conta.entrar(provedor))
    })
    atender(CANAIS.pedirCodigoEmail, (_, email: unknown, humano: unknown) =>
      conta.pedirCodigoEmail(String(email), typeof humano === 'string' ? humano : null)
    )
    atender(CANAIS.entrarComEmail, (_, numero: unknown) => this.mudar(() => conta.entrarComEmail(String(numero))))
    atender(CANAIS.confirmarEtapa, (_, codigo: unknown) => this.mudar(() => conta.confirmarEtapa(String(codigo))))
    atender(CANAIS.pedirCodigoDaEtapa, () => conta.pedirCodigoDaEtapa())
    atender(CANAIS.conferirGuard, async () => {
      let resposta: RespostaDoGuard = 'esperando'
      await this.mudar(async () => {
        resposta = await conta.conferirGuard()
        return { ok: true }
      })
      return resposta
    })
    atender(CANAIS.cancelarEtapa, () => conta.cancelarEtapa())
    atenderAcoes(CANAIS.etapas, ACOES_DAS_ETAPAS, new DuasEtapas({ pedir: (...pedido) => conta.pedirComSessao(...pedido) }))
    atender(CANAIS.juntarContas, () => this.mudar(() => conta.juntar()))
    atender(CANAIS.desligarLogin, (_, pedido: unknown) => {
      const provedor: Provedor | undefined = PROVEDORES.find((p) => p === pedido)
      if (!provedor) return { ok: false, erro: 'Opção inválida.' }
      return this.mudar(() => conta.desligarLogin(provedor))
    })
    atender(CANAIS.escolherNome, (_, nome: unknown) => conta.escolherNome(String(nome)))
    atender(CANAIS.editarPerfil, (_, mudancas: unknown) => conta.editarPerfil(Object(mudancas)))
    atender(CANAIS.cancelarEntrada, () => conta.cancelar())
    atender(CANAIS.sair, () => {
      // Os pedidos já levam a sessão, então a saída não precisa esperar. Ela só é encerrada depois deles.
      const { sessao } = conta
      const despedidas = this.partes.social.despedir()
      if (sessao) void despedidas.then(() => conta.encerrar(sessao))
      this.sair()
    })
    atender(CANAIS.sairDosOutros, () => conta.sairDosOutros())
    atender(CANAIS.apagarDadosDeAmigos, async (): Promise<Resultado> => {
      const { social, saves } = this.partes
      const apagado = await social.amigos.apagar()
      if (apagado.ok) {
        await saves.saves.desligar()
        await conquistas.retro.esquecer()
        this.sair()
      }
      return apagado
    })
  }

  /** A pessoa entrou, saiu ou recebeu dados novos do servidor. */
  mudou(): void {
    const { conta, jogos, social, saves, conquistas } = this.partes
    const anterior = this.aberta
    this.aberta = conta.id
    if (anterior !== null && (!conta.conectada || anterior !== conta.id)) this.limpar()
    jogos.trocarBiblioteca()
    enviar(CANAIS.contaMudou, conta.naTela())
    social.ligar(conta.conectada)
    void saves.saves.usarConta().then(() => saves.comecar())
    conquistas.abrirRetro()
    jogos.avisar()
    // A coleção só aparece com a conta aberta.
    conquistas.avisar()
  }

  /** Tira o que é de quem saiu dos avisos, do overlay e das chamadas. */
  private limpar(): void {
    const { social, conquistas, overlay } = this.partes
    social.fecharAviso()
    fecharAvisosDeAmizade()
    fecharAvisosDePartida()
    fecharAvisosDeConquista()
    overlay.esquecerAvisos()
    conquistas.esquecer()
    void social.voz.despedir()
  }

  private sair(): void {
    this.limpar()
    this.partes.conta.sair()
  }

  /** Faz algo que pode trocar a conta da Steam e deixa a biblioteca de acordo com ela. */
  private async mudar<R extends ResultadoLogin>(fazer: () => Promise<R>): Promise<R | Resultado> {
    const { conta, jogos, conquistas } = this.partes
    const { sessao, steamId } = conta
    const resultado = await fazer()
    if (conta.sessao === sessao && conta.steamId === steamId) return resultado
    // A busca em andamento era da sessão anterior.
    conquistas.pararBusca()
    if (conta.steamId === steamId) {
      void conquistas.atualizar()
      return resultado
    }
    // A coleção é da conta anterior.
    conquistas.colecao.apagar()
    jogos.atualizarSteam()
    jogos.avisar()
    if (!conta.steamId) return resultado
    void conquistas.atualizar()
    if (jogos.biblioteca.steam.ativa) return resultado
    const ativada = jogos.eAvisar(jogos.biblioteca.ativarSteam())
    return resultado.ok ? ativada : resultado
  }
}
