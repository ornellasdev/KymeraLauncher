import { dirname } from 'node:path'
import { app, shell } from 'electron'
import { CANAIS, type Jogo, type Resultado } from '../../compartilhado/api'
import type { JogoDaqui } from '../amigos'
import { atender } from '../canais'
import { lerEmuladorAberto } from '../emulador-aberto'
import type { JogoBattleNet, JogoEpic } from '../lojas'
import { acompanharAbertos, PorFora } from '../por-fora'
import { Sessoes } from '../sessoes'
import type { JogoSteamNaLista } from '../steam'
import { lerJogoAbertoNaSteam } from '../steam-aberto'
import { continuaNaPasta } from '../vigia'
import { ninguemEntrou, PREFIXO_STEAM, SERVIDOR, type Partes } from './comum'
import { abrirJogoAdicionado, iniciarProcesso } from './programas'

const INTERVALO_CONTAGEM_MS = 60_000
const INTERVALO_STEAM_MS = 20_000
const INTERVALO_EMULADOR_MS = 20_000
/** Entre fechar um jogo da Steam e perguntar as horas e as conquistas à conta. */
const ESPERA_DA_CONTA_MS = 60_000

/** O arquivo do jogo pode só abrir outro programa. A pasta de um emulador vale para todos os jogos dele. */
const continuarNoWindows = ({ tipo, executavel }: Jogo, desde: number) =>
  tipo === 'emulador' || process.platform !== 'win32' ? undefined : () => continuaNaPasta(dirname(executavel), desde)

/** Abre os jogos e acompanha os que estão abertos, mesmo os que a pessoa abriu fora do Kymera. */
export class Abertos {
  readonly sessoes: Sessoes
  /** Jogo que a Steam está rodando neste computador. */
  naSteam: string | null = null
  private naSteamDesde = 0
  /** Jogo adicionado à mão que está sendo contado porque a Steam o abriu. */
  private contadoPelaSteam: string | null = null
  private esperaDaConta: NodeJS.Timeout | undefined
  /** Hora em que cada jogo aberto por fora apareceu. */
  private readonly vistos = new Map<string, number>()
  /** O número na Steam do último jogo de fora dela, para os amigos verem a capa e o ícone. */
  private procurado: { id: string; appId: string | null } | null = null

  constructor(private readonly partes: Partes) {
    this.sessoes = new Sessoes({
      registrar: (id, segundos, quando) => partes.jogos.registrarTempo(id, segundos, quando),
      aoMudar: () => {
        partes.jogos.avisar()
        partes.social.amigos.algoMudou()
        void partes.saves.lerSaves()
      },
      aoTerminar: (id, desde) => {
        const { saves } = partes
        // Se ele acabou de aprender onde o save fica, as conquistas já saem dessa pasta.
        void saves.saves.jogoFechou(id, desde).then(() => saves.lerSaves())
        void saves.lerSaves().then(() => partes.jogos.progresso.sincronizar())
      }
    })
  }

  registrar(): void {
    const { jogos, conquistas, saves } = this.partes
    atender(CANAIS.abrirJogo, (_, pedido: unknown) => this.abrir(String(pedido)))

    setInterval(() => {
      this.sessoes.contarTodas()
      void saves.lerSaves()
    }, INTERVALO_CONTAGEM_MS)
    app.on('before-quit', () => this.sessoes.contarTodas())

    const porFora = new PorFora({
      jogos: () => this.adicionados(),
      dasLojas: () => this.dasLojas(),
      rodando: (id) => this.sessoes.rodando(id),
      comecar: (id) => {
        this.vistos.set(id, Date.now())
        this.sessoes.comecar(id)
      },
      terminar: (id) => {
        const jogo = jogos.biblioteca.buscar(id)
        const desde = this.vistos.get(id) ?? Date.now()
        const pasta = jogos.dasLojas.find((j) => j.id === id)?.pasta
        this.sessoes.fechou(id, jogo ? continuarNoWindows(jogo, desde) : pasta ? () => continuaNaPasta(pasta, desde) : undefined)
      }
    })
    acompanharAbertos(
      (abertos) => void porFora.receber(abertos),
      () => this.adicionados().length > 0 || this.dasLojas().length > 0
    )
    void this.verSteam()
    setInterval(() => void this.verSteam(), INTERVALO_STEAM_MS)
    // Sem o RetroAchievements ligado, os programas abertos não são olhados.
    setInterval(() => {
      const { retro } = conquistas
      if (retro.ligada) void lerEmuladorAberto().then((emulador) => retro.mudarEmulador(emulador))
    }, INTERVALO_EMULADOR_MS)
  }

  /** O jogo de agora, como os amigos o veem. */
  jogoAberto(): JogoDaqui | null {
    const id = this.sessoes.atual ?? (this.naSteam && PREFIXO_STEAM + this.naSteam)
    // O jogo oculto da biblioteca também não aparece para os amigos.
    const jogo = this.partes.jogos.listar().find((j) => j.id === id)
    if (jogo?.origem === 'steam') return { nome: jogo.nome, appId: this.naSteam, desde: this.naSteamDesde }
    if (jogo) return { nome: jogo.nome, appId: this.procurarNaSteam(jogo.id), desde: this.sessoes.desde(jogo.id) ?? Date.now() }
    const { retro } = this.partes.conquistas
    return retro.jogoAberto && { ...retro.jogoAberto, appId: null }
  }

  /** Pergunta à Steam na hora, sem esperar a próxima verificação. */
  async rodandoAgora(id: string): Promise<boolean> {
    return this.sessoes.rodando(id) || id === PREFIXO_STEAM + (await lerJogoAbertoNaSteam())
  }

  private procurarNaSteam(id: string): string | null {
    if (this.procurado?.id !== id) {
      const daqui = this.partes.jogos.instaladosAqui().find((j) => j.id === id && j.origem !== 'emulador')
      this.procurado = { id, appId: daqui ? this.partes.saves.catalogo.naSteam(daqui) : null }
    }
    return this.procurado.appId
  }

  private adicionados(): Jogo[] {
    const { conta, jogos } = this.partes
    return ninguemEntrou(conta) ? [] : jogos.biblioteca.listar().filter((j) => j.tipo !== 'emulador')
  }

  private dasLojas() {
    const { conta, jogos } = this.partes
    return ninguemEntrou(conta) ? [] : jogos.lojasNaBiblioteca()
  }

  private abrir(id: string): Resultado | Promise<Resultado> {
    const { jogos, overlay, prepararFps } = this.partes
    const steam = jogos.buscarSteam(id)
    if (steam) return this.abrirSteam(steam)
    const daLoja = jogos.dasLojas.find((j) => j.id === id)
    if (daLoja?.origem === 'epic') return this.abrirEpic(daLoja)
    if (daLoja?.origem === 'battlenet') return this.abrirBattleNet(daLoja)
    const desde = Date.now()
    if (daLoja) {
      const { pasta } = daLoja
      const continuar = pasta && process.platform === 'win32' ? () => continuaNaPasta(pasta, desde) : undefined
      return this.sessoes.abrir(id, () => iniciarProcesso(daLoja.comando), continuar)
    }
    const jogo = jogos.biblioteca.buscar(id)
    if (!jogo) return { ok: false, erro: 'Esse jogo não está mais na biblioteca.' }
    return this.sessoes.abrir(
      id,
      () => abrirJogoAdicionado(jogo, overlay.contaFps(id) ? prepararFps() : null),
      continuarNoWindows(jogo, desde)
    )
  }

  private async abrirSteam({ appId, instalado }: JogoSteamNaLista): Promise<Resultado> {
    try {
      await shell.openExternal(`steam://${instalado ? 'rungameid' : 'install'}/${appId}`)
    } catch (erro) {
      console.error('Não foi possível chamar a Steam:', erro)
      return { ok: false, erro: 'Não foi possível abrir a Steam.' }
    }
    if (!instalado) return { ok: true }
    const { jogos } = this.partes
    return jogos.eAvisar(jogos.biblioteca.registrarAberturaSteam(appId, new Date()))
  }

  /** Quem abre o jogo é a loja, e a sessão começa quando ele aparece entre os programas abertos. */
  private async abrirEpic({ id, endereco }: JogoEpic): Promise<Resultado> {
    if (this.sessoes.rodando(id)) return { ok: false, erro: 'Esse jogo já está aberto.' }
    try {
      await shell.openExternal(endereco)
    } catch (erro) {
      console.error('Não foi possível chamar a Epic:', erro)
      return { ok: false, erro: 'Não foi possível abrir a Epic Games.' }
    }
    return this.partes.jogos.eAvisar(this.partes.jogos.registrarTempo(id, 0, new Date()))
  }

  private async abrirBattleNet({ id, programa, argumentos, prefixo }: JogoBattleNet): Promise<Resultado> {
    if (this.sessoes.rodando(id)) return { ok: false, erro: 'Esse jogo já está aberto.' }
    // Abrir com um Wine diferente do que a pessoa usa poderia estragar a instalação dela.
    if (prefixo) return { ok: false, erro: 'No Linux, abra este jogo pelo Battle.net. O Kymera percebe e conta as horas.' }
    const falhou = await new Promise<Error | null>((responder) => {
      if (!programa) return responder(new Error('Programa ausente'))
      iniciarProcesso({ programa, argumentos, pasta: dirname(programa), literal: true }).once('error', responder).once('spawn', () => responder(null))
    })
    if (falhou) {
      console.error('Não foi possível chamar o Battle.net:', falhou)
      return { ok: false, erro: 'Não foi possível abrir o Battle.net.' }
    }
    return this.partes.jogos.eAvisar(this.partes.jogos.registrarTempo(id, 0, new Date()))
  }

  private contarPelaSteam(appId: string): void {
    const { jogos, saves } = this.partes
    const jogo = saves.catalogo.aMaoPelaSteam(appId, jogos.instaladosAqui())
    if (!jogo || this.sessoes.rodando(jogo.id)) return
    this.contadoPelaSteam = jogo.id
    this.sessoes.comecar(jogo.id)
  }

  private async verSteam(): Promise<void> {
    const { conta, jogos, saves, social, conquistas } = this.partes
    // Um jogo adicionado à mão também pode ser aberto pela Steam, e o save dele precisa ser guardado.
    const olhar =
      (!SERVIDOR || conta.conectada) &&
      (jogos.biblioteca.steam.ativa || jogos.biblioteca.listar().some((j) => j.tipo !== 'emulador'))
    const appId = olhar ? await lerJogoAbertoNaSteam() : null
    if (appId === this.naSteam) return
    if (this.contadoPelaSteam && this.sessoes.rodando(this.contadoPelaSteam)) {
      // Ao terminar, a sessão também guarda o save.
      this.sessoes.terminar(this.contadoPelaSteam)
    } else if (this.naSteam) void saves.saves.jogoFechou(PREFIXO_STEAM + this.naSteam)
    this.contadoPelaSteam = null
    // A Steam demora um pouco para contar as horas, e é por elas que o Kymera sabe que há conquistas novas.
    if (this.naSteam && conta.conectada) {
      clearTimeout(this.esperaDaConta)
      this.esperaDaConta = setTimeout(() => void conta.atualizar().then(() => conquistas.atualizar()), ESPERA_DA_CONTA_MS)
    }
    this.naSteam = appId
    this.naSteamDesde = Date.now()
    if (appId) this.contarPelaSteam(appId)
    void saves.lerSaves()
    jogos.avisar()
    social.amigos.algoMudou()
  }
}
