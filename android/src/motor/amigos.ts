import type { AmigosNaTela, PessoaNaTela, Resultado } from '@app/compartilhado/api'
import { t } from '@app/compartilhado/idioma'
import { enderecoDaMusica, type Musica } from '@app/compartilhado/musica'
import { enderecoDaRede, lerRedes, type Rede, type Redes } from '@app/compartilhado/redes'
import { CapasDasMusicas } from '@app/main/capas-das-musicas'
import { PedidosNovos } from '@app/main/pedidos-novos'
import { Avisos } from './avisos'
import type { MusicaNoCelular } from './celular'
import { capaNaSteam, type Partes } from './tipos'

const INTERVALO_MS = 60_000

interface ListaDeAmigos {
  codigo: string
  amigos: (PessoaNaTela & {
    /** Falta nos servidores mais antigos. */
    descricao?: string
    redes?: Redes
    estado: 'online' | 'ausente' | 'offline'
    jogo: { nome: string; appId: string | null; noCelular?: boolean; segundos?: number | null } | null
    musica?: Musica | null
  })[]
  recebidos: PessoaNaTela[]
  enviados: PessoaNaTela[]
}

/** A lista de amigos e a música, a da pessoa e a deles. */
export class AmigosDoCelular {
  readonly mudaram = new Avisos<AmigosNaTela>()
  readonly pedidoChegou = new Avisos<string>()
  private readonly pedidosNovos = new PedidosNovos()
  private readonly capasDasMusicas: CapasDasMusicas
  /** Os ícones dos jogos e as capas das músicas que já chegaram. */
  private readonly imagens = new Map<string, string>()
  private lista: ListaDeAmigos | null = null
  /** Quando a lista chegou. O tempo de cada jogo conta a partir daqui. */
  private chegouEm = 0
  private falhou = false
  private espera: ReturnType<typeof setTimeout> | undefined
  private musica: MusicaNoCelular | null = null

  constructor(private readonly partes: Partes) {
    const { opcoes } = partes
    this.capasDasMusicas = new CapasDasMusicas((url, o) => opcoes.buscar(url, o))
    void opcoes.celular.addListener('musicaMudou', async () => {
      await this.verMusica()
      this.avisar()
      void this.buscarImagens()
    })
  }

  async ver(): Promise<AmigosNaTela> {
    await this.partes.conta.pronto
    await this.verMusica()
    void this.atualizar()
    return this.naTela()
  }

  /** A lista só é buscada enquanto há uma tela mostrando os amigos. */
  readonly aoMudar = (avisar: (amigos: AmigosNaTela) => void) => {
    const parar = this.mudaram.ouvir(avisar)
    return () => {
      parar()
      if (!this.mudaram.alguemOuve) clearTimeout(this.espera)
    }
  }

  get codigo(): string {
    return this.lista?.codigo ?? ''
  }

  async mudar(metodo: string, caminho: string, corpo?: unknown): Promise<Resultado> {
    const resultado = await this.partes.servidor.pedirPelaPessoa(metodo, caminho, corpo)
    // Mesmo com uma recusa, a lista pode estar velha.
    await this.atualizar()
    return resultado
  }

  /** Só lê. Quem fala com o servidor sobre o jogo aberto é o computador ou o serviço nativo do celular. */
  async atualizar(): Promise<void> {
    const { conta, servidor, visivel } = this.partes
    const { sessao } = conta
    clearTimeout(this.espera)
    if (!sessao || !visivel()) return
    try {
      const lista = await servidor.pedir<ListaDeAmigos>('/eu/amigos', sessao)
      if (conta.sessao !== sessao) return
      this.lista = lista
      this.chegouEm = Date.now()
      this.falhou = false
    } catch (erro) {
      if (conta.sessao !== sessao || (await servidor.conferirSessao(erro, sessao))) return
      console.error('Amigos:', erro)
      this.falhou = true
    }
    this.avisar()
    void this.buscarImagens()
    // Uma resposta que chega depois de o Kymera ir para segundo plano não vale como a primeira lista.
    if (!this.falhou && visivel()) for (const { nome } of this.pedidosNovos.receber(this.lista?.recebidos ?? [])) this.pedidoChegou.enviar(nome)
    clearTimeout(this.espera)
    if (this.mudaram.alguemOuve) this.espera = setTimeout(() => void this.atualizar(), INTERVALO_MS)
  }

  /** Os pedidos que chegarem agora aparecem na notificação do Android. */
  esquecerPedidos(): void {
    this.pedidosNovos.esquecer()
  }

  esquecer(): void {
    this.lista = null
    this.pedidosNovos.esquecer()
    this.musica = null
    this.falhou = false
  }

  async mostrarMusica(mostrar: boolean): Promise<Resultado> {
    const { opcoes, servidor } = this.partes
    try {
      if (mostrar) await opcoes.celular.ligarMusica({ servidor: opcoes.servidor })
      else await opcoes.celular.desligarMusica()
    } catch (erro) {
      console.error('Música:', erro)
      return { ok: false, erro: t('Não foi possível salvar a sua escolha.') }
    }
    await this.verMusica()
    this.avisar()
    // Para a música sumir na hora. Sem internet, o servidor a esquece quando ela acabar.
    if (!mostrar) await servidor.pedirPelaPessoa('POST', '/musica', { musica: null })
    return { ok: true }
  }

  async ouvirMusica(musica: Musica): Promise<Resultado> {
    try {
      await this.partes.opcoes.celular.abrirFora({ endereco: enderecoDaMusica(musica) })
      return { ok: true }
    } catch {
      return { ok: false, erro: t('Não foi possível abrir o Spotify.') }
    }
  }

  async abrirRede(rede: Rede, usuario: string): Promise<Resultado> {
    const endereco = enderecoDaRede(rede, usuario)
    try {
      if (!endereco) throw new Error('fora da lista')
      await this.partes.opcoes.celular.abrirFora({ endereco })
      return { ok: true }
    } catch {
      return { ok: false, erro: t('Não foi possível abrir a rede social.') }
    }
  }

  private avisar(): void {
    this.mudaram.enviar(this.naTela())
  }

  private async verMusica(): Promise<void> {
    this.musica = await this.partes.opcoes.celular.verMusica().catch(() => null)
  }

  /** O ícone de cada jogo aberto e a capa de cada música. A lista aparece antes, sem esperar por eles. */
  private async buscarImagens(): Promise<void> {
    const amigos = this.lista?.amigos ?? []
    const faixas = [this.musica?.tocando?.faixa, ...amigos.map((a) => a.musica?.faixa)]
    const pedidos: [string, () => Promise<string | null>][] = [
      ...amigos.flatMap(({ jogo }): [string, () => Promise<string | null>][] =>
        jogo?.appId ? [[`jogo:${jogo.appId}`, async () => (await this.partes.loja.item(jogo.appId!)).icone]] : []
      ),
      ...faixas.flatMap((faixa): [string, () => Promise<string | null>][] =>
        faixa ? [[`musica:${faixa}`, () => this.capasDasMusicas.ver(faixa)]] : []
      )
    ]
    let chegou = false
    await Promise.all(
      pedidos.map(async ([chave, pedir]) => {
        if (this.imagens.get(chave)) return
        const imagem = await pedir().catch(() => null)
        if (!imagem) return
        this.imagens.set(chave, imagem)
        chegou = true
      })
    )
    if (chegou) this.avisar()
  }

  private comCapa(musica: Musica): Musica {
    return { ...musica, capa: this.imagens.get(`musica:${musica.faixa}`) ?? null }
  }

  private naTela(): AmigosNaTela {
    const { codigo = '', amigos = [], recebidos = [], enviados = [] } = this.lista ?? {}
    return {
      situacao: this.falhou ? 'sem-conexao' : this.lista ? 'pronta' : 'carregando',
      // O modo é escolhido em cada computador. Nenhuma tela do celular o mostra.
      modo: 'visivel',
      codigo,
      musica: {
        mostrar: this.musica?.ligado ?? false,
        tocando: this.musica?.tocando ? this.comCapa(this.musica.tocando) : null,
        escondida: this.musica?.invisivel ?? false,
        semSinal: this.musica?.ligado === true && !this.musica.ouviu
      },
      amigos: amigos.map(({ estado, jogo, musica, ...pessoa }) => ({
        ...pessoa,
        descricao: pessoa.descricao ?? '',
        redes: lerRedes(pessoa.redes),
        // Sem conexão, não dá para saber quem está online.
        estado: this.falhou ? 'offline' : estado,
        jogo:
          jogo && !this.falhou
            ? {
                nome: jogo.nome,
                capa: jogo.appId && capaNaSteam(jogo.appId),
                icone: this.imagens.get(`jogo:${jogo.appId}`) ?? null,
                ...(typeof jogo.segundos === 'number' && { desde: this.chegouEm - jogo.segundos * 1000 }),
                ...(jogo.noCelular && { noCelular: true })
              }
            : null,
        musica: musica && !this.falhou ? this.comCapa(musica) : null
      })),
      recebidos,
      enviados
    }
  }
}
