import { existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { app } from 'electron'
import { CANAIS, PROTOCOLO_CAPA, type JogoNaTela, type Resultado } from '../../compartilhado/api'
import { contagem, ID_DE_LOJA, temProgresso } from '../../compartilhado/progresso'
import { avisarConquista } from '../avisos-de-conquista'
import { Biblioteca } from '../biblioteca'
import { atender } from '../canais'
import { limparAmbiente } from '../comando'
import { enviarAPrincipal as enviar, janelaPrincipal } from '../janela-principal'
import { prefixoDoJogo, procurarFerramentas } from '../linux'
import { lerJogosDasLojas, type JogoLoja } from '../lojas'
import { Progresso, type JogoContado } from '../progresso'
import type { JogoInstalado } from '../saves/lugares'
import { encontrarSteam, juntarJogosSteam, lerJogosSteam, maisRecente, ultimaConta, type JogoSteam, type JogoSteamNaLista } from '../steam'
import { arquivoDe, ninguemEntrou, PREFIXO_STEAM, type Partes } from './comum'

/** A biblioteca aberta, os jogos que as lojas instalaram e o progresso dos que não são da Steam. */
export class JogosDaqui {
  readonly biblioteca = new Biblioteca(arquivoDe('biblioteca', null))
  readonly progresso: Progresso
  dasLojas: JogoLoja[] = []
  raizSteam: string | null = null
  private instalados: JogoSteam[] = []
  /** Conta dona da biblioteca aberta. Continua a mesma depois de sair, até alguém entrar. */
  dono: string | null = null

  constructor(private readonly partes: Partes) {
    this.progresso = new Progresso({
      arquivo: arquivoDe('progresso', null),
      jogos: () => this.contados(),
      naBiblioteca: (id) => (ID_DE_LOJA.test(id) ? this.lojaNaBiblioteca(id) : this.biblioteca.buscar(id) !== undefined),
      comDrive: (fazer) => partes.saves.saves.comDrive(fazer),
      aoMudar: () => {
        enviar(CANAIS.jogosMudaram, this.listar())
        partes.conquistas.avisar()
      },
      aoDesbloquear: (conquista, jogo) => avisarConquista(conquista, jogo, partes.overlay)
    })
  }

  registrar(): void {
    if (this.biblioteca.steam.ativa) this.atualizarSteam()
    if (this.biblioteca.lojas.ativa) this.atualizarLojasEAvisar()
    atender(CANAIS.listarJogos, () => this.listar())
    atender(CANAIS.renomearJogo, (_, id: unknown, nome: unknown) =>
      this.eAvisar(this.biblioteca.renomear(String(id), String(nome)))
    )
    atender(CANAIS.removerJogo, (_, id: unknown) => this.remover(String(id)))
    atender(CANAIS.favoritarJogo, (_, id: unknown, favorito: unknown): Resultado => {
      if (!this.listar().some((j) => j.id === id)) {
        return { ok: false, erro: 'Esse jogo não está mais na biblioteca.' }
      }
      return this.eAvisar(this.biblioteca.favoritar(String(id), favorito === true))
    })
    atender(CANAIS.importarJogos, () => this.importar())
    // Quem volta para o Kymera pode ter instalado, removido ou jogado algo nas lojas.
    app.on('browser-window-focus', (_, focada) => {
      if (focada !== janelaPrincipal()) return
      const { conta, social, saves, conquistas } = this.partes
      // O Kymera pode ter aberto sem internet.
      void conta.buscarProvedores()
      social.amigos.voltou()
      void saves.saves.atualizarSeVelha()
      void conquistas.retro.atualizarSeVelho()
      if (this.biblioteca.lojas.ativa) this.atualizarLojasEAvisar()
      if (!this.biblioteca.steam.ativa) return
      const antes = JSON.stringify(this.instalados)
      this.atualizarSteam()
      if (JSON.stringify(this.instalados) !== antes) this.avisar()
    })
  }

  /** Conta à interface, ao overlay e às partidas que a lista mudou. */
  avisar(): void {
    const jogos = this.listar()
    enviar(CANAIS.jogosMudaram, jogos)
    this.partes.overlay.jogoMudou(jogos.find((j) => j.rodando)?.id ?? null)
    this.partes.social.partidas.jogosMudaram()
  }

  eAvisar(resultado: Resultado): Resultado {
    if (resultado.ok) {
      this.progresso.conferir()
      this.avisar()
    }
    return resultado
  }

  registrarTempo(id: string, segundos: number, quando: Date): Resultado {
    const registrado = this.biblioteca.registrarTempo(id, segundos, quando)
    if (registrado.ok) this.progresso.registrar(id, quando)
    return registrado
  }

  daSteam(): JogoSteamNaLista[] {
    return this.biblioteca.steam.ativa ? juntarJogosSteam(this.instalados, this.partes.conta.jogos) : []
  }

  buscarSteam(id: string): JogoSteamNaLista | undefined {
    return id.startsWith(PREFIXO_STEAM)
      ? this.daSteam().find((j) => j.appId === id.slice(PREFIXO_STEAM.length))
      : undefined
  }

  /** A biblioteca como a interface a mostra. */
  listar(): JogoNaTela[] {
    const { biblioteca, progresso } = this
    const { conta, conquistas, abertos: agora } = this.partes
    if (ninguemEntrou(conta)) return []
    const { ocultos, abertos } = biblioteca.steam
    const favoritos = new Set(biblioteca.favoritos)
    /** O tempo soma o dos outros computadores da pessoa. */
    const comProgresso = <J extends { id: string; segundosJogados: number; ultimaVez: string | null }>(jogo: J) => {
      const total = progresso.total(jogo.id)
      return {
        ...jogo,
        segundosJogados: total?.segundos ?? jogo.segundosJogados,
        ultimaVez: maisRecente(jogo.ultimaVez, total?.ultimaVez ?? null),
        conquistas: contagem(total)
      }
    }
    const jogos: Omit<JogoNaTela, 'favorito'>[] = [
      ...biblioteca.listar()
        .map(({ executavel: _, emulador: _e, nucleo: _n, tipo, ...jogo }) => ({
          ...jogo,
          origem: tipo === 'emulador' ? tipo : ('manual' as const),
          rodando: agora.sessoes.rodando(jogo.id),
          instalado: true,
          capa: null,
          arte: null,
          conquistas: tipo === 'emulador' ? conquistas.retro.contagem(jogo.nome) : null
        }))
        .map((jogo) => (temProgresso(jogo.origem) ? comProgresso(jogo) : jogo)),
      ...this.daSteam()
        .filter((j) => !ocultos.includes(j.appId))
        .map((j) => ({
          id: PREFIXO_STEAM + j.appId,
          origem: 'steam' as const,
          nome: j.nome,
          segundosJogados: j.segundosJogados,
          ultimaVez: maisRecente(j.ultimaVez, abertos[j.appId] ?? null),
          adicionadoEm: '',
          rodando: j.appId === agora.naSteam,
          instalado: j.instalado,
          // Sem conta, nada é buscado na internet.
          capa: j.capa || conta.conectada ? `${PROTOCOLO_CAPA}://steam/${j.appId}` : null,
          arte: j.arte || conta.conectada ? `${PROTOCOLO_CAPA}://arte/${j.appId}` : null,
          conquistas: conta.conquistas(j.appId)
        })),
      ...this.lojasNaBiblioteca()
        .map(({ id, origem, nome }) => ({
          id,
          origem,
          nome,
          segundosJogados: biblioteca.lojas.uso[id]?.segundosJogados ?? 0,
          ultimaVez: biblioteca.lojas.uso[id]?.ultimaVez ?? null,
          adicionadoEm: '',
          rodando: agora.sessoes.rodando(id),
          instalado: true,
          capa: null,
          arte: null
        }))
        .map(comProgresso)
    ]
    return jogos.map((j) => ({ ...j, favorito: favoritos.has(j.id) }))
  }

  /** Jogos deste computador, com as pastas em que os saves podem estar. */
  instaladosAqui(): JogoInstalado[] {
    const { biblioteca } = this
    const ambiente = limparAmbiente(process.env)
    const ferramentas = procurarFerramentas(ambiente)
    const linux = process.platform === 'linux'
    return [
      ...this.daSteam()
        .filter((j) => j.instalado && !biblioteca.steam.ocultos.includes(j.appId))
        .map(({ appId, nome, pasta, prefixo }) => ({
          id: PREFIXO_STEAM + appId,
          origem: 'steam' as const,
          nome,
          pasta,
          prefixo: linux ? prefixo : null
        })),
      ...this.lojasNaBiblioteca()
        .map((j) => ({ id: j.id, origem: j.origem, nome: j.nome, pasta: j.pasta, prefixo: 'prefixo' in j ? j.prefixo : null })),
      ...biblioteca.listar().map(({ id, nome, executavel, tipo }) => ({
        id,
        origem: tipo === 'emulador' ? ('emulador' as const) : ('manual' as const),
        nome,
        pasta: dirname(executavel),
        executavel,
        prefixo: linux && tipo !== 'emulador' ? prefixoDoJogo(executavel, ferramentas, ambiente) : null
      }))
    ]
  }

  /** Jogos que têm as horas e as conquistas do Kymera. */
  contados(): JogoContado[] {
    const { biblioteca } = this
    return [
      ...biblioteca
        .listar()
        .filter((j) => j.tipo !== 'emulador')
        .map(({ id, nome, segundosJogados, ultimaVez }) => ({ id, nome, origem: 'manual' as const, segundosJogados, ultimaVez })),
      ...this.lojasNaBiblioteca().map(({ id, nome, origem }) => ({
        id,
        nome,
        origem,
        segundosJogados: biblioteca.lojas.uso[id]?.segundosJogados ?? 0,
        ultimaVez: biblioteca.lojas.uso[id]?.ultimaVez ?? null
      }))
    ]
  }

  lojasNaBiblioteca(): JogoLoja[] {
    return this.dasLojas.filter((j) => this.lojaNaBiblioteca(j.id))
  }

  private lojaNaBiblioteca(id: string): boolean {
    const { ativa, ocultos } = this.biblioteca.lojas
    return ativa && !ocultos.includes(id)
  }

  /** De quem são os saves da Steam deste computador. */
  steamId(): string | null {
    return this.partes.conta.steamId ?? (this.raizSteam && ultimaConta(this.raizSteam)) ?? null
  }

  /** Lê de novo os jogos instalados. Devolve `false` se a Steam não for encontrada. */
  atualizarSteam(): boolean {
    if (!this.raizSteam || !existsSync(this.raizSteam)) this.raizSteam = encontrarSteam()
    try {
      this.instalados = this.raizSteam ? lerJogosSteam(this.raizSteam, this.partes.conta.steamId ?? undefined) : []
    } catch (erro) {
      console.error('Não foi possível ler os jogos da Steam:', erro)
    }
    return this.raizSteam !== null
  }

  /** Abre a biblioteca de quem entrou. */
  trocarBiblioteca(): void {
    const { conta, abertos } = this.partes
    if (!conta.id || conta.id === this.dono) return
    // O tempo do jogo que ficou aberto é de quem o abriu.
    if (this.dono) abertos.sessoes.esquecer()
    this.dono = conta.id
    this.biblioteca.usar(arquivoDe('biblioteca', this.dono))
    this.progresso.usar(arquivoDe('progresso', this.dono))
    if (this.biblioteca.steam.ativa) this.atualizarSteam()
    if (this.biblioteca.lojas.ativa) this.atualizarLojasEAvisar()
  }

  private atualizarLojasEAvisar(): void {
    void this.atualizarLojas().then((mudou) => mudou && this.avisar())
  }

  /** Lê de novo os jogos da Epic, da GOG e do Battle.net. Devolve `true` se algo mudou. */
  private async atualizarLojas(): Promise<boolean> {
    const antes = JSON.stringify(this.dasLojas)
    try {
      this.dasLojas = await lerJogosDasLojas()
    } catch (erro) {
      console.error('Não foi possível ler os jogos das lojas:', erro)
    }
    this.progresso.conferir()
    return JSON.stringify(this.dasLojas) !== antes
  }

  private remover(id: string): Resultado {
    const steam = this.buscarSteam(id)
    if (steam) return this.eAvisar(this.biblioteca.ocultarSteam(steam.appId))
    if (this.partes.abertos.sessoes.rodando(id)) return { ok: false, erro: 'Feche o jogo antes de remover.' }
    if (this.dasLojas.some((j) => j.id === id)) return this.eAvisar(this.biblioteca.ocultarDaLoja(id))
    return this.eAvisar(this.biblioteca.remover(id))
  }

  private async importar(): Promise<Resultado> {
    const { conta, conquistas } = this.partes
    await this.atualizarLojas()
    if (this.dasLojas.length > 0) {
      const ativadas = this.eAvisar(this.biblioteca.ativarLojas())
      if (!ativadas.ok) return ativadas
    }
    const encontrada = this.atualizarSteam()
    const atualizada = await conta.atualizar()
    void conquistas.atualizar()
    if (!atualizada.ok) return atualizada
    if (this.instalados.length > 0 || conta.jogos.length > 0) return this.eAvisar(this.biblioteca.ativarSteam())
    if (this.dasLojas.length > 0) return { ok: true }
    if (process.platform === 'win32') {
      return { ok: false, erro: 'Nenhum jogo da Steam, da Epic, da GOG ou do Battle.net foi encontrado.' }
    }
    return {
      ok: false,
      erro: encontrada
        ? 'A Steam não tem jogos instalados neste computador.'
        : 'A Steam não foi encontrada neste computador.'
    }
  }
}
