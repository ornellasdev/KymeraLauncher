import { release } from 'node:os'
import { app, clipboard, Notification, powerMonitor, shell } from 'electron'
import {
  ACOES_DA_ADMINISTRACAO,
  ACOES_DA_PROTECAO,
  ACOES_DA_VOZ,
  ACOES_DAS_PARTIDAS,
  ACOES_DO_BACKLOG,
  ACOES_DOS_ANEXOS,
  ACOES_DOS_PERFIS,
  ACOES_DOS_RELATOS,
  ACOES_DOS_SERVIDORES,
  CANAIS,
  PROTOCOLO_CAPA,
  type ConversaNaTela,
  type MensagemNova,
  type Resultado
} from '../../compartilhado/api'
import { resumir } from '../../compartilhado/anexos'
import { t } from '../../compartilhado/idioma'
import { enderecoDaMusica, type Musica } from '../../compartilhado/musica'
import { enderecoDaRede } from '../../compartilhado/redes'
import { partidasNoTexto } from '../../compartilhado/partida'
import { Administracao } from '../administracao'
import { Amigos, capaDoAmigo, iconeDoAmigo } from '../amigos'
import { Anexos } from '../anexos'
import { avisarPedido } from '../avisos-de-amizade'
import { avisarPartida, avisoDoConvite, avisoDoLembrete } from '../avisos-de-partida'
import { atender } from '../canais'
import type { Resposta } from '../conta'
import { Conversas } from '../conversas'
import { Backlog } from '../backlog'
import { enviarAPrincipal as enviar, janelaPrincipal, mostrarKymera } from '../janela-principal'
import { Partidas } from '../partidas'
import { PerfisDosAmigos } from '../perfis'
import { Protecao } from '../protecao'
import { Relatos } from '../relatos'
import { Servidores, type Mencao } from '../servidores'
import { Spotify } from '../spotify'
import { Voz } from '../voz'
import { arquivoDe, atenderAcoes, buscar, PREFIXO_STEAM, type Partes } from './comum'

/** Tempo sem mexer no computador até aparecer como ausente. */
const AUSENTE_SEGUNDOS = 10 * 60
/** O resto da mensagem a pessoa lê no Kymera. */
const LETRAS_NO_AVISO = 200

/** Amigos, conversas, servidores, voz, partidas e o que protege a pessoa neles. */
export class Social {
  readonly amigos: Amigos
  readonly conversas: Conversas
  readonly servidores: Servidores
  readonly partidas: Partidas
  readonly voz: Voz
  private readonly anexos: Anexos
  private readonly administracao: Administracao
  private readonly perfis: PerfisDosAmigos
  private readonly backlog: Backlog
  private readonly relatos: Relatos
  private readonly protecao: Protecao
  /** Sem guardar o aviso, o Electron pode descartá-lo antes do clique. */
  private aviso: Notification | null = null
  /** A partida que a pessoa quer ver. Espera a interface pedir, porque ela pode ainda não ter aberto. */
  private partidaAberta: string | null = null

  constructor(private readonly partes: Partes) {
    const { conta, imagens } = partes
    const { foto } = imagens
    const pedir = <T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>> =>
      conta.pedirComSessao<T>(metodo, caminho, corpo)

    this.amigos = new Amigos({
      arquivo: () => arquivoDe('amigos', conta.id),
      pedir,
      jogoAberto: () => partes.abertos.jogoAberto(),
      spotify: new Spotify(() => this.amigos.musicaMudou()),
      longe: () => powerMonitor.getSystemIdleTime() >= AUSENTE_SEGUNDOS,
      emUso: () => janelaPrincipal()?.isFocused() ?? false,
      aoMudar: () => enviar(CANAIS.amigosMudaram, this.amigos.naTela()),
      aoReceberPedido: (pessoa) => {
        enviar(CANAIS.pedidoChegou, pessoa.nome)
        avisarPedido(pessoa, partes.overlay, () => enviar(CANAIS.abrirAmigos))
      }
    })
    this.anexos = new Anexos({ pedir, buscar, aoMudar: (novos) => enviar(CANAIS.anexosMudaram, novos) })
    this.conversas = new Conversas({
      pedir,
      aoOuvir: (aviso) => {
        if (aviso.tipo === 'amigos') {
          this.amigos.buscarDeNovo()
          // Sem a amizade, a conversa some.
          return void this.conversas.buscar()
        }
        this.servidores.ouvir(aviso)
        this.voz.ouvirAviso(aviso)
        this.partidas.ouvir(aviso)
      },
      aoConectar: () => {
        this.amigos.buscarDeNovo()
        this.servidores.conectou()
        this.partidas.conectou()
      },
      aoSaberAnexos: (recursos) => this.anexos.receber(recursos),
      aoMudar: (lista) => enviar(CANAIS.conversasMudaram, lista),
      aoReceber: (conversa) => this.avisarMensagem(conversa)
    })
    this.voz = new Voz({
      pedir,
      aoMudar: (estado) => enviar(CANAIS.vozMudou, estado),
      aoAvisar: (aviso) => enviar(CANAIS.vozAvisou, aviso),
      foto
    })
    this.servidores = new Servidores({
      pedir,
      aoMudar: (lista) => enviar(CANAIS.servidoresMudaram, lista),
      aoMudarCanal: (canal) => enviar(CANAIS.canalMudou, canal),
      aoMencionar: (mencao) => this.avisarMencao(mencao),
      seguir: (canais) => this.conversas.seguir(canais),
      voz: this.voz,
      foto,
      capa: capaDoAmigo,
      icone: iconeDoAmigo
    })
    this.partidas = new Partidas({
      pedir,
      aoMudar: (lista) => enviar(CANAIS.partidasMudaram, lista),
      aoMudarPartida: (codigo) => enviar(CANAIS.partidaMudou, codigo),
      jogos: () =>
        partes.jogos
          .listar()
          .map(({ id, origem, nome }) => ({ nome, appId: origem === 'steam' ? id.slice(PREFIXO_STEAM.length) : null })),
      imagens: imagens.deFora,
      foto,
      aoLembrar: (partida) =>
        avisarPartida({ ...avisoDoLembrete(partida), aoAbrir: () => this.abrirPartida(partida.codigo) }, partes.overlay)
    })
    this.administracao = new Administracao({ pedir, foto })
    this.perfis = new PerfisDosAmigos({
      pedir,
      imagens: imagens.deFora,
      icone: (caminho) => `${PROTOCOLO_CAPA}://icone-de-amigo/${caminho}`,
      celular: false
    })
    this.backlog = new Backlog({ pedir, imagens: imagens.deFora })
    this.relatos = new Relatos({
      pedir,
      versao: app.getVersion(),
      sistema: `${process.platform === 'win32' ? 'Windows' : 'Linux'} ${release()}`,
      abrir: (endereco) => shell.openExternal(endereco)
    })
    this.protecao = new Protecao({
      pedir,
      foto,
      aoMudarBloqueios: () => {
        this.amigos.buscarDeNovo()
        void this.conversas.buscar()
        this.servidores.conectou()
      }
    })
  }

  registrar(): void {
    const { amigos, conversas } = this
    atender(CANAIS.verAmigos, () => amigos.naTela())
    atender(CANAIS.adicionarAmigo, (_, codigo: unknown) => amigos.adicionar(String(codigo)))
    atender(CANAIS.aceitarAmigo, (_, id: unknown) => amigos.aceitar(String(id)))
    atender(CANAIS.desfazerAmigo, (_, id: unknown) => amigos.desfazer(String(id)))
    atender(CANAIS.copiarCodigo, () => clipboard.writeText(amigos.naTela().codigo))
    atender(CANAIS.trocarCodigo, () => amigos.trocarCodigo())
    atender(CANAIS.mudarModo, (_, modo: unknown) => amigos.mudarModo(modo))
    atender(CANAIS.mostrarMusica, (_, mostrar: unknown) => amigos.mostrarMusica(mostrar === true))
    atender(CANAIS.ouvirMusica, async (_, musica: Musica): Promise<Resultado> => {
      try {
        await shell.openExternal(enderecoDaMusica(musica))
        return { ok: true }
      } catch (erro) {
        console.error('Não foi possível abrir o Spotify:', erro)
        return { ok: false, erro: 'Não foi possível abrir o Spotify.' }
      }
    })
    atender(CANAIS.abrirRede, async (_, rede: unknown, usuario: unknown): Promise<Resultado> => {
      const endereco = enderecoDaRede(rede, usuario)
      try {
        if (!endereco) throw new Error('fora da lista')
        await shell.openExternal(endereco)
        return { ok: true }
      } catch (erro) {
        console.error('Não foi possível abrir a rede social:', erro)
        return { ok: false, erro: 'Não foi possível abrir a rede social.' }
      }
    })

    atender(CANAIS.verConversas, () => conversas.naTela())
    atender(CANAIS.lerConversa, (_, amigo: unknown, antes: unknown) =>
      conversas.ler(String(amigo), Number(antes) || undefined)
    )
    atender(CANAIS.enviarMensagem, (_, amigo: unknown, mensagem: MensagemNova, chave: unknown) =>
      conversas.enviar(String(amigo), mensagem, String(chave))
    )
    atender(CANAIS.marcarLida, (_, amigo: unknown, ate: unknown) => conversas.marcarLida(String(amigo), Number(ate)))
    atender(CANAIS.apagarMensagem, (_, id: unknown) => conversas.apagar(Number(id)))
    atender(CANAIS.editarMensagem, (_, id: unknown, texto: unknown) => conversas.editar(Number(id), String(texto)))
    atender(CANAIS.reagirNaConversa, (_, id: unknown, emoji: unknown, por: unknown) =>
      conversas.reagir(Number(id), String(emoji), por === true)
    )

    atenderAcoes(CANAIS.anexos, ACOES_DOS_ANEXOS, this.anexos)
    atenderAcoes(CANAIS.servidores, ACOES_DOS_SERVIDORES, this.servidores)
    atenderAcoes(CANAIS.voz, ACOES_DA_VOZ, this.voz)
    atenderAcoes(CANAIS.administracao, ACOES_DA_ADMINISTRACAO, this.administracao)
    atenderAcoes(CANAIS.protecao, ACOES_DA_PROTECAO, this.protecao)
    atenderAcoes(CANAIS.perfis, ACOES_DOS_PERFIS, this.perfis)
    atenderAcoes(CANAIS.backlog, ACOES_DO_BACKLOG, this.backlog)
    atenderAcoes(CANAIS.relatos, ACOES_DOS_RELATOS, this.relatos)
    atenderAcoes(CANAIS.partidas, ACOES_DAS_PARTIDAS, this.partidas)
    atender(CANAIS.pegarPartida, () => {
      const codigo = this.partidaAberta
      this.partidaAberta = null
      return codigo
    })
  }

  /** Liga ou desliga tudo o que fala com o servidor. */
  ligar(ligado: boolean): void {
    this.amigos.ligar(ligado)
    this.conversas.ligar(ligado)
    this.servidores.ligar(ligado)
    this.partidas.ligar(ligado)
  }

  fecharAviso(): void {
    this.aviso?.close()
  }

  /** Avisa os amigos e a sala de voz de que a pessoa saiu. */
  async despedir(): Promise<void> {
    await Promise.allSettled([this.amigos.despedir(), this.voz.despedir()])
  }

  readonly abrirPartida = (codigo: string): void => {
    this.partidaAberta = codigo
    enviar(CANAIS.partidaChegou, null)
  }

  private async avisarMensagem({ amigo, nome, ultima }: ConversaNaTela): Promise<void> {
    // Quem está com o Kymera na frente vê a contagem na própria tela.
    if (janelaPrincipal()?.isFocused() || !Notification.isSupported()) return
    const [codigo] = partidasNoTexto(ultima.texto)
    const convite = codigo ? await this.partidas.ver(codigo) : null
    // Um convite cancelado enquanto chegava vira uma mensagem comum.
    if (convite?.ok) {
      const { codigo } = convite.partida
      const participar = async () => {
        if ((await this.partidas.responder(codigo, true)).ok) return
        // Sem vaga ou sem internet, a pessoa vê o motivo na partida.
        mostrarKymera()
        this.abrirPartida(codigo)
      }
      return avisarPartida(
        {
          ...avisoDoConvite(nome, convite.partida),
          acao: { nome: t('Participar'), fazer: () => void participar() },
          aoAbrir: () => this.abrirPartida(codigo)
        },
        this.partes.overlay
      )
    }
    this.notificar(nome, resumir(ultima), () => enviar(CANAIS.abrirConversa, amigo))
  }

  private avisarMencao(mencao: Mencao): void {
    if (janelaPrincipal()?.isFocused() || !Notification.isSupported()) return
    const { nome, servidor, canal, nomeDoCanal, nomeDoServidor } = mencao
    const titulo = t('{nome} em #{canal}, {servidor}', { nome, canal: nomeDoCanal, servidor: nomeDoServidor })
    this.notificar(titulo, resumir(mencao), () => enviar(CANAIS.abrirCanal, { servidor, canal }))
  }

  private notificar(titulo: string, texto: string, aoAbrir: () => void): void {
    this.aviso?.close()
    this.aviso = new Notification({ title: titulo, body: texto.slice(0, LETRAS_NO_AVISO) })
    this.aviso.on('click', () => {
      mostrarKymera()
      aoAbrir()
    })
    this.aviso.show()
  }
}
