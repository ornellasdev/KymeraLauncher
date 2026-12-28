import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { promisify } from 'node:util'
import type { Musica } from '../compartilhado/musica'
import { limparAmbiente } from './comando'

const executar = promisify(execFile)
const OLHAR_MS = 10_000
/** O PowerShell pode cair quando o Windows reinicia os controles de mídia. */
const ESPERA_PARA_REABRIR_MS = 60_000
const LIMITE_DA_IMAGEM = 1024 * 1024

/** O endereço padrão dos tocadores no Linux: https://specifications.freedesktop.org/mpris-spec/latest/ */
const PERGUNTA = [
  '--user', '--json=short', '--auto-start=no', '--timeout=3', 'call',
  'org.mpris.MediaPlayer2.spotify', '/org/mpris/MediaPlayer2',
  'org.freedesktop.DBus.Properties', 'GetAll', 's', 'org.mpris.MediaPlayer2.Player'
]

/** Lê a resposta do `busctl`. Um anúncio, um podcast ou um arquivo do próprio computador não contam como música. */
export function lerDoLinux(saida: string): Musica | null {
  const { PlaybackStatus: situacao, Metadata: dados } = JSON.parse(saida).data[0]
  if (situacao?.data !== 'Playing') return null
  const ler = (campo: string) => dados?.data?.[campo]?.data
  const faixa = /^(?:\/com\/spotify\/track\/|spotify:track:)([A-Za-z0-9]{22})$/.exec(String(ler('mpris:trackid')))?.[1]
  const nome = ler('xesam:title')
  const artista = [ler('xesam:artist') ?? []].flat().join(', ')
  return faixa && nome && artista ? { nome, artista, faixa } : null
}

/** Como o PowerShell espera uma resposta do Windows e lê uma imagem dele. */
export const AJUDANTES = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$tarefa = [WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
  $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1'
} | Select-Object -First 1
function Esperar($pedido, $tipo) {
  $espera = $tarefa.MakeGenericMethod($tipo).Invoke($null, @($pedido))
  if (-not $espera.Wait(5000)) { throw 'demorou' }
  $espera.Result
}
$aberta = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
# O PowerShell não acha este método pelo nome, porque recebe a imagem como um objeto COM sem tipo.
$abrir = [System.IO.WindowsRuntimeStreamExtensions].GetMethod('AsStreamForRead', [Type[]]@([Windows.Storage.Streams.IInputStream, Windows.Storage.Streams, ContentType = WindowsRuntime]))
function LerImagem($referencia) {
  if (-not $referencia) { return $null }
  $fluxo = $abrir.Invoke($null, @(Esperar ($referencia.OpenReadAsync()) $aberta))
  try {
    $memoria = New-Object System.IO.MemoryStream
    $fluxo.CopyTo($memoria)
    if ($memoria.Length -gt ${LIMITE_DA_IMAGEM}) { return $null }
    [Convert]::ToBase64String($memoria.ToArray())
  } finally { $fluxo.Dispose() }
}
`

/**
 * Pergunta aos controles de mídia do Windows, os mesmos da tela de bloqueio, e escreve uma linha a cada mudança:
 * https://learn.microsoft.com/uwp/api/windows.media.control. Termina sozinho se o Kymera fechar.
 */
const ROTEIRO = `${AJUDANTES}
$central = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$ficha = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime]
$controles = Esperar ($central::RequestAsync()) $central
$antes = ''
$lida = ''
$leituras = 0
$imagem = $null
while (Get-Process -Id $env:KYMERA_PROCESSO -ErrorAction SilentlyContinue) {
  $agora = 'null'
  try {
    foreach ($sessao in $controles.GetSessions()) {
      if ($sessao.SourceAppUserModelId -notlike '*Spotify*') { continue }
      if ([string]$sessao.GetPlaybackInfo().PlaybackStatus -ne 'Playing') { continue }
      $musica = Esperar ($sessao.TryGetMediaPropertiesAsync()) $ficha
      $qual = [string]$musica.Title + [char]10 + [string]$musica.Artist
      if ($qual -ne $lida) { $lida = $qual; $leituras = 0; $imagem = $null }
      # A capa pode chegar um pouco depois do nome, então ela é lida duas vezes.
      if ($leituras -lt 2) {
        $leituras++
        try { $imagem = LerImagem $musica.Thumbnail } catch { }
      }
      $agora = ConvertTo-Json -Compress @{ nome = [string]$musica.Title; artista = [string]$musica.Artist; imagem = $imagem }
    }
  } catch { $agora = 'null' }
  if ($agora -ne $antes) {
    [Console]::Out.WriteLine([Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($agora)))
    $antes = $agora
  }
  Start-Sleep -Milliseconds ${OLHAR_MS}
}
`

export const abrirRoteiro = () =>
  spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ROTEIRO], {
    env: { ...process.env, KYMERA_PROCESSO: String(process.pid) },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  })

/** A imagem que o Windows mostra junto com a música, em um endereço que a tela abre. */
function lerImagem(imagem: unknown): string | null {
  if (typeof imagem !== 'string') return null
  const tipo = imagem.startsWith('/9j/') ? 'jpeg' : imagem.startsWith('iVBOR') ? 'png' : null
  return tipo && `data:image/${tipo};base64,${imagem}`
}

/** Lê uma linha do roteiro. Nos anúncios, o artista falta ou é o próprio Spotify. */
export function lerDoWindows(linha: string): Musica | null {
  const limpa = linha.trim()
  if (!limpa) return null
  try {
    const lida = JSON.parse(Buffer.from(limpa, 'base64').toString('utf8'))
    if (!lida?.nome || !lida.artista || lida.artista === 'Spotify') return null
    const capa = lerImagem(lida.imagem)
    return { nome: lida.nome, artista: lida.artista, faixa: null, ...(capa && { capa }) }
  } catch {
    return null
  }
}

/** A música que toca no aplicativo do Spotify deste computador. Nada é lido com a opção desligada. */
export class Spotify {
  tocando: Musica | null = null
  /** A capa que o Windows informa. Fica neste computador: os amigos não a recebem. */
  imagem: string | null = null
  private ligado = false
  private relogio: NodeJS.Timeout | undefined
  private roteiro: ChildProcess | null = null

  constructor(
    private readonly aoMudar: () => void,
    private readonly abrir = abrirRoteiro
  ) {}

  ligar(ligado: boolean): void {
    if (ligado === this.ligado) return
    this.ligado = ligado
    clearTimeout(this.relogio)
    this.roteiro?.kill()
    this.roteiro = null
    this.tocando = null
    this.imagem = null
    if (!ligado) return
    if (process.platform === 'win32') this.ouvirWindows()
    if (process.platform !== 'linux') return
    void this.olharLinux()
    this.relogio = setInterval(() => void this.olharLinux(), OLHAR_MS)
  }

  private async olharLinux(): Promise<void> {
    // Com o Spotify fechado, o comando falha.
    const musica = await executar('busctl', PERGUNTA, { env: limparAmbiente(process.env) }).then(
      ({ stdout }) => lerDoLinux(stdout)
    ).catch(() => null)
    this.mudar(musica)
  }

  private ouvirWindows(): void {
    const roteiro = this.abrir()
    this.roteiro = roteiro
    let resto = ''
    roteiro.stdout.on('data', (dados: Buffer) => {
      const linhas = (resto + dados).split('\n')
      resto = linhas.pop()!
      if (this.roteiro === roteiro) for (const linha of linhas) this.mudar(lerDoWindows(linha))
    })
    roteiro.stderr.on('data', (erro: Buffer) => console.error('Spotify:', erro.toString()))
    roteiro.once('error', (erro) => console.error('Spotify:', erro))
    roteiro.once('close', () => {
      if (this.roteiro !== roteiro) return
      this.mudar(null)
      this.relogio = setTimeout(() => this.ouvirWindows(), ESPERA_PARA_REABRIR_MS)
    })
  }

  private mudar(lida: Musica | null): void {
    // A pessoa pode ter desligado durante a leitura.
    if (!this.ligado) return
    const { capa = null, ...musica } = lida ?? {}
    const tocando = lida && (musica as Musica)
    if (capa === this.imagem && JSON.stringify(tocando) === JSON.stringify(this.tocando)) return
    this.tocando = tocando
    this.imagem = capa
    this.aoMudar()
  }
}
