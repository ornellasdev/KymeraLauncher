import type {
  AcaoRegistrada,
  ApiDosServidores,
  BanidoNaTela,
  CanalNaTela,
  CargoEscrito,
  CargoNaTela,
  CaraDoServidor,
  ConviteNaTela,
  HorasDoLink,
  ImagemDoServidor,
  ImagensDoServidor,
  LinkDeConvite,
  MembroNaTela,
  MensagemNaTela,
  MensagemNova,
  Papel,
  PessoaNaTela,
  PessoaNaVoz,
  RegraDoCanal,
  Resultado,
  ResultadoCom,
  ResultadoEnvio,
  ResultadoMensagens,
  ServidorNaTela
} from '../compartilhado/api'
import type { JogoAberto } from './amigos'
import type { Resposta } from './conta'
import type { Aviso } from './conversas'
import type { PessoaNoServidor, VozNoServidor } from './voz'

/** Sem os avisos na hora, a lista é buscada de tempos em tempos. */
const INTERVALO_MS = 5 * 60_000
const NOVAS_MAXIMO = 100

type Canal = Omit<CanalNaTela, 'pessoas'> & {
  /** Nos canais de voz, com a hora em que o servidor leu a sala. */
  pessoas?: PessoaNoServidor[]
  quando?: number
  /** Um canal privado avisa em um lugar só dele, que só conhece quem o vê. */
  avisos?: string
}

/** `avisos` é o canal em que o servidor conta o que mudou. A interface não o recebe. */
type Servidor = Omit<ServidorNaTela, 'vez' | 'canais'> & {
  canais: Canal[]
  avisos: string
}

type Membro = Omit<MembroNaTela, 'eu' | 'jogo' | 'cargos'> & { jogo?: JogoAberto | null; cargos?: number[] }

/** Uma mensagem não lida que chamou a pessoa, com o texto pronto para uma notificação. */
export interface Mencao {
  id: number
  canal: number
  nomeDoCanal: string
  servidor: string
  nomeDoServidor: string
  /** Quem escreveu. */
  nome: string
  texto: string
  anexo?: 'imagem' | 'gif'
}

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  aoMudar(servidores: ServidorNaTela[]): void
  aoMudarCanal(canal: number): void
  /** Uma mensagem chamou a pessoa, em um canal que ela não silenciou. */
  aoMencionar?(mencao: Mencao): void
  /** Recebe o que a lista traz sobre as chamadas, ou `null` ao sair da conta. */
  voz?: { receber(dados: VozNoServidor | null): void; naSala(pessoas: PessoaNoServidor[]): PessoaNaVoz[] }
  /** Passa a ouvir os avisos destes canais. */
  seguir(canais: string[]): void
  /** Troca o endereço da foto por um que a interface consiga abrir. */
  foto?(pessoa: string, avatar: string): string
  /** Onde a interface acha a capa de um jogo da Steam. */
  capa(appId: string): string
  icone?(appId: string): string | null
}

const parte = (valor: string | number) => encodeURIComponent(valor)
const comDados = <T, R extends object>(resposta: Resposta<T>, ler: (dados: T) => R): ResultadoCom<R> =>
  resposta.ok ? { ok: true, ...ler(resposta.dados) } : resposta
const semDados = (resposta: Resposta<unknown>): Resultado => (resposta.ok ? { ok: true } : resposta)

/**
 * Servidores da pessoa, no computador e no celular. Uma mensagem nova só soma na contagem, e o
 * texto é buscado por quem está com o canal aberto. Isso poupa as chamadas do plano grátis.
 */
export class Servidores implements ApiDosServidores {
  private lista: Servidor[] = []
  private eu = ''
  /** Quem a pessoa bloqueou, para as mensagens delas não contarem. */
  private bloqueadas = new Set<string>()
  /** Quantas vezes algo além das mensagens mudou. */
  private mudancas = 0
  private ligado = false
  /** Muda ao ligar e desligar, para respostas atrasadas não valerem. */
  private vez = 0
  private buscando: Promise<void> | null = null
  private buscarDeNovo = false
  private espera: ReturnType<typeof setTimeout> | undefined
  /** Jogos da Steam que apareceram com os membros. */
  private readonly jogos = new Set<string>()
  /** Última mensagem avisada em cada canal. */
  private readonly ultimas = new Map<number, number>()

  constructor(private readonly opcoes: Opcoes) {}

  /** Liga quando a pessoa entra na conta e desliga quando ela sai. */
  ligar(ligado: boolean): void {
    if (ligado === this.ligado && (ligado || this.lista.length === 0)) return
    this.pausar()
    this.ligado = ligado
    if (ligado) return void this.buscar()
    this.lista = []
    this.ultimas.clear()
    this.opcoes.voz?.receber(null)
    this.publicar()
  }

  /** Para de buscar sem esquecer a lista, com o celular em segundo plano. */
  pausar(): void {
    this.ligado = false
    this.vez++
    clearTimeout(this.espera)
  }

  /** O canal de avisos abriu, e algo pode ter mudado enquanto ele estava fechado. */
  conectou(): void {
    this.mudancas++
    void this.buscar()
    // Quem está com um canal aberto também pode ter perdido mensagens.
    for (const { canais } of this.lista) for (const { id } of canais) this.opcoes.aoMudarCanal(id)
  }

  ouvir({ tipo, canal, id, de, ate, pessoas, quando, mencoes }: Aviso): void {
    if (tipo === 'servidor' || tipo === 'servidores') {
      this.mudancas++
      return void this.buscar()
    }
    if (typeof canal !== 'number') return
    // A lista que está chegando pode ser de antes deste aviso.
    if (this.buscando) this.buscarDeNovo = true
    if (tipo === 'voz') {
      if (typeof quando !== 'number' || quando < (this.acharCanal(canal)?.quando ?? Infinity)) return
      return this.atualizarCanal(canal, { pessoas: pessoas as PessoaNoServidor[], quando })
    }
    if (tipo === 'apagada') {
      this.opcoes.aoMudarCanal(canal)
      // A mensagem apagada podia ser uma das não lidas.
      if (this.acharCanal(canal)?.novas) void this.buscar()
      return
    }
    if (tipo === 'mudou') return this.opcoes.aoMudarCanal(canal)
    if (tipo === 'mensagem' && typeof id === 'number') {
      if (id <= (this.ultimas.get(canal) ?? 0)) return
      this.ultimas.set(canal, id)
      if (de !== this.eu && !this.bloqueadas.has(String(de))) {
        const chamou = Array.isArray(mencoes) && mencoes.includes(this.eu)
        this.contar(canal, (antes) => Math.min(antes + 1, NOVAS_MAXIMO), (antes) => Math.min(antes + Number(chamou), NOVAS_MAXIMO))
        if (chamou) void this.avisarMencao(canal, id)
      }
      return this.opcoes.aoMudarCanal(canal)
    }
    if (tipo === 'lida' && typeof ate === 'number') {
      if (ate >= (this.ultimas.get(canal) ?? 0)) this.contar(canal, () => 0, () => 0)
      else void this.buscar()
    }
  }

  async ver(): Promise<ServidorNaTela[]> {
    return this.naTela()
  }

  async criar(cara: CaraDoServidor) {
    return this.mudarLista(await this.opcoes.pedir<{ id: string }>('POST', '/servidores', cara))
  }

  async mudar(servidor: string, cara: CaraDoServidor) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}`, cara))
  }

  async apagar(servidor: string) {
    return semDados(await this.eBuscar('DELETE', `/servidores/${parte(servidor)}`))
  }

  async sair(servidor: string) {
    return semDados(await this.eBuscar('DELETE', `/servidores/${parte(servidor)}/membros/eu`))
  }

  async mudarImagem(servidor: string, qual: ImagemDoServidor, imagem: string | null) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/${parte(qual)}`, { imagem }))
  }

  async aceitarConvite(convite: string) {
    return this.mudarLista(await this.opcoes.pedir<{ id: string }>('POST', '/convites', { convite }))
  }

  async espiarConvite(convite: string) {
    return comDados(await this.opcoes.pedir<{ convite: ConviteNaTela }>('GET', `/convites/${parte(convite)}`), ({ convite }) => ({ convite: this.comImagens(convite) }))
  }

  verConvite(servidor: string) {
    return this.convite('GET', servidor)
  }

  criarConvite(servidor: string) {
    return this.convite('POST', servidor)
  }

  async cancelarConvite(servidor: string) {
    return semDados(await this.opcoes.pedir('DELETE', `/servidores/${parte(servidor)}/convite`))
  }

  async criarLink(servidor: string, horas: HorasDoLink, para?: string) {
    const pedido = { horas, ...(para && { para }) }
    const resposta = await this.opcoes.pedir<{ codigo: string }>('POST', `/servidores/${parte(servidor)}/links`, pedido)
    return comDados(resposta, ({ codigo }) => ({ codigo }))
  }

  async cancelarLink(servidor: string, codigo: string) {
    return semDados(await this.opcoes.pedir('DELETE', `/servidores/${parte(servidor)}/links/${parte(codigo)}`))
  }

  async verMembros(servidor: string) {
    const resposta = await this.opcoes.pedir<{ membros: Membro[]; cargos?: CargoNaTela[] }>('GET', `/servidores/${parte(servidor)}/membros`)
    return comDados(resposta, ({ membros, cargos = [] }) => ({
      cargos,
      membros: membros.map(({ jogo, cargos: ids, ...membro }) => {
        if (jogo?.appId) this.jogos.add(jogo.appId)
        const dele = ids && cargos.filter((c) => ids.includes(c.id))
        return {
          ...this.comFoto(membro),
          eu: membro.id === this.eu,
          ...(dele && { cargos: dele, cor: dele.find((c) => c.cor)?.cor ?? null }),
          jogo: jogo
            ? {
                nome: jogo.nome,
                capa: jogo.appId && this.opcoes.capa(jogo.appId),
                icone: (jogo.appId && this.opcoes.icone?.(jogo.appId)) || null,
                ...(jogo.noCelular && { noCelular: true })
              }
            : null
        }
      })
    }))
  }

  algumJoga(appId: string): boolean {
    return this.jogos.has(appId)
  }

  async mudarPapel(servidor: string, pessoa: string, papel: Papel) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/membros/${parte(pessoa)}`, { papel }))
  }

  async expulsar(servidor: string, pessoa: string, motivo: string) {
    return semDados(await this.eBuscar('DELETE', `/servidores/${parte(servidor)}/membros/${parte(pessoa)}?convites=manter&motivo=${parte(motivo)}`))
  }

  async banir(servidor: string, pessoa: string, motivo: string, horas: number) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/banidos/${parte(pessoa)}`, { motivo, horas }))
  }

  async desbanir(servidor: string, pessoa: string) {
    return semDados(await this.opcoes.pedir('DELETE', `/servidores/${parte(servidor)}/banidos/${parte(pessoa)}`))
  }

  async verBanidos(servidor: string) {
    const resposta = await this.opcoes.pedir<{ banidos: BanidoNaTela[] }>('GET', `/servidores/${parte(servidor)}/banidos`)
    return comDados(resposta, ({ banidos }) => ({ banidos: banidos.map((b) => this.comFoto(b)) }))
  }

  async castigar(servidor: string, pessoa: string, minutos: number, motivo: string) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/membros/${parte(pessoa)}/castigo`, { minutos, motivo }))
  }

  async mudarApelido(servidor: string, pessoa: string, apelido: string) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/membros/${parte(pessoa)}/apelido`, { apelido }))
  }

  async criarCargo(servidor: string, nome: string) {
    return this.mudarLista(await this.opcoes.pedir<{ id: number }>('POST', `/servidores/${parte(servidor)}/cargos`, { nome }))
  }

  async mudarCargo(servidor: string, cargo: number, { nome, cor, permissoes, separado, mencionavel }: CargoEscrito) {
    const escrito = { nome, cor, permissoes, separado, mencionavel }
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/cargos/${parte(cargo)}`, escrito))
  }

  async apagarCargo(servidor: string, cargo: number) {
    return semDados(await this.eBuscar('DELETE', `/servidores/${parte(servidor)}/cargos/${parte(cargo)}`))
  }

  async ordenarCargos(servidor: string, cargos: number[]) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/cargos/ordem`, { cargos }))
  }

  async darCargos(servidor: string, pessoa: string, cargos: number[]) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/membros/${parte(pessoa)}/cargos`, { cargos }))
  }

  async verRegistro(servidor: string, filtro: { antes?: number; quem?: string; acao?: string }) {
    const busca = Object.entries(filtro).flatMap(([nome, valor]) => (valor ? [`${nome}=${parte(valor)}`] : [])).join('&')
    const resposta = await this.opcoes.pedir<{ registro: AcaoRegistrada[] }>('GET', `/servidores/${parte(servidor)}/registro?${busca}`)
    return comDados(resposta, ({ registro }) => ({
      registro: registro.map((r) => ({ ...r, quem: r.quem && this.comFoto(r.quem), pessoa: r.pessoa && this.comFoto(r.pessoa) }))
    }))
  }

  async criarCanal(servidor: string, tipo: CanalNaTela['tipo'], nome: string) {
    const caminho = `/servidores/${parte(servidor)}/canais`
    return this.mudarLista(await this.opcoes.pedir<{ id: number }>('POST', caminho, { tipo, nome }))
  }

  async mudarCanal(canal: number, { nome, topico, lento }: { nome: string; topico: string; lento: number }) {
    return semDados(await this.eBuscar('PUT', `/canais/${parte(canal)}`, { nome, topico, lento }))
  }

  async verPermissoesDoCanal(canal: number) {
    const resposta = await this.opcoes.pedir<{ permissoes: RegraDoCanal[] }>('GET', `/canais/${parte(canal)}/permissoes`)
    return comDados(resposta, ({ permissoes }) => ({ permissoes }))
  }

  async mudarPermissoesDoCanal(canal: number, { cargo, pessoa, permite, nega }: RegraDoCanal) {
    return semDados(await this.eBuscar('PUT', `/canais/${parte(canal)}/permissoes`, { cargo, pessoa, permite, nega }))
  }

  async apagarCanal(canal: number) {
    return semDados(await this.eBuscar('DELETE', `/canais/${parte(canal)}`))
  }

  lerCanal(canal: number, antes?: number): Promise<ResultadoMensagens> {
    return this.lerMensagens(canal, `mensagens${antes ? `?antes=${parte(antes)}` : ''}`)
  }

  verFixadas(canal: number) {
    return this.lerMensagens(canal, 'fixadas')
  }

  buscarNoCanal(canal: number, texto: string) {
    return this.lerMensagens(canal, `busca?texto=${parte(texto)}`)
  }

  private async lerMensagens(canal: number, quais: string): Promise<ResultadoMensagens> {
    const caminho = `/canais/${parte(canal)}/${quais}`
    return comDados(await this.opcoes.pedir<{ mensagens: MensagemNaTela[] }>('GET', caminho), ({ mensagens }) => ({
      mensagens: mensagens.map((m) => ({
        ...m,
        ...(m.autor && { autor: this.comFoto(m.autor) }),
        ...(m.resposta?.autor && { resposta: { ...m.resposta, autor: this.comFoto(m.resposta.autor) } })
      }))
    }))
  }

  async enviarNoCanal(canal: number, mensagem: MensagemNova, chave: string): Promise<ResultadoEnvio> {
    const resposta = await this.opcoes.pedir<{ id: number }>('POST', `/canais/${parte(canal)}/mensagens`, { ...mensagem, chave })
    if (resposta.ok) this.contar(canal, () => 0, () => 0)
    return comDados(resposta, ({ id }) => ({ id }))
  }

  async marcarCanalLido(canal: number, ate: number) {
    const resposta = await this.opcoes.pedir('PUT', `/canais/${parte(canal)}/lida`, { ate })
    if (resposta.ok) this.ouvir({ tipo: 'lida', canal, ate })
    return semDados(resposta)
  }

  async apagarDoCanal(canal: number, mensagem: number) {
    const resposta = await this.opcoes.pedir('DELETE', `/canais/${parte(canal)}/mensagens/${parte(mensagem)}`)
    if (resposta.ok) this.opcoes.aoMudarCanal(canal)
    return semDados(resposta)
  }

  async apagarVarias(canal: number, mensagens: number[]) {
    const resposta = await this.opcoes.pedir('POST', `/canais/${parte(canal)}/mensagens/apagar`, { ids: mensagens })
    if (resposta.ok) this.opcoes.aoMudarCanal(canal)
    return semDados(resposta)
  }

  async editarNoCanal(canal: number, mensagem: number, texto: string) {
    const resposta = await this.opcoes.pedir('PUT', `/canais/${parte(canal)}/mensagens/${parte(mensagem)}`, { texto })
    if (resposta.ok) this.opcoes.aoMudarCanal(canal)
    return semDados(resposta)
  }

  async votar(canal: number, mensagem: number, opcoes: number[]) {
    return this.mudarMensagem(canal, mensagem, 'voto', { opcoes })
  }

  async verVotos(canal: number, mensagem: number, opcao: number) {
    const caminho = `/canais/${parte(canal)}/mensagens/${parte(mensagem)}/votos/${parte(opcao)}`
    return comDados(await this.opcoes.pedir<{ pessoas: PessoaNaTela[] }>('GET', caminho), ({ pessoas }) => ({ pessoas: pessoas.map((p) => this.comFoto(p)) }))
  }

  async encerrarEnquete(canal: number, mensagem: number) {
    return this.mudarMensagem(canal, mensagem, 'encerrada', {})
  }

  async reagirNoCanal(canal: number, mensagem: number, emoji: string, por: boolean) {
    return this.mudarMensagem(canal, mensagem, 'reacao', { emoji, por })
  }

  async fixarNoCanal(canal: number, mensagem: number, fixada: boolean) {
    return this.mudarMensagem(canal, mensagem, 'fixada', { fixada })
  }

  async silenciarMencoes(servidor: string, semTodos: boolean, semCargos: boolean) {
    return semDados(await this.eBuscar('PUT', `/servidores/${parte(servidor)}/avisos`, { semTodos, semCargos }))
  }

  async silenciarCanal(canal: number, silenciado: boolean) {
    return semDados(await this.eBuscar('PUT', `/canais/${parte(canal)}/silenciado`, { silenciado }))
  }

  private async mudarMensagem(canal: number, mensagem: number, o_que: string, corpo: object) {
    const resposta = await this.opcoes.pedir('PUT', `/canais/${parte(canal)}/mensagens/${parte(mensagem)}/${o_que}`, corpo)
    if (resposta.ok) this.opcoes.aoMudarCanal(canal)
    return semDados(resposta)
  }

  private async convite(metodo: string, servidor: string) {
    const caminho = `/servidores/${parte(servidor)}/convite`
    const resposta = await this.opcoes.pedir<{ convite: string | null; links?: LinkDeConvite[] }>(metodo, caminho)
    return comDados(resposta, ({ convite, links = [] }) => ({ convite, links }))
  }

  /** Espera a lista nova, para a tela já encontrar o que acabou de ser criado. */
  private async mudarLista<T extends { id: string | number }>(resposta: Resposta<T>) {
    if (resposta.ok) {
      this.mudancas++
      await this.buscar()
    }
    return comDados(resposta, ({ id }) => ({ id }) as Pick<T, 'id'>)
  }

  private async eBuscar(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<unknown>> {
    const resposta = await this.opcoes.pedir(metodo, caminho, corpo)
    // Mesmo com uma recusa, a lista pode estar velha.
    this.mudancas++
    await this.buscar()
    return resposta
  }

  private comFoto<P extends { id: string; avatar: string | null }>(pessoa: P): P {
    const { foto } = this.opcoes
    return foto && pessoa.avatar ? { ...pessoa, avatar: foto(pessoa.id, pessoa.avatar) } : pessoa
  }

  private comImagens<S extends { id: string } & ImagensDoServidor>(servidor: S): S {
    const { foto } = this.opcoes
    if (!foto) return servidor
    const trocar = (qual: ImagemDoServidor) => (servidor[qual] ? { [qual]: foto(`${servidor.id}-${qual}`, servidor[qual]) } : {})
    return { ...servidor, ...trocar('icone'), ...trocar('banner') }
  }

  private acharCanal(id: number): Canal | undefined {
    return this.lista.flatMap((s) => s.canais).find((c) => c.id === id)
  }

  private contar(id: number, mudarNovas: (antes: number) => number, mudarMencoes: (antes: number) => number): void {
    const canal = this.acharCanal(id)
    if (!canal) return
    const novas = mudarNovas(canal.novas)
    const mencoes = mudarMencoes(canal.mencoes ?? 0)
    if (novas !== canal.novas || mencoes !== (canal.mencoes ?? 0)) this.atualizarCanal(id, { novas, mencoes })
  }

  /** O aviso só diz que houve uma menção. Quem escreveu e o texto vêm do servidor. */
  private async avisarMencao(canal: number, id: number): Promise<void> {
    if (!this.opcoes.aoMencionar || this.acharCanal(canal)?.silenciado) return
    const { vez } = this
    const resposta = await this.opcoes.pedir<{ mencoes: Mencao[] }>('GET', '/mencoes')
    const mencao = resposta.ok && vez === this.vez && resposta.dados.mencoes.find((m) => m.id === id)
    if (mencao) this.opcoes.aoMencionar(mencao)
  }

  private atualizarCanal(id: number, mudanca: Partial<Canal>): void {
    this.lista = this.lista.map((s) => ({
      ...s,
      canais: s.canais.map((c) => (c.id === id ? { ...c, ...mudanca } : c))
    }))
    this.publicar()
  }

  private naTela(): ServidorNaTela[] {
    return this.lista.map(({ avisos: _, canais, ...servidor }) => ({
      ...this.comImagens(servidor),
      canais: canais.map(({ pessoas, quando: __, avisos: ___, ...canal }) => ({
        ...canal,
        ...(pessoas && { pessoas: this.opcoes.voz?.naSala(pessoas) ?? [] })
      })),
      vez: this.mudancas
    }))
  }

  private publicar(): void {
    this.opcoes.seguir(this.lista.flatMap((s) => [s.avisos, ...s.canais.flatMap((c) => c.avisos ?? [])]))
    this.opcoes.aoMudar(this.naTela())
  }

  /** Termina quando a lista estiver tão nova quanto o pedido. */
  private buscar(): Promise<void> {
    if (!this.ligado) return Promise.resolve()
    if (this.buscando) this.buscarDeNovo = true
    this.buscando ??= this.buscarAteAcabar().finally(() => (this.buscando = null))
    return this.buscando
  }

  private async buscarAteAcabar(): Promise<void> {
    do {
      this.buscarDeNovo = false
      const { vez } = this
      const resposta = await this.opcoes.pedir<VozNoServidor & { servidores: Servidor[]; bloqueadas?: string[] }>('GET', '/servidores')
      if (vez !== this.vez) {
        // Quem saiu e entrou de novo precisa da própria lista.
        this.buscarDeNovo = this.ligado
      } else if (resposta.ok) {
        this.eu = resposta.dados.eu
        this.lista = resposta.dados.servidores
        // Falta nos servidores mais antigos.
        this.bloqueadas = new Set(resposta.dados.bloqueadas)
        for (const { canais } of this.lista) for (const { id, ultima } of canais) this.ultimas.set(id, ultima)
        this.opcoes.voz?.receber(resposta.dados)
        this.publicar()
      }
    } while (this.buscarDeNovo && this.ligado)
    clearTimeout(this.espera)
    if (this.ligado) this.espera = setTimeout(() => void this.buscar(), INTERVALO_MS)
  }
}
