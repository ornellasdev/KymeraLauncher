import { beforeEach, expect, it, vi } from 'vitest'

const guardado = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (c: string) => guardado.get(c) ?? null, setItem: (c: string, v: string) => void guardado.set(c, v), removeItem: (c: string) => void guardado.delete(c) })
const abrir = async () => (vi.resetModules(), await import('../src/renderer/src/atalhos'))
beforeEach(() => guardado.clear())

const tecla = (key: string, com: string[] = []) => ({ key, ctrlKey: com.includes('ctrl'), altKey: com.includes('alt'), shiftKey: com.includes('shift'), metaKey: false })

it('lê as teclas de um jeito só, com ou sem Shift', async () => {
  const { lerAtalho, teclasNaTela } = await abrir()
  expect(lerAtalho(tecla('k', ['ctrl']))).toBe('Ctrl+K')
  expect(lerAtalho(tecla('M', ['ctrl', 'shift']))).toBe('Ctrl+Shift+M')
  expect(lerAtalho(tecla('ArrowUp', ['alt', 'shift']))).toBe('Alt+Shift+ArrowUp')
  expect(lerAtalho(tecla('/', ['ctrl']))).toBe('Ctrl+/')
  expect(lerAtalho(tecla('Control', ['ctrl']))).toBeNull()
  expect(teclasNaTela('Alt+Shift+ArrowUp')).toEqual(['Alt', 'Shift', '↑'])
})

it('não há dois atalhos com as mesmas teclas, e todos servem', async () => {
  const { ATALHOS, atalhoServe } = await abrir()
  expect(new Set(ATALHOS.map((a) => a.teclas)).size).toBe(ATALHOS.length)
  expect(ATALHOS.filter((a) => !atalhoServe(a.teclas))).toEqual([])
  for (const ruim of ['A', 'Shift+A', 'Enter', 'ArrowUp']) expect(atalhoServe(ruim), ruim).toBe(false)
})

it('guarda as trocas, e volta ao padrão', async () => {
  let m = await abrir()
  m.mudarAtalho('mudo', 'Ctrl+M')
  m.mudarAtalho('gifs', null)
  m = await abrir()
  expect(m.teclasDe('mudo')).toBe('Ctrl+M')
  expect(m.teclasDe('gifs')).toBeNull()
  expect(m.quemJaUsa('Ctrl+M', 'emojis')?.id).toBe('mudo')
  expect(m.quemJaUsa('Ctrl+G', 'emojis')).toBeUndefined()
  m.mudarAtalho('mudo', 'Ctrl+Shift+M')
  expect(JSON.parse(guardado.get('atalhos')!)).toEqual({ gifs: null })
  m.voltarAoPadrao()
  expect(m.teclasDe('gifs')).toBe('Ctrl+G')
})

it('o que foi guardado errado não atrapalha', async () => {
  for (const ruim of ['{', '[]', 'null', '{"mudo":"A","nada":"Ctrl+A","gifs":5}']) {
    guardado.set('atalhos', ruim)
    const { teclasDe } = await abrir()
    expect(teclasDe('mudo'), ruim).toBe('Ctrl+Shift+M')
    expect(teclasDe('gifs'), ruim).toBe('Ctrl+G')
  }
})
