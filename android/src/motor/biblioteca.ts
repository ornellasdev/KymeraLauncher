import type { JogoNaTela, Resultado } from '@app/compartilhado/api'
import { t } from '@app/compartilhado/idioma'
import { contagem } from '@app/compartilhado/progresso'
import { Avisos } from './avisos'
import { appIdDe, arteNaSteam, capaNaSteam, PREFIXO_STEAM, type JogoDaConta, type Partes } from './tipos'

const VALIDADE_CAPAS_MS = 7 * 24 * 60 * 60_000
/** O mesmo número que a loja da Steam responde de uma vez. */
const CAPAS_POR_VEZ = 50

type ImagensGuardadas = Record<string, { capa: string; arte: string; quando: number }>

const chaveDosFavoritos = (conta: string | undefined) => (conta ? `favoritos-${conta}` : 'favoritos')

/** Os jogos da conta da Steam e os que o computador guardou no Drive, com as capas e os favoritos. */
export class Biblioteca {
  readonly mudou = new Avisos<JogoNaTela[]>()
  private imagens: ImagensGuardadas = {}
  private favoritos: string[] = []

  constructor(private readonly partes: Partes) {}

  avisar(): void {
    this.mudou.enviar(this.naTela())
  }

  async listar(): Promise<JogoNaTela[]> {
    await this.partes.conta.pronto
    return this.naTela()
  }

  async favoritar(id: string, favorito: boolean): Promise<Resultado> {
    const { conta } = this.partes
    this.favoritos = this.favoritos.filter((f) => f !== id)
    if (favorito) this.favoritos.push(id)
    conta.salvar(chaveDosFavoritos(conta.dados?.perfil.id), this.favoritos)
    this.avisar()
    return { ok: true }
  }

  /** Abre a página do jogo no aplicativo da Steam, ou no navegador de quem não o tem. */
  async abrir(id: string): Promise<Resultado> {
    try {
      await this.partes.opcoes.celular.abrirFora({ endereco: `https://store.steampowered.com/app/${appIdDe(id)}` })
      return { ok: true }
    } catch {
      return { ok: false, erro: t('Não foi possível abrir a Steam.') }
    }
  }

  maisJogados(): JogoDaConta[] {
    return [...(this.partes.conta.dados?.jogos ?? [])].sort((a, b) => b.minutosJogados - a.minutosJogados)
  }

  /** De um jogo que pode não estar na conta da pessoa. */
  readonly imagensDoJogo = async (appId: string): Promise<{ capa: string; arte: string }> => {
    const guardada = this.imagens[appId]
    if (guardada) return guardada
    const item = await this.partes.loja.item(appId).catch(() => null)
    return { capa: item?.capa ?? capaNaSteam(appId), arte: item?.arte ?? arteNaSteam(appId) }
  }

  /** Traz do celular o que era da conta aberta. */
  async carregar(imagens: ImagensGuardadas | null, conta: string | undefined): Promise<void> {
    this.imagens = imagens ?? {}
    await this.abrirFavoritos(conta)
  }

  /** Os favoritos só existem neste celular, então cada conta acha os seus ao entrar de novo. */
  async abrirFavoritos(conta: string | undefined): Promise<void> {
    const { guarda } = this.partes.opcoes
    const daConta = await guarda.ler<string[]>(chaveDosFavoritos(conta))
    this.favoritos = daConta ?? (await guarda.ler<string[]>('favoritos')) ?? []
  }

  /** Até a versão 0.19.0, os favoritos não diziam de qual conta eram. */
  marcarDono(conta: string): void {
    this.partes.conta.salvar(chaveDosFavoritos(conta), this.favoritos)
    void this.partes.opcoes.guarda.apagar('favoritos')
  }

  esquecer(): void {
    this.imagens = {}
    this.favoritos = []
  }

  async completarImagens(continuar: () => boolean): Promise<void> {
    const { conta, loja } = this.partes
    const vencidas = this.maisJogados().filter(
      ({ appId }) => !(Date.now() - (this.imagens[appId]?.quando ?? 0) < VALIDADE_CAPAS_MS)
    )
    for (let i = 0; i < vencidas.length && continuar(); i += CAPAS_POR_VEZ) {
      const parte = vencidas.slice(i, i + CAPAS_POR_VEZ)
      const itens = await Promise.all(parte.map(({ appId }) => loja.item(appId).catch(() => null)))
      if (!continuar()) return
      const novas = { ...this.imagens }
      itens.forEach((item, n) => {
        if (!item) return
        const { appId } = parte[n]!
        novas[appId] = { capa: item.capa ?? capaNaSteam(appId), arte: item.arte ?? arteNaSteam(appId), quando: Date.now() }
      })
      this.imagens = novas
      conta.salvar('imagens', novas)
      this.avisar()
    }
  }

  naTela(): JogoNaTela[] {
    const { conta, saves } = this.partes
    const favoritos = new Set(this.favoritos)
    const daSteam = (conta.dados?.jogos ?? []).map(({ appId, nome, minutosJogados, ultimaVez }): JogoNaTela => {
      const id = PREFIXO_STEAM + appId
      const contagem = conta.dados?.conquistas[appId]
      return {
        id,
        origem: 'steam',
        nome,
        segundosJogados: minutosJogados * 60,
        ultimaVez,
        adicionadoEm: '',
        rodando: false,
        instalado: false,
        capa: this.imagens[appId]?.capa ?? null,
        arte: this.imagens[appId]?.arte ?? null,
        favorito: favoritos.has(id),
        conquistas: contagem?.total ? { feitas: contagem.feitas, total: contagem.total } : null
      }
    })
    // Os de fora da Steam ficam no computador. Aqui aparece o progresso que ele guardou no Drive.
    const doComputador = saves.progresso.map(
      (total): JogoNaTela => ({
        id: total.chave,
        origem: total.origem,
        nome: total.nome,
        segundosJogados: total.segundos,
        ultimaVez: total.ultimaVez,
        adicionadoEm: '',
        rodando: false,
        instalado: false,
        capa: null,
        arte: null,
        favorito: favoritos.has(total.chave),
        conquistas: contagem(total)
      })
    )
    return [...daSteam, ...doComputador]
  }
}
