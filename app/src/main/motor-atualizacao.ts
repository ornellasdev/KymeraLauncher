import { spawn } from 'node:child_process'
import { createReadStream, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { app } from 'electron'
import type { AppUpdater } from 'electron-updater'
import { ErroAtualizacao, urlDoFeedDeTeste, type Motor } from './atualizacao'
import { limparAmbiente } from './comando'
import { hashPublicado } from './integridade'

declare const __KYMERA_TESTE_ATUALIZACOES__: boolean

type Instalacao = 'appimage' | 'pacman' | 'nsis'

/** Como esta cópia foi instalada, ou `null` se ela não se atualiza sozinha. */
function descobrirInstalacao(): Instalacao | null {
  // Vazia, a variável desliga a procura. Com um endereço, troca o lugar das versões nas compilações de teste.
  if (!app.isPackaged || process.env.KYMERA_ATUALIZACOES === '') return null
  // A Microsoft Store atualiza sozinha o que instala.
  if (process.platform === 'win32') return process.windowsStore ? null : 'nsis'
  if (process.platform !== 'linux') return null
  if (process.env.APPIMAGE) return 'appimage'
  try {
    const tipo = readFileSync(join(process.resourcesPath, 'package-type'), 'utf8').trim()
    return tipo === 'pacman' ? 'pacman' : null
  } catch {
    return null
  }
}

/** Instala com o pacman. O sistema mostra a própria janela de senha. */
function instalarComPacman(pacote: string): Promise<void> {
  return new Promise((resolver, rejeitar) => {
    const processo = spawn('pkexec', ['pacman', '-U', '--noconfirm', pacote], {
      env: limparAmbiente(process.env),
      stdio: ['ignore', 'ignore', 'pipe']
    })
    let saida = ''
    processo.stderr.on('data', (parte) => (saida += parte))
    processo.once('error', rejeitar)
    processo.once('close', (codigo) => {
      if (codigo === 0) resolver()
      else if (codigo === 126) rejeitar(new ErroAtualizacao('A senha não foi informada. Nada mudou.'))
      else rejeitar(new Error(`O pacman terminou com o código ${codigo}: ${saida}`))
    })
  })
}

/** O atualizador só é carregado quando é usado, para não atrasar a abertura. */
async function criarAtualizador(instalacao: Instalacao): Promise<AppUpdater> {
  const { AppImageUpdater, NsisUpdater, PacmanUpdater } = await import('electron-updater')
  const Atualizador = { appimage: AppImageUpdater, pacman: PacmanUpdater, nsis: NsisUpdater }[instalacao]
  const atualizador = new Atualizador()
  atualizador.logger = null
  atualizador.autoDownload = false
  atualizador.autoInstallOnAppQuit = false
  // Sem alguém ouvindo, um erro derrubaria o aplicativo. Quem chama já recebe a falha.
  atualizador.on('error', () => {})
  const buildDeTeste = typeof __KYMERA_TESTE_ATUALIZACOES__ !== 'undefined' && __KYMERA_TESTE_ATUALIZACOES__
  const endereco = urlDoFeedDeTeste(process.env, app.isPackaged, buildDeTeste)
  if (endereco) atualizador.setFeedURL({ provider: 'generic', url: endereco })
  return atualizador
}

async function hashSha512(arquivo: string): Promise<Buffer> {
  const hash = createHash('sha512')
  for await (const parte of createReadStream(arquivo)) hash.update(parte)
  return hash.digest()
}

export function criarMotor(): Motor | null {
  const instalacao = descobrirInstalacao()
  if (!instalacao) return null

  let carregado: Promise<AppUpdater> | undefined
  const carregar = () => (carregado ??= criarAtualizador(instalacao))
  let publicados: { url: string; sha512?: string }[] = []
  let baixado: { arquivo: string; hash: Buffer } | null = null

  /** O arquivo espera no disco até a pessoa instalar, então é conferido ao chegar e outra vez antes de abrir. */
  async function conferir(): Promise<string> {
    if (baixado && (await hashSha512(baixado.arquivo).catch(() => null))?.equals(baixado.hash)) return baixado.arquivo
    baixado = null
    throw new ErroAtualizacao('A atualização não passou pela verificação de integridade.')
  }

  return {
    pedeSenha: instalacao === 'pacman',

    async procurar() {
      const resposta = await (await carregar()).checkForUpdates()
      if (!resposta?.isUpdateAvailable) return null
      const { version, releaseNotes, files } = resposta.updateInfo
      publicados = files
      return { versao: version, notas: typeof releaseNotes === 'string' ? releaseNotes : '' }
    },

    async baixar(aoProgredir) {
      const atualizador = await carregar()
      const ouvir = ({ percent }: { percent: number }) => aoProgredir(percent)
      atualizador.on('download-progress', ouvir)
      try {
        // Uma busca de rotina pode trocar a lista no meio do download.
        const lista = publicados
        const arquivo = (await atualizador.downloadUpdate())[0] ?? ''
        const hash = hashPublicado(lista, arquivo)
        if (!hash) throw new ErroAtualizacao('Não foi possível verificar a integridade da atualização.')
        baixado = { arquivo, hash }
        await conferir()
      } finally {
        atualizador.off('download-progress', ouvir)
      }
    },

    async instalar() {
      const atualizador = await carregar()
      const arquivo = await conferir()
      if (instalacao === 'pacman') {
        await instalarComPacman(arquivo)
        app.relaunch()
        app.quit()
        return
      }
      const falha = new Promise<never>((_, rejeitar) => atualizador.once('error', rejeitar))
      // A versão nova pode abrir antes de esta fechar.
      app.releaseSingleInstanceLock()
      atualizador.quitAndInstall(true, true)
      // Se der certo, o aplicativo fecha antes de a espera terminar.
      const espera = new Promise<never>((_, rejeitar) =>
        setTimeout(() => rejeitar(new Error('O instalador não abriu.')), 30_000)
      )
      await Promise.race([falha, espera]).catch((erro) => {
        app.requestSingleInstanceLock()
        throw erro
      })
    }
  }
}
