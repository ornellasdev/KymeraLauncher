import { homedir, hostname, userInfo } from 'node:os'
import { app, Notification } from 'electron'
import { ACOES_DOS_SAVES, CANAIS } from '../../compartilhado/api'
import { t } from '../../compartilhado/idioma'
import { traduzirMensagem } from '../../compartilhado/mensagens'
import type { DoSave } from '../../compartilhado/progresso'
import lugaresDosSaves from '../../../dados/lugares-dos-saves.json?asset'
import { jogoComLeitor, lerConquistasDoSave } from '../conquistas-do-save'
import { enviarAPrincipal as enviar, mostrarKymera } from '../janela-principal'
import type { LojaSteam } from '../loja-steam'
import { procurar, type ArquivoDeSave } from '../saves/arquivos'
import { Catalogo } from '../saves/lugares'
import { Saves, type SaveNaoGuardado } from '../saves/saves'
import { VigiaDoSave } from '../vigia-do-save'
import { cofre } from './cofre'
import { arquivoDe, atenderAcoes, buscar, escolherNoSistema, nosDados, type Partes } from './comum'

const ESPERA_DOS_SAVES_MS = 10_000

type BuscarConquistas = LojaSteam['conquistas']

/** O backup no Google Drive e as conquistas que os saves comprovam. */
export class ParteDosSaves {
  readonly catalogo = new Catalogo(lugaresDosSaves)
  readonly saves: Saves
  private readonly vigia: VigiaDoSave
  /** Sem guardar o aviso, o Electron pode descartá-lo antes do clique. */
  private aviso: Notification | null = null
  /** Conta com o Drive ligado agora. */
  private driveDe: string | null = null
  /** Conta que já começou a guardar. */
  private comecouDe: string | null = null
  private espera: NodeJS.Timeout | undefined

  constructor(private readonly partes: Partes) {
    const { conta } = partes
    this.saves = new Saves({
      arquivo: () => (conta.id ? arquivoDe('saves', conta.id) : null),
      cofre,
      catalogo: this.catalogo,
      sistema: {
        plataforma: process.platform,
        casa: homedir(),
        usuario: userInfo().username,
        documentos: app.getPath('documents'),
        ambiente: process.env
      },
      nomeDoComputador: hostname(),
      reservas: nosDados('saves-anteriores'),
      jogos: () => partes.jogos.instaladosAqui(),
      raizDaSteam: () => partes.jogos.raizSteam,
      steamId: () => partes.jogos.steamId(),
      rodando: (id) => partes.abertos.rodandoAgora(id),
      conta,
      enderecoDoDrive: process.env.KYMERA_DRIVE || undefined,
      buscar,
      escolherPasta: () =>
        escolherNoSistema({ title: t('Escolher a pasta do save'), properties: ['openDirectory', 'showHiddenFiles'] }),
      aoMudar: (estado) => {
        enviar(CANAIS.savesMudaram, estado)
        // Ao abrir o Kymera, ao entrar na conta e quando a pessoa liga o Drive.
        const drive = estado.drive === 'ligado' ? conta.id : null
        if (drive === this.driveDe) return
        this.driveDe = drive
        if (drive) void partes.jogos.progresso.sincronizar()
      },
      aoNaoGuardar: (save) => this.contarFalha(save)
    })
    this.vigia = new VigiaDoSave({
      steamId: () => partes.jogos.steamId(),
      aoMudar: async ({ id, chave }, arquivos) => {
        const appId = jogoComLeitor(chave)
        if (appId && conta.conectada) await this.conferir(id, appId, arquivos)
      }
    })
  }

  registrar(): void {
    atenderAcoes(CANAIS.saves, ACOES_DOS_SAVES, this.saves)
  }

  /** Só depois de a biblioteca da conta estar aberta, para os jogos dela já estarem na lista. */
  comecar(): void {
    const { conta } = this.partes
    if (conta.id === this.comecouDe) return
    this.comecouDe = conta.id
    clearTimeout(this.espera)
    this.vigia.esquecer()
    const idDaConta = conta.id
    // O Kymera acabou de abrir, e as listas das lojas ainda estão chegando.
    if (idDaConta) {
      this.espera = setTimeout(() => {
        if (conta.id !== idDaConta) return
        void this.saves.comecar()
        void this.lerSaves()
      }, ESPERA_DOS_SAVES_MS)
    }
  }

  /** Lê os saves que mudaram e, com um jogo aberto, continua de olho neles. */
  lerSaves(): Promise<void> {
    const { conta, jogos, abertos } = this.partes
    const contados = new Set(conta.conectada ? jogos.contados().map((j) => j.id) : [])
    return this.vigia.vigiar(
      contados.size > 0 ? this.saves.onde((id, chave) => contados.has(id) && jogoComLeitor(chave) !== null) : [],
      Boolean(abertos.sessoes.atual || abertos.naSteam)
    )
  }

  /** As conquistas da Steam que o save de um jogo de fora dela comprova, para a página do jogo. */
  async doSave(id: string, buscarConquistas: BuscarConquistas): Promise<DoSave | null> {
    const { jogos } = this.partes
    // Nos jogos da Steam, quem conta é a conta de lá.
    if (!jogos.contados().some((j) => j.id === id)) return null
    const [save] = this.saves.onde((qual, chave) => qual === id && jogoComLeitor(chave) !== null)
    const appId = save && jogoComLeitor(save.chave)
    if (!appId) return null
    await this.conferir(id, appId, await procurar(save.lugares, jogos.steamId()), buscarConquistas, true)
    return jogos.progresso.total(id)?.doSave ?? { appId, total: 0, feitas: {} }
  }

  /** Confere no save o que a pessoa já fez em um jogo de fora da Steam. */
  private async conferir(
    id: string,
    appId: string,
    arquivos: ArquivoDeSave[],
    buscarConquistas: BuscarConquistas = (qual) => this.partes.loja.conquistas(qual),
    sempre = false
  ): Promise<void> {
    const { jogos } = this.partes
    const de = jogos.dono
    const provadas = await lerConquistasDoSave(appId, arquivos)
    const antes = jogos.progresso.total(id)?.doSave
    // A lista da Steam só é pedida se houver algo novo, ou se alguém for vê-la.
    if (!provadas || (!sempre && antes && [...provadas].every((c) => c in antes.feitas))) return
    const publicadas = await buscarConquistas(appId)
    // A pessoa pode ter trocado de conta durante a consulta.
    if (de === jogos.dono) jogos.progresso.receberDoSave(id, appId, publicadas, provadas, new Date())
  }

  private contarFalha({ nome, erro, duvida }: SaveNaoGuardado): void {
    if (!Notification.isSupported()) return
    this.aviso?.close()
    this.aviso = new Notification({
      title: t('O save de {nome} não foi guardado', { nome }),
      body: erro
        ? traduzirMensagem(erro)
        : duvida
          ? t('O Kymera achou pastas em que o save pode estar. Clique para dizer qual é.')
          : t('O Kymera não achou a pasta do save. Clique para escolher.')
    })
    this.aviso.on('click', () => {
      mostrarKymera()
      enviar(CANAIS.abrirSaves)
    })
    this.aviso.show()
  }
}
