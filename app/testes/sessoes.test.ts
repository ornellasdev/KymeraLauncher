import type { ChildProcess } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Biblioteca } from '../src/main/biblioteca'
import { Sessoes } from '../src/main/sessoes'

let pasta: string
let biblioteca: Biblioteca
let processo: EventEmitter
let agora: number
let sessoes: Sessoes
let id: string
const iniciar = vi.fn(() => processo as ChildProcess)

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'sessoes-'))
  biblioteca = new Biblioteca(join(pasta, 'b.json'))
  biblioteca.adicionar('Jogo', '/jogo')
  id = biblioteca.listar()[0]!.id
  processo = new EventEmitter()
  ;(processo as unknown as ChildProcess).kill = vi.fn()
  agora = 0
  iniciar.mockClear()
  sessoes = new Sessoes({
    registrar: (qual, segundos, quando) => biblioteca.registrarTempo(qual, segundos, quando),
    aoMudar: () => {},
    relogio: () => agora
  })
})
afterEach(() => rmSync(pasta, { recursive: true, force: true }))

const segundos = () => biblioteca.buscar(id)!.segundosJogados

describe('Sessoes', () => {
  it('soma o tempo sem contar duas vezes o que já foi gravado', async () => {
    const abrindo = sessoes.abrir(id, iniciar)
    processo.emit('spawn')
    expect(await abrindo).toEqual({ ok: true })
    expect(sessoes.rodando(id)).toBe(true)

    agora = 60_000
    sessoes.contarTodas()
    expect(segundos()).toBe(60)
    agora = 90_000
    processo.emit('exit')
    expect(segundos()).toBe(90)
    expect(sessoes.rodando(id)).toBe(false)
  })

  it('não abre o mesmo jogo duas vezes', async () => {
    void sessoes.abrir(id, iniciar)
    expect((await sessoes.abrir(id, iniciar)).ok).toBe(false)
    expect(iniciar).toHaveBeenCalledTimes(1)
  })

  it('explica por que o jogo não abriu e libera nova tentativa', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const abrindo = sessoes.abrir(id, iniciar)
    processo.emit('error', Object.assign(new Error(), { code: 'EACCES' }))
    expect(await abrindo).toMatchObject({ ok: false, erro: expect.stringContaining('permissão') })
    expect(sessoes.rodando(id)).toBe(false)
    expect(biblioteca.buscar(id)!.ultimaVez).toBeNull()
  })

  it('encerra uma abertura esquecida antes de iniciar sem associá-la à sessão seguinte', async () => {
    const matar = vi.fn()
    ;(processo as unknown as ChildProcess).kill = matar
    const abrindo = sessoes.abrir(id, iniciar)
    sessoes.esquecer()
    processo.emit('spawn')
    expect(await abrindo).toMatchObject({ ok: false, erro: expect.stringContaining('A conta mudou') })
    expect(matar).toHaveBeenCalledOnce()
    expect(sessoes.rodando(id)).toBe(false)
    expect(segundos()).toBe(0)
  })

  it('o fim de um jogo da conta anterior não termina o da atual', async () => {
    void sessoes.abrir(id, iniciar)
    processo.emit('spawn')
    sessoes.esquecer()
    const antigo = processo
    processo = new EventEmitter()
    void sessoes.abrir(id, iniciar)
    processo.emit('spawn')
    antigo.emit('exit')
    expect(sessoes.rodando(id)).toBe(true)
  })

  it('resolve a abertura esquecida se o processo emitir error depois', async () => {
    const abrindo = sessoes.abrir(id, iniciar)
    sessoes.esquecer()
    processo.emit('error', Object.assign(new Error(), { code: 'ENOENT' }))
    expect(await abrindo).toMatchObject({ ok: false, erro: expect.stringContaining('não foi encontrado') })
    expect(sessoes.rodando(id)).toBe(false)
  })

  it('conta um jogo aberto por outro programa', () => {
    sessoes.comecar(id)
    expect(sessoes.rodando(id)).toBe(true)
    agora = 30_000
    sessoes.terminar(id)
    agora = 90_000
    sessoes.terminar(id)
    expect(segundos()).toBe(30)
    expect(sessoes.rodando(id)).toBe(false)
  })

  describe('quando o arquivo escolhido só abre outro programa', () => {
    let decidir: (outro: boolean) => void
    const aoTerminar = vi.fn()
    beforeEach(async () => {
      aoTerminar.mockClear()
      sessoes = new Sessoes({
        registrar: (qual, segundos, quando) => biblioteca.registrarTempo(qual, segundos, quando),
        aoMudar: () => {},
        aoTerminar,
        relogio: () => agora
      })
      const abrindo = sessoes.abrir(id, iniciar, () => new Promise((pronto) => (decidir = pronto)))
      processo.emit('spawn')
      await abrindo
      agora = 5_000
      processo.emit('exit')
    })

    it('espera o jogo de verdade fechar', async () => {
      expect(sessoes.rodando(id)).toBe(true)
      expect(aoTerminar).not.toHaveBeenCalled()
      agora = 65_000
      decidir(true)
      await vi.waitFor(() => expect(aoTerminar).toHaveBeenCalledExactlyOnceWith(id, expect.any(Number)))
      expect(segundos()).toBe(65)
    })

    it('não conta a espera se nada mais abriu', async () => {
      agora = 20_000
      decidir(false)
      await vi.waitFor(() => expect(aoTerminar).toHaveBeenCalledExactlyOnceWith(id, expect.any(Number)))
      expect(segundos()).toBe(5)
      expect(sessoes.rodando(id)).toBe(false)
    })
  })
})
