import { expect, it } from 'vitest'
import { resumir } from '../src/compartilhado/anexos'
import { marcarSelecao, semFormatacao, separarBlocos, separarTrechos, type Trecho } from '../src/compartilhado/formatacao'

/** O resultado escrito como etiquetas, para caber em uma linha. */
const ver = (texto: string) => desenhar(separarTrechos(texto))
const desenhar = (trechos: Trecho[]): string => trechos.map((p) => (p.tipo === 'texto' ? p.texto : p.tipo === 'codigo' ? `[codigo ${p.texto}]` : `[${p.tipo} ${desenhar(p.dentro)}]`)).join('')

it('entende as marcas do Discord', () => {
  expect(ver('**a** *b* _c_ __d__ ~~e~~ ||f|| `g`')).toBe('[negrito a] [italico b] [italico c] [sublinhado d] [riscado e] [spoiler f] [codigo g]')
  expect(ver('**a *b* c**')).toBe('[negrito a [italico b] c]')
  expect(ver('*a **b** c*')).toBe('[italico a [negrito b] c]')
  expect(ver('**duas\nlinhas**')).toBe('[negrito duas\nlinhas]')
  expect(ver('||**a** e b||')).toBe('[spoiler [negrito a] e b]')
})

it('negrito e itálico juntos não deixam asterisco sobrando', () => {
  expect(ver('***tudo***')).not.toContain('*')
  expect(ver('___tudo___')).not.toContain('_')
})

it('não muda o que só parece uma marca', () => {
  for (const texto of ['2 * 3 * 4', 'nome_de_arquivo_final', 'a ** b', '**', '||', '~', 'snake_case', '* a', '__', '¯\\_(ツ)_/¯', 'https://a.com/b_c_d*e*f', '(╯°□°)╯︵ ┻━┻', '┬─┬ノ( º _ ºノ)']) {
    expect(ver(texto), texto).toBe(texto)
  }
})

it('a barra invertida mostra a marca', () => {
  expect(ver('\\*a\\* e \\_b\\_')).toBe('*a* e _b_')
})

it('o código fica como foi escrito, e o endereço dentro do negrito também', () => {
  expect(ver('`**a**`')).toBe('[codigo **a**]')
  expect(ver('**https://a.com/x_y**')).toBe('[negrito https://a.com/x_y]')
})

it('o código de uma menção não quebra', () => {
  const ana = '<@11111111_1111-4111_8111>'
  expect(ver(`oi ${ana} e ${ana}`)).toBe(`oi ${ana} e ${ana}`)
  expect(ver(`_${ana}_`)).toBe(`[italico ${ana}]`)
  expect(ver(`**${ana}** <@&7>`)).toBe(`[negrito ${ana}] <@&7>`)
})

it('separa títulos, listas, citações e blocos de código', () => {
  const tipos = separarBlocos('# Regras\n- uma\n  - dentro\n1. dois\n> citada\n> outra\nfim\n```js\nconst a = **1**\n```\ndepois').map((b) => b.tipo)
  expect(tipos).toEqual(['titulo', 'lista', 'citacao', 'paragrafo', 'codigo', 'paragrafo'])
  const [, lista, , , codigo] = separarBlocos('# Regras\n- uma\n  - dentro\n1. dois\n> citada\n> outra\nfim\n```js\nconst a = **1**\n```\ndepois')
  expect(lista).toMatchObject({ itens: [{ nivel: 0, numero: null }, { nivel: 1 }, { nivel: 0, numero: 1 }] })
  expect(codigo).toEqual({ tipo: 'codigo', texto: 'const a = **1**' })
  expect(separarBlocos('>>> a\nb\n# c')).toMatchObject([{ tipo: 'citacao', dentro: [{ tipo: 'paragrafo' }, { tipo: 'titulo' }] }])
  expect(separarBlocos('-# nota')).toMatchObject([{ tipo: 'pequeno' }])
})

it('um texto comum continua sendo um parágrafo só, com as linhas dele', () => {
  for (const texto of ['oi', 'a\n\nb\n', '#semespaço', '-sem', '>nada', '1.5 litro', '```', '``````']) {
    expect(separarBlocos(texto), texto).toEqual([{ tipo: 'paragrafo', dentro: [{ tipo: 'texto', texto }] }])
  }
})

it('os avisos e as prévias não mostram as marcas nem contam o spoiler', () => {
  expect(semFormatacao('# Oi\n**a** ||o final|| `c`')).toBe('Oi\na ▮▮▮ c')
  expect(resumir({ texto: '**oi** <@1>' })).toBe('oi <@1>')
})

it('não demora com marcas demais', () => {
  const inicio = performance.now()
  for (const peca of ['*', '_', '`', '|', '~', '**a', '_a ', '> ', '||a', '`a', '*a**']) separarBlocos(peca.repeat(Math.floor(2000 / peca.length)))
  separarBlocos('_' + '<@->'.repeat(499))
  expect(performance.now() - inicio).toBeLessThan(1500)
})

it('aceita < no meio do itálico', () => {
  expect(ver('_oi <3 <@a_b>_')).toBe('[italico oi <3 <@a_b>]')
})

it('põe e tira as marcas da seleção', () => {
  expect(marcarSelecao('oi você', 3, 7, 'negrito')).toEqual({ texto: 'oi **você**', de: 5, ate: 9 })
  expect(marcarSelecao('oi **você**', 5, 9, 'negrito')).toEqual({ texto: 'oi você', de: 3, ate: 7 })
  expect(marcarSelecao('oi você ', 2, 8, 'italico')).toEqual({ texto: 'oi *você* ', de: 4, ate: 8 })
  expect(marcarSelecao('**a**', 2, 3, 'italico')).toEqual({ texto: '***a***', de: 3, ate: 4 })
  expect(marcarSelecao('***a***', 3, 4, 'italico')).toEqual({ texto: '**a**', de: 2, ate: 3 })
})
