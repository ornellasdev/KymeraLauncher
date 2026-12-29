import type { Carregamento, ConquistaFeita, ConquistaNaTela, Conquistas, ResultadoConquistas } from '@app/compartilhado/api'
import { t } from '@app/compartilhado/idioma'
import { emParalelo, emPartes } from '@app/compartilhado/paralelo'
import { conquistasNaTela, feitasNaTela } from '@app/compartilhado/progresso'
import { enderecoDoIcone } from '@app/main/loja-steam'
import { Avisos } from './avisos'
import { appIdDe, PREFIXO_STEAM, type DadosDaConta, type JogoDaConta, type Partes } from './tipos'

/** O máximo que o servidor aceita por pedido de conquistas. */
const JOGOS_POR_PEDIDO = 20
const PEDIDOS_JUNTOS = 3
const JOGOS_JUNTOS = 6
const JOGOS_POR_AVISO = 10
/** Com tantas falhas seguidas, o servidor está fora do ar e a busca fica para depois. */
const FALHAS_SEGUIDAS = 3

/** Por jogo, com quantas conquistas havia na consulta. Se o número mudar, há novas. */
export type Colecao = Record<string, { feitas: number; lista: Omit<ConquistaFeita, 'jogo'>[] }>

/** As conquistas da pessoa. Busca aos poucos as que faltam. */
export class ConquistasDoCelular {
  readonly mudaram = new Avisos<ConquistaFeita[]>()
  readonly carregamentoMudou = new Avisos<Carregamento | null>()
  /** As contagens já chegaram, então o nível está certo. */
  nivelPronto = false
  private colecao: Colecao = {}
  private carregamento: Carregamento | null = null
  /** Sessão que está buscando conquistas agora. */
  private buscando: string | null = null

  constructor(private readonly partes: Partes) {}

  avisar(): void {
    this.mudaram.enviar(this.naTela())
  }

  async verColecao(): Promise<ConquistaFeita[]> {
    await this.partes.conta.pronto
    return this.naTela()
  }

  async verCarregamento(): Promise<Carregamento | null> {
    return this.carregamento
  }

  async ver(id: string): Promise<ResultadoConquistas> {
    const { conta, saves, servidor } = this.partes
    const doComputador = saves.progresso.find((p) => p.chave === id)
    if (doComputador) return { ok: true, conquistas: conquistasNaTela(doComputador) }
    const { sessao } = conta
    if (!sessao) return { ok: false, erro: t('Entre na sua conta para ver as conquistas.') }
    try {
      return { ok: true, conquistas: (await this.listar(appIdDe(id), sessao)).conquistas }
    } catch (erro) {
      await servidor.conferirSessao(erro, sessao)
      return { ok: false, erro: servidor.mensagem(erro) }
    }
  }

  carregar(colecao: Colecao | null, conquistas: DadosDaConta['conquistas'] | undefined): void {
    this.nivelPronto = Object.keys(conquistas ?? {}).length > 0
    this.colecao = colecao ?? {}
  }

  esquecer(): void {
    this.mudarCarregamento(null)
    this.colecao = {}
  }

  /** A conta da Steam mudou, e as conquistas eram da anterior. */
  recomecar(): void {
    this.colecao = {}
    this.nivelPronto = false
  }

  mostrarNivel(): void {
    if (this.nivelPronto) return
    this.nivelPronto = true
    this.partes.conta.avisar()
  }

  /** Busca aos poucos o que falta: capas, contagens e cada conquista. Para em segundo plano. */
  async completar(): Promise<void> {
    const { conta, biblioteca, saves, visivel } = this.partes
    const { sessao } = conta
    if (!sessao || this.buscando === sessao) return
    void saves.atualizarSeLigado()
    this.buscando = sessao
    const continuar = () => conta.sessao === sessao && visivel()
    const conquistas = async () => {
      await this.contar(sessao, continuar)
      await this.completarColecao(sessao, continuar)
      if (this.buscando === sessao) this.mudarCarregamento(null)
    }
    await Promise.all([biblioteca.completarImagens(continuar), conquistas()])
    if (this.buscando === sessao) this.buscando = null
  }

  private mudarCarregamento(carregamento: Carregamento | null): void {
    this.carregamento = carregamento
    this.carregamentoMudou.enviar(carregamento)
  }

  private naTela(): ConquistaFeita[] {
    const { retro, saves } = this.partes
    const daSteam = Object.entries(this.colecao).flatMap(([appId, { lista }]) =>
      // As versões até a 0.20.0 guardavam o endereço antigo dos ícones.
      lista.map((c) => ({ ...c, icone: c.icone && enderecoDoIcone(appId, c.icone), jogo: PREFIXO_STEAM + appId }))
    )
    return [...daSteam, ...saves.progresso.flatMap((total) => feitasNaTela(total.chave, total)), ...retro.colecao()]
  }

  /** `comRaridade` é falso quando a Steam não disse a raridade, ou quando nem foi consultada. */
  private async listar(
    appId: string,
    sessao: string,
    pedirRaridade = true
  ): Promise<{ conquistas: ConquistaNaTela[]; comRaridade: boolean }> {
    const { loja, servidor } = this.partes
    const [{ conquistas }, raridades] = await Promise.all([
      servidor.pedir<{ conquistas: Omit<ConquistaNaTela, 'raridade'>[] }>(`/eu/conquistas/${appId}`, sessao),
      pedirRaridade ? loja.raridades(appId).catch(() => null) : null
    ])
    return {
      conquistas: conquistas.map((c) => ({
        ...c,
        icone: c.icone && enderecoDoIcone(appId, c.icone),
        raridade: (c.nome !== null && raridades?.get(c.nome)) || null
      })),
      comRaridade: raridades !== null
    }
  }

  /** Elas aparecem juntas no fim, para o nível não ir subindo na tela. */
  private async contar(sessao: string, continuar: () => boolean): Promise<void> {
    const { biblioteca, conta, servidor } = this.partes
    const pendentes = biblioteca.maisJogados().filter(
      (j) => j.minutosJogados > 0 && conta.dados?.conquistas[j.appId]?.minutosJogados !== j.minutosJogados
    )
    const novas: DadosDaConta['conquistas'] = {}
    let falhou = false
    const mostrar = () => {
      const feitos = Object.keys(novas).length
      if (pendentes.length > 0) this.mudarCarregamento({ etapa: 'contagem', feitos, total: pendentes.length })
    }
    const consultar = async (parte: JogoDaConta[]): Promise<boolean> => {
      if (!continuar()) return false
      try {
        const { conquistas } = await servidor.pedir<{ conquistas: Record<string, Conquistas | null> }>(
          `/eu/conquistas?jogos=${parte.map((j) => j.appId).join(',')}`,
          sessao
        )
        for (const { appId, minutosJogados } of parte) {
          // Quem ficou de fora da resposta é consultado de novo.
          const doJogo = conquistas[appId]
          if (doJogo !== undefined) {
            novas[appId] = { minutosJogados, feitas: doJogo?.feitas ?? 0, total: doJogo?.total ?? 0 }
          }
        }
        if (conta.sessao === sessao) mostrar()
      } catch (erro) {
        // O perfil funciona sem as conquistas, então a falha não vira aviso.
        console.error('Conquistas:', erro)
        falhou = true
      }
      return !falhou
    }
    mostrar()
    await emParalelo(emPartes(pendentes, JOGOS_POR_PEDIDO), PEDIDOS_JUNTOS, consultar)
    // A Steam às vezes falha em alguns jogos. Sem eles, o nível apareceria menor.
    const semResposta = pendentes.filter(({ appId }) => !novas[appId])
    if (!falhou) await emParalelo(emPartes(semResposta, JOGOS_POR_PEDIDO), PEDIDOS_JUNTOS, consultar)
    // Em segundo plano a contagem para no meio, e recomeça quando a pessoa volta.
    if (!conta.dados || !continuar()) return
    if (Object.keys(novas).length > 0) {
      conta.somarConquistas(novas)
      biblioteca.avisar()
    }
    this.mostrarNivel()
  }

  private async completarColecao(sessao: string, continuar: () => boolean): Promise<void> {
    const { biblioteca, conta } = this.partes
    const feitasEm = (appId: string) => conta.dados?.conquistas[appId]?.feitas ?? 0
    const faltam = biblioteca.maisJogados().filter(
      ({ appId }) => feitasEm(appId) > 0 && this.colecao[appId]?.feitas !== feitasEm(appId)
    )
    let feitos = 0
    let falhas = 0
    let novos = 0
    let semRaridade = 0
    const guardar = () => {
      conta.salvar('colecao', this.colecao)
      this.avisar()
    }
    const mostrar = () => {
      if (faltam.length > 0) this.mudarCarregamento({ etapa: 'detalhes', feitos, total: faltam.length })
    }
    if (!continuar()) return
    mostrar()
    await emParalelo(faltam, JOGOS_JUNTOS, async ({ appId }) => {
      if (!continuar()) return false
      const feitas = feitasEm(appId)
      try {
        // Cada falha pode ser uma espera longa, então os outros jogos seguem sem a raridade.
        const pedirRaridade = semRaridade < FALHAS_SEGUIDAS
        const { conquistas, comRaridade } = await this.listar(appId, sessao, pedirRaridade)
        semRaridade = comRaridade ? 0 : semRaridade + 1
        if (conta.sessao !== sessao) return false
        const lista = conquistas.flatMap(({ nome, descricao, icone, feita, feitaEm, raridade }) =>
          feita && nome !== null ? [{ nome, descricao, icone, feitaEm, raridade }] : []
        )
        // Sem a raridade, o jogo é consultado de novo na próxima vez.
        this.colecao = { ...this.colecao, [appId]: { feitas: comRaridade ? feitas : -1, lista } }
        falhas = 0
        feitos++
        mostrar()
        // O primeiro aparece logo, para a tela não ficar vazia.
        if (++novos === 1 || novos % JOGOS_POR_AVISO === 0) guardar()
        return true
      } catch {
        return ++falhas < FALHAS_SEGUIDAS
      }
    })
    if (conta.sessao === sessao && novos % JOGOS_POR_AVISO !== 0) guardar()
  }
}
