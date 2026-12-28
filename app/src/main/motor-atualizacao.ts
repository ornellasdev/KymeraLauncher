import { spawn } from 'node:child_process'
import { createReadStream, readFileSync } from 'node:fs'
import { createHash, timingSafeEqual } from 'node:crypto'
import { join } from 'node:path'
import { app } from 'electron'
import type { AppUpdater } from 'electron-updater'
import { ErroAtualizacao, urlDoFeedDeTeste, type Motor } from './atualizacao'
import { limparAmbiente } from './comando'

declare const __KYMERA_TESTE_ATUALIZACOES__: boolean

type Instalacao = 'appimage' | 'pacman' | 'nsis'

/** Como esta cópia foi instalada, ou `null` se ela não se atualiza sozinha. */
function descobrirInstalacao(): Instalacao | null {
  // Vazia, a variável desliga a procura. Com um endereço, troca o lugar das versões, para testes.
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

function hashSha512(arquivo: string): Promise<Buffer> {
  return new Promise((resolver, rejeitar) => {
    const hash = createHash('sha512')
    const fluxo = createReadStream(arquivo)
    fluxo.on('data', (parte) => hash.update(parte))
    fluxo.once('error', rejeitar)
    fluxo.once('end', () => resolver(hash.digest()))
  })
}

export function criarMotor(): Motor | null {
  const instalacao = descobrirInstalacao()
  if (!instalacao) return null

  let carregado: Promise<AppUpdater> | undefined
  const carregar = () => (carregado ??= criarAtualizador(instalacao))
  let baixado = ''
  let sha512Esperado = ''

  return {
    pedeSenha: instalacao === 'pacman',

    async procurar() {
      const resposta = await (await carregar()).checkForUpdates()
      sha512Esperado = ''
      if (!resposta?.isUpdateAvailable) return null
      sha512Esperado = resposta.updateInfo.files?.[0]?.sha512 ?? resposta.updateInfo.sha512 ?? ''
      if (!sha512Esperado) throw new ErroAtualizacao('Não foi possível verificar a integridade da atualização.')
      const { version, releaseNotes } = resposta.updateInfo
      return { versao: version, notas: typeof releaseNotes === 'string' ? releaseNotes : '' }
    },

    async baixar(aoProgredir) {
      const atualizador = await carregar()
      const ouvir = ({ percent }: { percent: number }) => aoProgredir(percent)
      atualizador.on('download-progress', ouvir)
      try {
        baixado = (await atualizador.downloadUpdate())[0] ?? ''
        const esperado = Buffer.from(sha512Esperado, 'base64')
        if (esperado.length !== 64 || esperado.toString('base64') !== sha512Esperado) {
          throw new ErroAtualizacao('Não foi possível verificar a integridade da atualização.')
        }
        const recebido = await hashSha512(baixado)
        if (!timingSafeEqual(recebido, esperado)) {
          baixado = ''
          throw new ErroAtualizacao('A atualização não passou pela verificação de integridade.')
        }
      } finally {
        atualizador.off('download-progress', ouvir)
      }
    },

    async instalar() {
      const atualizador = await carregar()
      const esperado = Buffer.from(sha512Esperado, 'base64')
      if (!baixado || esperado.length !== 64 || !timingSafeEqual(await hashSha512(baixado), esperado)) {
        baixado = ''
        throw new ErroAtualizacao('A atualização não passou pela verificação de integridade.')
      }
      if (instalacao === 'pacman') {
        await instalarComPacman(baixado)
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
