import { app, Notification, shell } from 'electron'
import {
  ACOES_DO_RETRO,
  CANAIS,
  PROTOCOLO_CAPA,
  type Carregamento,
  type ConquistaFeita,
  type ResultadoConquistas
} from '../../compartilhado/api'
import { t } from '../../compartilhado/idioma'
import { atender } from '../canais'
import { Colecao } from '../colecao'
import { enviarAPrincipal as enviar, janelaPrincipal, mostrarKymera } from '../janela-principal'
import { Retro, type ResumoDaPartida } from '../retro'
import { guardarRetroEm } from '../retro-guardado'
import { cofre } from './cofre'
import { arquivoDe, atenderAcoes, buscar, ninguemEntrou, nosDados, PREFIXO_STEAM, SERVIDOR, type Partes } from './comum'

/** Conquistas da Steam, do Kymera e do RetroAchievements, juntas na coleção da pessoa. */
export class Conquistas {
  readonly colecao: Colecao
  readonly retro: Retro
  private carregamento: Carregamento | null = null
  /** Busca de conquistas em andamento. Quem entra ou muda de login começa outra. */
  private busca: object | null = null
  /** Ícones do último jogo aberto no perfil. A interface só conhece a posição de cada um. */
  private icones: { appId: string; enderecos: (string | null)[] } = { appId: '', enderecos: [] }
  /** Sem guardar o aviso, o Electron pode descartá-lo antes do clique. */
  private avisoDoRetro: Notification | null = null

  constructor(private readonly partes: Partes) {
    const { conta, loja } = partes
    this.colecao = new Colecao({
      arquivo: nosDados('conquistas.json'),
      listar: (appId) => conta.listarConquistas(appId),
      raridades: (appId) => loja.raridades(appId),
      aoMudar: () => this.avisar()
    })
    this.retro = new Retro({
      versao: app.getVersion(),
      buscar,
      abrir: (endereco) => shell.openExternal(endereco),
      imagem: (caminho) => `${PROTOCOLO_CAPA}://retro${caminho}`,
      endereco: process.env.KYMERA_RETRO || undefined,
      ...(SERVIDOR && { conta: (metodo, caminho, corpo) => conta.pedirComSessao(metodo, caminho, corpo) }),
      aoMudar: (estado) => {
        enviar(CANAIS.retroMudou, estado)
        // Os jogos de emulador da biblioteca mostram estas conquistas.
        partes.jogos.avisar()
        this.avisar()
        partes.social.amigos.algoMudou()
      },
      aoTerminarPartida: (resumo) => this.contarPartida(resumo)
    })
  }

  registrar(): void {
    atender(CANAIS.verConquistas, (_, id: unknown) => this.ver(String(id)))
    atender(CANAIS.verColecao, () => this.verColecao())
    atender(CANAIS.verCarregamento, () => this.carregamento)
    atenderAcoes(CANAIS.retro, ACOES_DO_RETRO, this.retro)
  }

  avisar(): void {
    enviar(CANAIS.colecaoMudou, this.verColecao())
  }

  abrirRetro(): void {
    const { conta } = this.partes
    const ninguem = ninguemEntrou(conta)
    void this.retro.usar(
      ninguem ? null : (conta.id ?? 'sem-conta'),
      ninguem ? null : guardarRetroEm(arquivoDe('retro', conta.id), cofre)
    )
  }

  /** As contagens primeiro, porque são elas que dizem quais jogos têm conquistas novas. */
  async atualizar(): Promise<void> {
    if (this.busca) return
    const { conta } = this.partes
    const esta = (this.busca = {})
    const mostrar = (etapa: Carregamento['etapa']) => (feitos: number, total: number) => {
      if (this.busca === esta && total > 0) this.mudarCarregamento({ etapa, feitos, total })
    }
    await conta.atualizarConquistas(mostrar('contagem'))
    if (this.busca !== esta) return
    const jogos = [...conta.jogos].sort((a, b) => b.minutosJogados - a.minutosJogados)
    await this.colecao.sincronizar(
      jogos.map(({ appId }) => ({ appId, feitas: conta.conquistas(appId)?.feitas ?? 0 })),
      mostrar('detalhes')
    )
    if (this.busca === esta) this.pararBusca()
  }

  pararBusca(): void {
    if (!this.busca) return
    this.busca = null
    this.mudarCarregamento(null)
  }

  /** Para a busca e apaga o que veio da Steam, que era de outra conta ou está em outro idioma. */
  esquecer(): void {
    this.pararBusca()
    this.colecao.apagar()
  }

  iconeNaPosicao(appId: string, posicao: number): string | null | undefined {
    return appId === this.icones.appId ? this.icones.enderecos[posicao] : null
  }

  iconeDaFeita(appId: string, arquivo: string): string | null | undefined {
    return this.colecao.doJogo(appId).find((c) => c.icone?.endsWith(`/${arquivo}`))?.icone
  }

  private mudarCarregamento(novo: Carregamento | null): void {
    this.carregamento = novo
    enviar(CANAIS.carregamentoMudou, novo)
  }

  private verColecao(): ConquistaFeita[] {
    const { conta, jogos, imagens } = this.partes
    const ninguem = ninguemEntrou(conta)
    return [
      ...(conta.conectada ? jogos.daSteam() : []).flatMap(({ appId }) =>
        this.colecao.doJogo(appId).map((c) => ({
          ...c,
          jogo: PREFIXO_STEAM + appId,
          // O nome do arquivo identifica o ícone sem mostrar o endereço à interface.
          icone: c.icone && `${PROTOCOLO_CAPA}://feita/${appId}/${c.icone.split('/').pop()}`
        }))
      ),
      ...(ninguem ? [] : jogos.progresso.colecao().map((c) => ({ ...c, icone: c.icone && imagens.midia(c.icone) }))),
      ...this.retro.colecao(ninguem ? [] : jogos.biblioteca.listar().filter((j) => j.tipo === 'emulador'))
    ]
  }

  private async ver(id: string): Promise<ResultadoConquistas> {
    const { conta, jogos, loja } = this.partes
    if (jogos.contados().some((j) => j.id === id)) return { ok: true, conquistas: jogos.progresso.conquistas(id) }
    const deEmulador = jogos.biblioteca.buscar(id)
    if (deEmulador?.tipo === 'emulador') return this.retro.verPeloNome(deEmulador.nome)
    const jogo = jogos.buscarSteam(id)
    if (!jogo) return { ok: false, erro: 'Esse jogo não está mais na biblioteca.' }
    const [resultado, raridades] = await Promise.all([
      conta.listarConquistas(jogo.appId),
      loja.raridades(jogo.appId).catch(() => null)
    ])
    if (!resultado.ok) return resultado
    this.icones = { appId: jogo.appId, enderecos: resultado.conquistas.map((c) => c.icone) }
    return {
      ok: true,
      conquistas: resultado.conquistas.map((c, i) => ({
        ...c,
        raridade: c.nome !== null ? (raridades?.get(c.nome) ?? null) : null,
        icone: c.icone?.startsWith('https://') ? `${PROTOCOLO_CAPA}://conquista/${jogo.appId}/${i}` : null
      }))
    }
  }

  /** Um aviso só, no fim: durante o jogo, o emulador já mostra cada conquista. */
  private contarPartida({ quantas, jogo }: ResumoDaPartida): void {
    if (janelaPrincipal()?.isFocused() || !Notification.isSupported()) return
    this.avisoDoRetro?.close()
    this.avisoDoRetro = new Notification({
      title: quantas === 1 ? t('Você fez 1 conquista') : t('Você fez {quantas} conquistas', { quantas }),
      body: jogo ?? 'RetroAchievements'
    })
    this.avisoDoRetro.on('click', mostrarKymera)
    this.avisoDoRetro.show()
  }
}
