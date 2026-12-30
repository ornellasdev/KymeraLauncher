import { afterEach, expect, it } from 'vitest'
import { perguntas, tutoriais } from '../src/compartilhado/ajuda'
import { definirIdioma } from '../src/compartilhado/idioma'
import { INGLES } from '../src/compartilhado/ingles'

afterEach(() => definirIdioma('pt'))

/** Telas com o mesmo nome nos dois idiomas, que não passam por `t`. */
const IGUAIS = ['Social', 'Saves', 'Overlay']
/** O texto que aparece em cada idioma, sem o que só separa duas traduções. */
const NOMES = new Set([...IGUAIS.map((n) => `${n}=${n}`), ...Object.entries(INGLES).map(([pt, en]) => `${pt.split('|')[0]}=${en}`)])

const textos = (celular: boolean) => [
  ...tutoriais(celular).flatMap((x) => [x.titulo, ...x.passos]),
  ...perguntas(celular).flatMap((g) => [g.nome, ...g.perguntas.flatMap((p) => [p.pergunta, p.resposta])])
]
const nomes = (texto: string) => texto.split('**').filter((_, i) => i % 2)

it.each([
  ['computador', false],
  ['celular', true]
])('a ajuda do %s cita botões e telas que existem, com o mesmo nome nos dois idiomas', (_, celular) => {
  const emPortugues = textos(celular)
  definirIdioma('en')
  const emIngles = textos(celular)
  const errados = emPortugues.flatMap((texto, i) => {
    const pares = nomes(texto).map((nome, n) => `${nome}=${nomes(emIngles[i]!)[n]}`)
    return nomes(texto).length === nomes(emIngles[i]!).length ? pares.filter((par) => !NOMES.has(par)) : [texto]
  })
  expect(errados).toEqual([])
})

it('cada aparelho só tem os tutoriais dele', () => {
  const ids = (celular: boolean) => tutoriais(celular).map((x) => x.id)
  expect(new Set(ids(false)).size).toBe(ids(false).length)
  expect(ids(false)).toContain('overlay')
  expect(ids(true)).not.toContain('overlay')
  expect(ids(true)).toContain('jogo-no-celular')
})
