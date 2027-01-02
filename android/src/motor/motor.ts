import type {
  AnexosNaTela,
  AtualizacaoNaTela,
  AvisoDaVoz,
  ConversaNaTela,
  EstadoDaVoz,
  MensagemNova,
  MudancasDoPerfil,
  NovidadesNaTela,
  PartidaNaTela,
  Provedor,
  Resultado,
  RetroNaTela,
  SavesNaTela,
  ServidorNaTela
} from '@app/compartilhado/api'
import type { Idioma } from '@app/compartilhado/idioma'
import type { Musica } from '@app/compartilhado/musica'
import type { Rede } from '@app/compartilhado/redes'
import { Administracao } from '@app/main/administracao'
import { Anexos } from '@app/main/anexos'
import { Atualizacao } from '@app/main/atualizacao'
import { Conversas } from '@app/main/conversas'
import { Backlog } from '@app/main/backlog'
import { Relatos } from '@app/main/relatos'
import { DuasEtapas } from '@app/main/duas-etapas'
import { LojaSteam } from '@app/main/loja-steam'
import { Pagina } from '@app/main/pagina'
import { Partidas } from '@app/main/partidas'
import { enderecoDoIconeDoPerfil, PerfisDosAmigos } from '@app/main/perfis'
import { Protecao } from '@app/main/protecao'
import { Retro } from '@app/main/retro'
import { Servidores } from '@app/main/servidores'
import { Voz } from '@app/main/voz'
import { AmigosDoCelular } from './amigos'
import { Avisos } from './avisos'
import { Biblioteca } from './biblioteca'
import { Guard } from './guard'
import { ConquistasDoCelular } from './conquistas'
import { ContaDoCelular } from './conta'
import { Saves } from './saves'
import { Servidor } from './servidor'
import { Telefone } from './telefone'
import { appIdDe, capaNaSteam, type ApiDoCelular, type Opcoes, type Partes } from './tipos'

/** Junta as partes e responde às telas. Faz o papel do processo principal do computador. */
export class Motor implements ApiDoCelular {
  private readonly partes: Partes
  private readonly conta: ContaDoCelular
  private readonly biblioteca: Biblioteca
  private readonly conquistas: ConquistasDoCelular
  private readonly amigos: AmigosDoCelular
  private readonly telefone: Telefone
  private readonly conversas: Conversas
  private readonly atualizacao: Atualizacao
  readonly anexos: Anexos
  readonly servidores: Servidores
  readonly administracao: Administracao
  readonly protecao: Protecao
  readonly perfis: PerfisDosAmigos
  readonly backlog: Backlog
  readonly relatos: Relatos
  readonly etapas: DuasEtapas
  readonly guard: Guard
  readonly partidas: Partidas
  readonly pagina: Pagina
  readonly retro: Retro
  readonly saves: Saves
  readonly voz: Voz
  /** Durante uma chamada, os avisos continuam chegando em segundo plano. */
  private emChamada = false
  private abriu = false
  /** A partida do link ou do lembrete que abriu o Kymera. */
  private partida: string | null = null
  /** O link de convite que abriu o Kymera. */
  private convite: string | null = null

  private readonly atualizacaoMudou = new Avisos<AtualizacaoNaTela>()
  private readonly anexosMudaram = new Avisos<AnexosNaTela>()
  private readonly conversasMudaram = new Avisos<ConversaNaTela[]>()
  private readonly servidoresMudaram = new Avisos<ServidorNaTela[]>()
  private readonly canalMudou = new Avisos<number>()
  private readonly vozMudou = new Avisos<EstadoDaVoz>()
  private readonly vozAvisou = new Avisos<AvisoDaVoz>()
  private readonly savesMudaram = new Avisos<SavesNaTela>()
  private readonly retroMudou = new Avisos<RetroNaTela>()
  private readonly partidasMudaram = new Avisos<PartidaNaTela[]>()
  private readonly partidaMudou = new Avisos<string>()
  private readonly partidaChegou = new Avisos<void>()
  private readonly conviteChegou = new Avisos<void>()
  readonly aoMudarAtualizacao = this.atualizacaoMudou.ouvir
  readonly aoMudarAnexos = this.anexosMudaram.ouvir
  readonly aoMudarConversas = this.conversasMudaram.ouvir
  readonly aoMudarServidores = this.servidoresMudaram.ouvir
  readonly aoMudarCanal = this.canalMudou.ouvir
  readonly aoMudarVoz = this.vozMudou.ouvir
  readonly aoAvisarVoz = this.vozAvisou.ouvir
  readonly aoMudarSaves = this.savesMudaram.ouvir
  readonly aoMudarRetro = this.retroMudou.ouvir
  readonly aoMudarPartidas = this.partidasMudaram.ouvir
  readonly aoMudarPartida = this.partidaMudou.ouvir
  readonly aoReceberPartida = this.partidaChegou.ouvir
  readonly aoReceberConvite = this.conviteChegou.ouvir
  readonly aoMudarJogos: ApiDoCelular['aoMudarJogos']
  readonly aoMudarConta: ApiDoCelular['aoMudarConta']
  readonly aoMudarColecao: ApiDoCelular['aoMudarColecao']
  readonly aoMudarCarregamento: ApiDoCelular['aoMudarCarregamento']
  readonly aoMudarAmigos: ApiDoCelular['aoMudarAmigos']
  readonly aoReceberPedido: ApiDoCelular['aoReceberPedido']

  constructor(private readonly opcoes: Opcoes) {
    const partes = (this.partes = {
      opcoes,
      visivel: () => opcoes.visivel?.() ?? true,
      ligarAvisosNaHora: (ligado) => this.ligarAvisosNaHora(ligado)
    } as Partes)
    partes.servidor = new Servidor(partes)
    partes.loja = new LojaSteam((url, o) => opcoes.buscar(url, o))
    partes.conta = this.conta = new ContaDoCelular(partes)
    partes.biblioteca = this.biblioteca = new Biblioteca(partes)
    partes.conquistas = this.conquistas = new ConquistasDoCelular(partes)
    partes.amigos = this.amigos = new AmigosDoCelular(partes)
    partes.guard = this.guard = new Guard(partes)
    this.telefone = new Telefone(partes)
    this.aoMudarConta = this.conta.mudou.ouvir
    this.aoMudarJogos = this.biblioteca.mudou.ouvir
    this.aoMudarColecao = this.conquistas.mudaram.ouvir
    this.aoMudarCarregamento = this.conquistas.carregamentoMudou.ouvir
    this.aoMudarAmigos = this.amigos.aoMudar
    this.aoReceberPedido = this.amigos.pedidoChegou.ouvir

    const pedir = partes.servidor.pedirComSessao
    const { imagensDoJogo } = this.biblioteca
    this.atualizacao = new Atualizacao({
      motor: opcoes.atualizador,
      // No celular, o jogo aberto é outro aplicativo e não depende do Kymera.
      jogoAberto: () => false,
      aoMudar: () => this.atualizacaoMudou.enviar(this.atualizacao.naTela())
    })
    this.anexos = new Anexos({
      pedir,
      buscar: (url, o) => opcoes.buscar(url, o),
      aoMudar: (anexos) => this.anexosMudaram.enviar(anexos)
    })
    this.conversas = new Conversas({
      pedir,
      aoSaberAnexos: (recursos) => this.anexos.receber(recursos),
      aoMudar: (conversas) => this.conversasMudaram.enviar(conversas),
      aoTerFirebase: (firebase) => this.telefone.ligarAvisos(firebase),
      aoOuvir: (aviso) => {
        if (aviso.tipo === 'amigos') {
          void this.amigos.atualizar()
          // Sem a amizade, a conversa some.
          return void this.conversas.buscar()
        }
        if (aviso.tipo === 'entrada') return void this.guard.buscar()
        this.servidores.ouvir(aviso)
        this.voz.ouvirAviso(aviso)
        this.partidas.ouvir(aviso)
      },
      aoConectar: () => {
        void this.guard.buscar()
        void this.amigos.atualizar()
        this.servidores.conectou()
        this.partidas.conectou()
      },
      abrirSoquete: opcoes.abrirSoquete
    })
    this.voz = new Voz({
      pedir,
      aoMudar: (estado) => this.vozMudou.enviar(estado),
      aoAvisar: (aviso) => this.vozAvisou.enviar(aviso)
    })
    this.servidores = new Servidores({
      voz: this.voz,
      pedir,
      aoMudar: (servidores) => this.servidoresMudaram.enviar(servidores),
      aoMudarCanal: (canal) => this.canalMudou.enviar(canal),
      seguir: (canais) => this.conversas.seguir(canais),
      capa: capaNaSteam
    })
    this.administracao = new Administracao({ pedir })
    this.perfis = new PerfisDosAmigos({ pedir, imagens: imagensDoJogo, icone: enderecoDoIconeDoPerfil, celular: true })
    this.etapas = new DuasEtapas({ pedir })
    this.backlog = new Backlog({ pedir, imagens: imagensDoJogo })
    this.relatos = new Relatos({
      pedir,
      versao: opcoes.versao,
      // Como "Android 16; SM-S938B", que é o que a página vê do aparelho.
      sistema: /Android[^;)]*(; [^;)]+)?/.exec(navigator.userAgent)?.[0].replace(/ Build.*/, '') ?? 'Android',
      abrir: (endereco) => opcoes.celular.abrirFora({ endereco })
    })
    this.protecao = new Protecao({
      pedir,
      aoMudarBloqueios: () => {
        void this.amigos.atualizar()
        void this.conversas.buscar()
        this.servidores.conectou()
      }
    })
    partes.partidas = this.partidas = new Partidas({
      pedir,
      aoMudar: (partidas) => {
        this.partidasMudaram.enviar(partidas)
        // O Android avisa mesmo com o Kymera fechado.
        const lembretes = partidas
          .filter((p) => p.lembrar && p.vai)
          .map((p) => ({ codigo: p.codigo, titulo: p.nome, jogo: p.jogo.nome, quando: Date.parse(p.quando) }))
        opcoes.celular.marcarLembretes({ lembretes }).catch((erro) => console.error('Lembretes:', erro))
      },
      aoMudarPartida: (codigo) => this.partidaMudou.enviar(codigo),
      jogos: () => (this.conta.dados?.jogos ?? []).map(({ nome, appId }) => ({ nome, appId })),
      soSteam: true,
      imagens: imagensDoJogo
    })
    this.pagina = new Pagina({
      loja: partes.loja,
      pedir,
      achar: (id) => {
        const jogo = this.biblioteca.naTela().find((j) => j.id === id)
        return jogo ? { nome: jogo.nome, appId: jogo.origem === 'steam' ? appIdDe(id) : null } : null
      },
      // Quem lê o save é o computador. Aqui chega o que ele guardou no Drive.
      doSave: async (id) => this.saves.progresso.find((p) => p.chave === id)?.doSave ?? null,
      // As páginas da Steam abrem no aplicativo dela, se a pessoa o tiver.
      abrir: (endereco) => opcoes.celular.abrirFora({ endereco })
    })
    partes.retro = this.retro = new Retro({
      versao: opcoes.versao,
      buscar: (url, o) => opcoes.buscar(url, o),
      conta: pedir,
      abrir: (endereco) => opcoes.celular.abrirFora({ endereco }),
      aoMudar: (retro) => {
        this.retroMudou.enviar(retro)
        this.conquistas.avisar()
      }
    })
    partes.saves = this.saves = new Saves({
      guarda: opcoes.guarda,
      buscar: opcoes.buscar,
      pedir,
      abrirGoogle: () => this.conta.abrirNoNavegador('/drive/ligar', {}, 'drive'),
      cancelar: () => opcoes.guarda.apagar('login'),
      aoMudar: (saves) => this.savesMudaram.enviar(saves),
      aoMudarProgresso: () => {
        this.biblioteca.avisar()
        this.conquistas.avisar()
      }
    })
    this.conta.comecar()
  }

  // Abrir, esconder e voltar

  /** Chamado ao abrir o aplicativo e ao voltar para ele. */
  async aoVoltar(): Promise<void> {
    await this.conta.pronto
    if (this.abriu) void this.atualizacao.procurarDeNovo()
    else void this.atualizacao.procurar()
    this.abriu = true
    if (!this.conta.sessao) return this.conta.buscarProvedores()
    this.ligarAvisosNaHora(this.partes.visivel())
    if (this.amigos.mudaram.alguemOuve) void this.amigos.atualizar()
    void this.guard.buscar()
    void this.retro.atualizarSeVelho()
    await this.conta.atualizarSeVelha()
  }

  /** Em segundo plano, nada fica ligado à internet. */
  aoEsconder(): void {
    this.amigos.esquecerPedidos()
    if (this.emChamada) return
    this.conversas.pausar()
    this.servidores.pausar()
    this.partidas.pausar()
  }

  /** Mantém a chamada viva com o Kymera em segundo plano. Nulo quando ela termina. */
  async mudarSala(sala: string | null): Promise<void> {
    this.emChamada = sala !== null
    const { celular } = this.opcoes
    if (sala !== null) return celular.comecarChamada({ sala })
    await celular.terminarChamada()
    if (!this.partes.visivel()) this.aoEsconder()
  }

  private ligarAvisosNaHora(ligado: boolean): void {
    this.conversas.ligar(ligado)
    this.servidores.ligar(ligado)
    this.partidas.ligar(ligado)
  }

  /** Um link de convite abriu o Kymera. Ele espera as telas pedirem, porque elas podem ainda não existir. */
  receberConvite(codigo: string): void {
    this.convite = codigo
    this.conviteChegou.enviar()
  }

  async pegarConvite(): Promise<string | null> {
    const convite = this.convite
    this.convite = null
    return convite
  }

  /** Um link ou um lembrete abriu uma partida. */
  receberPartida(codigo: string): void {
    this.partida = codigo
    this.partidaChegou.enviar()
  }

  async pegarPartida(): Promise<string | null> {
    const partida = this.partida
    this.partida = null
    return partida
  }

  // Conta

  verConta = () => this.conta.ver()
  buscarProvedores = () => this.conta.buscarProvedores()
  entrar = (provedor: Exclude<Provedor, 'email'>) => this.conta.entrar(provedor)
  pedirCodigoEmail = (email: string, humano: string | null) => this.conta.pedirCodigoEmail(email, humano)
  entrarComEmail = (numero: string) => this.conta.entrarComEmail(numero)
  cancelarEntrada = () => this.conta.cancelarEntrada()
  paginaFechada = () => this.conta.paginaFechada()
  receberRetorno = (endereco: string) => this.conta.receberRetorno(endereco)
  confirmarEtapa = (codigo: string) => this.conta.confirmarEtapa(codigo)
  pedirCodigoDaEtapa = () => this.conta.pedirCodigoDaEtapa()
  conferirGuard = () => this.conta.conferirGuard()
  cancelarEtapa = () => this.conta.cancelarEtapa()
  juntarContas = () => this.conta.juntarContas()
  desligarLogin = (provedor: Provedor) => this.conta.desligarLogin(provedor)
  escolherNome = (nome: string) => this.conta.escolherNome(nome)
  editarPerfil = (mudancas: MudancasDoPerfil) => this.conta.editarPerfil(mudancas)
  atualizar = () => this.conta.atualizar()
  sair = () => this.conta.sair()
  sairDosOutros = () => this.partes.servidor.pedirPelaPessoa('POST', '/sessoes/encerrar')
  apagarDadosDeAmigos = () => this.conta.apagar()

  // Biblioteca e conquistas

  listarJogos = () => this.biblioteca.listar()
  favoritarJogo = (id: string, favorito: boolean) => this.biblioteca.favoritar(id, favorito)
  abrirJogo = (id: string) => this.biblioteca.abrir(id)
  verColecao = () => this.conquistas.verColecao()
  verCarregamento = () => this.conquistas.verCarregamento()
  verConquistas = (id: string) => this.conquistas.ver(id)

  // Amigos

  verAmigos = () => this.amigos.ver()
  adicionarAmigo = (codigo: string) => this.amigos.mudar('POST', '/amigos', { codigo })
  aceitarAmigo = (id: string) => this.amigos.mudar('PUT', `/amigos/${encodeURIComponent(id)}`)
  desfazerAmigo = (id: string) => this.amigos.mudar('DELETE', `/amigos/${encodeURIComponent(id)}`)
  trocarCodigo = () => this.amigos.mudar('POST', '/codigo')
  copiarCodigo = () => this.copiarTexto(this.amigos.codigo)
  copiarTexto = (texto: string): Promise<void> => navigator.clipboard.writeText(texto)
  mostrarMusica = (mostrar: boolean) => this.amigos.mostrarMusica(mostrar)
  ouvirMusica = (musica: Musica) => this.amigos.ouvirMusica(musica)
  abrirRede = (rede: Rede, usuario: string) => this.amigos.abrirRede(rede, usuario)

  // Conversas

  verConversas = async (): Promise<ConversaNaTela[]> => this.conversas.naTela()
  lerConversa = (amigo: string, antes?: number) => this.conversas.ler(amigo, antes)
  enviarMensagem = (amigo: string, mensagem: MensagemNova, chave: string) => this.conversas.enviar(amigo, mensagem, chave)
  marcarLida = (amigo: string, ate: number) => this.conversas.marcarLida(amigo, ate)
  apagarMensagem = (id: number) => this.conversas.apagar(id)
  editarMensagem = (id: number, texto: string) => this.conversas.editar(id, texto)
  reagirNaConversa = (mensagem: number, emoji: string, por: boolean) => this.conversas.reagir(mensagem, emoji, por)

  // O que só existe no celular

  listarJogosDoCelular = () => this.telefone.listarJogos()
  abrirJogoDoCelular = (pacote: string) => this.telefone.abrirJogo(pacote)
  abrirPlayStore = () => this.telefone.abrirPlayStore()
  verJogoAberto = () => this.telefone.verJogoAberto()
  mostrarJogoAberto = (mostrar: boolean) => this.telefone.mostrarJogoAberto(mostrar)
  pedirAcessoAoUso = () => this.opcoes.celular.pedirAcessoAoUso()
  verAvisos = () => this.telefone.verAvisos()
  pedirAvisos = () => this.telefone.pedirAvisos()
  configurarAvisos = () => this.opcoes.celular.configurarAvisos()

  // Versões

  verAtualizacao = async (): Promise<AtualizacaoNaTela> => this.atualizacao.naTela()
  procurarAtualizacao = () => this.atualizacao.procurar()
  /** Verificação de rotina, com o aplicativo na tela. */
  procurarAtualizacaoDeNovo = () => this.atualizacao.procurarDeNovo()
  baixarAtualizacao = (): Promise<Resultado> => this.atualizacao.baixar()
  instalarAtualizacao = (): Promise<Resultado> => this.atualizacao.instalar()
  novidadesVistas = () => this.opcoes.guarda.gravar('novidades', this.opcoes.versao)

  async verNovidades(): Promise<NovidadesNaTela> {
    const { guarda, versao, novidades, anteriores } = this.opcoes
    const vista = await guarda.ler<string>('novidades')
    // Para quem acabou de instalar, tudo é novo: não há o que contar.
    if (vista === null) await this.novidadesVistas()
    return { versao, itens: novidades, anteriores, mostrar: vista !== null && vista !== versao }
  }

  async mudarIdioma(idioma: Idioma): Promise<void> {
    // Os nomes das conquistas vêm da Steam no idioma da pessoa.
    await this.opcoes.guarda.apagar('colecao')
    await this.opcoes.mudarIdioma(idioma)
  }
}
