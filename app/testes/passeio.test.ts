import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { definirIdioma } from '../src/compartilhado/idioma'
import { INGLES } from '../src/compartilhado/ingles'
import { passosDoPasseio } from '../src/compartilhado/passeio'

afterEach(() => definirIdioma('pt'))

const NOMES = new Set(Object.entries(INGLES).map(([pt, en]) => `${pt.split('|')[0]}=${en}`))
const nomes = (texto: string) => texto.split('**').filter((_, i) => i % 2)
const ler = (pasta: string) =>
  readdirSync(pasta, { recursive: true, encoding: 'utf8' })
    .filter((arquivo) => arquivo.endsWith('.tsx'))
    .map((arquivo) => readFileSync(join(pasta, arquivo), 'utf8'))
    .join('\n')

it.each([
  ['computador', false, '../src/renderer/src', ['inicio', 'biblioteca', 'social', 'conquistas', 'saves']],
  ['celular', true, '../../android/src', ['inicio', 'biblioteca', 'servidores', 'guard', 'amigos', 'perfil']]
])('o tutorial guiado do %s só explica o que existe na tela', (_, celular, pasta, abas) => {
  const codigo = ler(join(import.meta.dirname, pasta))
  const alvos = passosDoPasseio(celular).flatMap((p) => p.alvo ?? [])
  expect(new Set(alvos).size).toBe(alvos.length)
  // As abas recebem o nome do `id` delas.
  expect(alvos.filter((alvo) => !abas.includes(alvo) && !new RegExp(`(data-passeio|noPasseio)="${alvo}"`).test(codigo))).toEqual([])
})

it.each([
  ['computador', false],
  ['celular', true]
])('o tutorial guiado do %s cita os botões com o nome certo nos dois idiomas', (_, celular) => {
  const emPortugues = passosDoPasseio(celular)
  definirIdioma('en')
  const pares = passosDoPasseio(celular).flatMap(({ texto }, i) => {
    const em = nomes(texto)
    return nomes(emPortugues[i]!.texto).map((nome, n) => `${nome}=${em[n]}`)
  })
  expect(pares.length).toBeGreaterThan(0)
  expect(pares.filter((par) => !NOMES.has(par))).toEqual([])
})
