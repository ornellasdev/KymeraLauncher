/**
 * A formatação das mensagens, com as mesmas marcas do Discord: **negrito**, *itálico*, __sublinhado__, ~~riscado~~,
 * ||spoiler||, `código`, títulos, listas e citações. Aqui o texto só é separado. Quem mostra é a interface.
 */

export type Estilo = 'negrito' | 'italico' | 'sublinhado' | 'riscado' | 'spoiler'

/** Um trecho de uma linha. As menções continuam com o código delas, dentro de um texto. */
export type Trecho = { tipo: 'texto'; texto: string } | { tipo: 'codigo'; texto: string } | { tipo: Estilo; dentro: Trecho[] }

export interface ItemDaLista {
  nivel: number
  /** O número dele, em uma lista numerada. */
  numero: number | null
  dentro: Trecho[]
}

export type Bloco =
  | { tipo: 'paragrafo' | 'pequeno'; dentro: Trecho[] }
  | { tipo: 'titulo'; nivel: 1 | 2 | 3; dentro: Trecho[] }
  | { tipo: 'lista'; itens: ItemDaLista[] }
  | { tipo: 'citacao'; dentro: Bloco[] }
  | { tipo: 'codigo'; texto: string }

/** O que não abre nada, mesmo tendo uma marca dentro. */
const INTEIROS = [/¯\\_\(ツ\)_\/¯/y, /<@&?[\w-]{1,40}>/y, /https?:\/\/[^\s<>]+/y]
const ESCAPADO = /\\([\\`*_~|>#\-[\]()])/y
const CODIGO = /(`{1,2})(?!`)([^\n]*?[^`\n])\1(?!`)/y
// Dentro do grupo que se repete, cada letra só pode entrar por um caminho. Com dois, uma mensagem feita de propósito trava a tela.
const ESTILOS: [Estilo, RegExp][] = [
  ['negrito', /\*\*(?=\S)([\s\S]*?\S)\*\*(?!\*)/y],
  ['sublinhado', /__(?=\S)([\s\S]*?\S)__(?!_)/y],
  ['italico', /\*(?=[^\s*]|\*\*)((?:\*\*|[^*])+?)(?<=\S)\*(?!\*)/y],
  ['italico', /(?<![\p{L}\p{N}_])_(?=\S)((?:<@&?[\w-]+>|__|[^_<]|<+[^@_<])+?)(?<=\S)_(?![\p{L}\p{N}_])/uy],
  ['riscado', /~~(?=\S)([\s\S]*?\S)~~/y],
  ['spoiler', /\|\|([\s\S]+?)\|\|/y]
]
const MARCAS = '\\`*_~|<h¯'

const aqui = (expressao: RegExp, texto: string, onde: number) => {
  expressao.lastIndex = onde
  return expressao.exec(texto)
}

export function separarTrechos(texto: string): Trecho[] {
  const trechos: Trecho[] = []
  const juntar = (novo: string) => {
    const anterior = trechos.at(-1)
    if (anterior?.tipo === 'texto') anterior.texto += novo
    else trechos.push({ tipo: 'texto', texto: novo })
  }
  let i = 0
  andar: while (i < texto.length) {
    if (!MARCAS.includes(texto[i]!)) {
      juntar(texto[i++]!)
      continue
    }
    for (const inteiro of INTEIROS) {
      // As marcas no fim de um endereço fecham o que foi aberto antes dele.
      const achado = aqui(inteiro, texto, i)?.[0].replace(/^(http.*?)[*_~|]+$/, '$1')
      if (!achado) continue
      juntar(achado)
      i += achado.length
      continue andar
    }
    const escapado = aqui(ESCAPADO, texto, i)
    if (escapado) {
      juntar(escapado[1]!)
      i += 2
      continue
    }
    const codigo = aqui(CODIGO, texto, i)
    if (codigo) {
      trechos.push({ tipo: 'codigo', texto: codigo[2]! })
      i += codigo[0].length
      continue
    }
    for (const [tipo, expressao] of ESTILOS) {
      const achado = aqui(expressao, texto, i)
      if (!achado) continue
      trechos.push({ tipo, dentro: separarTrechos(achado[1]!) })
      i += achado[0].length
      continue andar
    }
    juntar(texto[i++]!)
  }
  return trechos
}

const CERCA = /```(?:[\w+#.-]*\n)?\n*([\s\S]*?[^\s`][\s\S]*?)\n*```/g
const ITEM = /^( *)(?:[-*]|(\d{1,9})\.) +(\S.*)$/

/** As linhas que formam cada título, lista ou citação. */
function separarLinhas(texto: string): Bloco[] {
  const blocos: Bloco[] = []
  const linhas = texto.split('\n')
  let soltas: string[] = []
  const fecharSoltas = () => {
    if (soltas.length > 0) blocos.push({ tipo: 'paragrafo', dentro: separarTrechos(soltas.join('\n')) })
    soltas = []
  }
  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i]!
    const resto = /^>>> ([\s\S]*)$/.exec(linhas.slice(i).join('\n'))
    if (resto) {
      fecharSoltas()
      blocos.push({ tipo: 'citacao', dentro: separarLinhas(resto[1]!) })
      break
    }
    if (/^> /.test(linha)) {
      fecharSoltas()
      const citadas: string[] = []
      for (; i < linhas.length && /^> /.test(linhas[i]!); i++) citadas.push(linhas[i]!.slice(2))
      i--
      blocos.push({ tipo: 'citacao', dentro: separarLinhas(citadas.join('\n')) })
      continue
    }
    const titulo = /^(#{1,3}|-#) +(\S.*)$/.exec(linha)
    if (titulo) {
      fecharSoltas()
      const dentro = separarTrechos(titulo[2]!)
      blocos.push(titulo[1] === '-#' ? { tipo: 'pequeno', dentro } : { tipo: 'titulo', nivel: titulo[1]!.length as 1 | 2 | 3, dentro })
      continue
    }
    const item = ITEM.exec(linha)
    if (item) {
      fecharSoltas()
      const novo: ItemDaLista = { nivel: Math.min(3, Math.floor(item[1]!.length / 2)), numero: item[2] ? Number(item[2]) : null, dentro: separarTrechos(item[3]!) }
      const anterior = blocos.at(-1)
      if (anterior?.tipo === 'lista') anterior.itens.push(novo)
      else blocos.push({ tipo: 'lista', itens: [novo] })
      continue
    }
    soltas.push(linha)
  }
  fecharSoltas()
  return blocos
}

export function separarBlocos(texto: string): Bloco[] {
  const blocos: Bloco[] = []
  let fim = 0
  const antes = (ate: number, ultimo: boolean) => {
    let trecho = texto.slice(fim, ate)
    // A quebra de linha ao lado do código já vem dele.
    if (fim > 0) trecho = trecho.replace(/^\n/, '')
    if (!ultimo) trecho = trecho.replace(/\n$/, '')
    if (trecho) blocos.push(...separarLinhas(trecho))
  }
  for (const achado of texto.matchAll(CERCA)) {
    antes(achado.index, false)
    blocos.push({ tipo: 'codigo', texto: achado[1]! })
    fim = achado.index + achado[0].length
  }
  antes(texto.length, true)
  return blocos
}

/** No lugar de um spoiler, onde não dá para clicar e revelar. */
export const SPOILER = '▮▮▮'

const corrido = (trechos: Trecho[]): string =>
  trechos.map((p) => ('texto' in p ? p.texto : p.tipo === 'spoiler' ? SPOILER : corrido(p.dentro))).join('')

/** Os blocos em uma linha só, para uma prévia. */
export const trechosDosBlocos = (blocos: Bloco[]): Trecho[][] =>
  blocos.flatMap((b): Trecho[][] => {
    if (b.tipo === 'codigo') return [[{ tipo: 'codigo', texto: b.texto }]]
    if (b.tipo === 'citacao') return trechosDosBlocos(b.dentro)
    return b.tipo === 'lista' ? b.itens.map((i) => i.dentro) : [b.dentro]
  })

/** O texto sem as marcas e sem contar os spoilers, para os avisos e as prévias. As menções continuam com o código. */
export const semFormatacao = (texto: string): string => trechosDosBlocos(separarBlocos(texto)).map(corrido).join('\n')

/** As marcas que a barra de formatação e os atalhos põem em volta do que está selecionado. */
export const MARCAS_DO_ESTILO = { negrito: '**', italico: '*', sublinhado: '__', riscado: '~~', codigo: '`', spoiler: '||' } as const
export type MarcaDoEstilo = keyof typeof MARCAS_DO_ESTILO

/** Põe as marcas em volta da seleção, ou as tira se já estiverem lá. Devolve onde a seleção ficou. */
export function marcarSelecao(texto: string, de: number, ate: number, estilo: MarcaDoEstilo): { texto: string; de: number; ate: number } {
  const marca = MARCAS_DO_ESTILO[estilo]
  const n = marca.length
  // Os espaços das pontas ficam de fora, porque com eles a marca não vale.
  while (de < ate && /\s/.test(texto[de]!)) de++
  while (ate > de && /\s/.test(texto[ate - 1]!)) ate--
  const dentro = texto.slice(de, ate)
  const emVolta = texto.slice(0, de).endsWith(marca) && texto.slice(ate).startsWith(marca)
  // Um asterisco sozinho é itálico, e dois são negrito.
  const soNegrito = estilo === 'italico' && texto.slice(0, de).endsWith('**') && !texto.slice(0, de).endsWith('***')
  if (emVolta && !soNegrito) return { texto: texto.slice(0, de - n) + dentro + texto.slice(ate + n), de: de - n, ate: ate - n }
  return { texto: texto.slice(0, de) + marca + dentro + marca + texto.slice(ate), de: de + n, ate: ate + n }
}
