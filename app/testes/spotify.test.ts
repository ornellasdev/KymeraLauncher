import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it, vi } from 'vitest'
import { enderecoDaMusica } from '../src/compartilhado/musica'
import { CapasDasMusicas } from '../src/main/capas-das-musicas'
import { abrirRoteiro, AJUDANTES, lerDoLinux, lerDoWindows, Spotify } from '../src/main/spotify'

const FAIXA = 'a1B2c3D4e5F6g7H8i9J0k1'
const doLinux = (id: string, situacao = 'Playing', artistas = ['Os Faróis', 'Ana']) =>
  JSON.stringify({
    type: 'a{sv}',
    data: [
      {
        PlaybackStatus: { type: 's', data: situacao },
        Metadata: {
          type: 'a{sv}',
          data: {
            'mpris:trackid': { type: 'o', data: id },
            'xesam:title': { type: 's', data: 'Maré' },
            'xesam:artist': { type: 'as', data: artistas }
          }
        }
      }
    ]
  })
const doWindows = (dados: unknown) => Buffer.from(JSON.stringify(dados)).toString('base64') + '\r'

it('lê a música do Linux, sem anúncios, podcasts, arquivos do computador nem pausas', () => {
  const mare = { nome: 'Maré', artista: 'Os Faróis, Ana', faixa: FAIXA }
  expect(lerDoLinux(doLinux(`/com/spotify/track/${FAIXA}`))).toEqual(mare)
  expect(lerDoLinux(doLinux(`spotify:track:${FAIXA}`))).toEqual(mare)
  expect(lerDoLinux(doLinux(`/com/spotify/track/${FAIXA}`, 'Paused'))).toBeNull()
  expect(lerDoLinux(doLinux(`/com/spotify/track/${FAIXA}`, 'Playing', []))).toBeNull()
  for (const tipo of ['ad', 'episode', 'local']) {
    expect(lerDoLinux(doLinux(`/com/spotify/${tipo}/${FAIXA}`))).toBeNull()
  }
})

it('lê a música do Windows, sem anúncios', () => {
  expect(lerDoWindows(doWindows({ nome: 'Maré', artista: 'Os Faróis' }))).toEqual({ nome: 'Maré', artista: 'Os Faróis', faixa: null })
  const com = (imagem: unknown) => lerDoWindows(doWindows({ nome: 'Maré', artista: 'Os Faróis', imagem }))?.capa
  expect(com('/9j/4AAQ')).toBe('data:image/jpeg;base64,/9j/4AAQ')
  expect(com('iVBORw0K')).toBe('data:image/png;base64,iVBORw0K')
  expect([com('PHN2Zz4'), com(null), com(3)]).toEqual([undefined, undefined, undefined])
  expect(lerDoWindows(doWindows({ nome: 'Advertisement', artista: '' }))).toBeNull()
  expect(lerDoWindows(doWindows({ nome: 'Ouça sem pausas', artista: 'Spotify' }))).toBeNull()
  expect(lerDoWindows(doWindows(null))).toBeNull()
})

it.runIf(process.platform === 'win32')('pergunta aos controles de mídia do Windows', { timeout: 60_000 }, async () => {
  const roteiro = abrirRoteiro()
  let erros = ''
  roteiro.stderr.on('data', (erro) => (erros += erro))
  const linha = await new Promise<string>((pronto) => {
    roteiro.stdout.once('data', (dados) => pronto(String(dados)))
    roteiro.once('close', () => pronto(''))
  })
  roteiro.kill()
  expect(erros).toBe('')
  // Sem o Spotify aberto, a primeira resposta é que nada toca.
  expect(Buffer.from(linha, 'base64').toString()).toBe('null')
})

it.runIf(process.platform === 'win32')('lê uma imagem do Windows', { timeout: 60_000 }, () => {
  const arquivo = resolve('build/icon.png')
  const roteiro = `${AJUDANTES}
$tipo = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$fluxos = [Windows.Storage.Streams.RandomAccessStreamReference, Windows.Storage.Streams, ContentType = WindowsRuntime]
[Console]::Out.Write((LerImagem ($fluxos::CreateFromFile((Esperar ($tipo::GetFileFromPathAsync($env:KYMERA_IMAGEM)) $tipo)))))`
  const lida = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', roteiro], {
    env: { ...process.env, KYMERA_IMAGEM: arquivo },
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024
  })
  expect(lida).toBe(readFileSync(arquivo).toString('base64'))
})

it('acha a capa pelo número da faixa, uma vez só, e só abre as do Spotify', async () => {
  const erros = vi.spyOn(console, 'error').mockImplementation(() => {})
  let capa: unknown = 'https://i.scdn.co/image/ab67616d'
  let status = 200
  const buscar = vi.fn(async (_url: string, _opcoes: RequestInit) => new Response(JSON.stringify({ thumbnail_url: capa }), { status }))
  const capas = new CapasDasMusicas(buscar)
  expect(await Promise.all([capas.ver(FAIXA), capas.ver(FAIXA)])).toEqual([capa, capa])
  expect(buscar).toHaveBeenCalledTimes(1)
  expect(buscar.mock.calls[0]![0]).toBe(`https://open.spotify.com/oembed?url=https%3A%2F%2Fopen.spotify.com%2Ftrack%2F${FAIXA}`)
  expect([await capas.ver(null), await capas.ver('../../x')]).toEqual([null, null])
  expect(buscar).toHaveBeenCalledTimes(1)

  const outra = (n: number) => FAIXA.slice(1) + n
  capa = 'https://image-cdn-ak.spotifycdn.com/image/ab67'
  expect(await capas.ver(outra(1))).toBe(capa)
  capa = 'https://i.scdn.co.exemplo.com/image/x'
  expect(await capas.ver(outra(2))).toBeNull()
  status = 404
  expect(await capas.ver(outra(3))).toBeNull()
  expect(erros).not.toHaveBeenCalled()
  status = 500
  expect(await capas.ver(outra(4))).toBeNull()
  expect(erros).toHaveBeenCalledOnce()
  erros.mockRestore()
})

it('abre só endereços do Spotify', () => {
  expect(enderecoDaMusica({ nome: 'x', artista: 'y', faixa: FAIXA })).toBe(`https://open.spotify.com/track/${FAIXA}`)
  expect(enderecoDaMusica({ nome: 'Maré/?', artista: 'Os Faróis', faixa: '../../x' })).toBe(
    'https://open.spotify.com/search/Mar%C3%A9%2F%3F%20Os%20Far%C3%B3is'
  )
})

it('volta a ouvir o Windows se o PowerShell cair, e para quando a pessoa desliga', () => {
  vi.useFakeTimers()
  const plataforma = Object.getOwnPropertyDescriptor(process, 'platform')!
  Object.defineProperty(process, 'platform', { value: 'win32' })
  try {
    const abertos: EventEmitter[] = []
    const abrir = vi.fn(() => {
      const roteiro = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), kill: vi.fn() })
      abertos.push(roteiro)
      return roteiro as unknown as ReturnType<typeof abrirRoteiro>
    })
    const spotify = new Spotify(() => {}, abrir)
    spotify.ligar(true)
    abertos[0]!.emit('close')
    expect(abrir).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(60_000)
    expect(abrir).toHaveBeenCalledTimes(2)
    abertos[1]!.emit('close')
    spotify.ligar(false)
    vi.advanceTimersByTime(120_000)
    expect(abrir).toHaveBeenCalledTimes(2)
  } finally {
    Object.defineProperty(process, 'platform', plataforma)
    vi.useRealTimers()
  }
})
