import { Buffer } from 'node:buffer'
import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { limpar, type Variaveis } from './contas.ts'

/** O lugar fechado do Supabase Storage, criado pela migração. */
const BALDE = 'imagens'
const ESPERA_MS = 20_000
export const IMAGENS_POR_MENSAGEM = 4
const BYTES_NA_IMAGEM = 3 * 1024 * 1024
/** A cópia que aparece na conversa. Quem lê só baixa a inteira ao abrir. */
const BYTES_NA_PREVIA = 256 * 1024
const LADO_MAXIMO = 16_384
/** Quem abre a conversa recebe endereços que ainda valem por pelo menos dois dias. A migração conta com isto. */
const VALIDADE_S = 7 * 24 * 60 * 60

const RECUSAS: Record<string, string> = {
  limite_de_imagens: 'Você enviou 60 imagens na última hora, que é o limite. Espere um pouco.',
  espaco: 'As suas imagens já ocupam 50 MB, que é o limite. Apague algumas mensagens com imagens para enviar outras.',
  cheio: 'O espaço do Kymera para imagens acabou. Por enquanto, só dá para enviar texto e GIFs.'
}

/** Onde os arquivos ficam. */
export interface Deposito {
  guardar(nome: string, bytes: Uint8Array<ArrayBuffer>, tipo: string): Promise<void>
  /** Um endereço para cada nome, que abre a imagem por alguns dias sem nenhuma senha. */
  assinar(nomes: string[], validade: number): Promise<Map<string, string>>
  apagar(nomes: string[]): Promise<void>
  /** Falso se o arquivo de origem não existir mais. */
  copiar(de: string, para: string): Promise<boolean>
}

export function criarDeposito({ endereco, segredo }: { endereco: string; segredo: string }, buscar: typeof fetch = fetch): Deposito {
  const pedir = async (
    method: string,
    caminho: string,
    corpo: string | Uint8Array<ArrayBuffer>,
    cabecalhos: Record<string, string>
  ): Promise<any> => {
    const resposta = await buscar(`${endereco}/storage/v1/object/${caminho}`, {
      method,
      headers: { apikey: segredo, ...cabecalhos },
      body: corpo,
      signal: AbortSignal.timeout(ESPERA_MS)
    })
    if (!resposta.ok) throw new Error(`Storage, ${method} ${caminho}: resposta ${resposta.status} ${(await resposta.text()).slice(0, 300)}`)
    return resposta.json()
  }
  const json = { 'Content-Type': 'application/json' }
  return {
    async guardar(nome, bytes, tipo) {
      // Só o aparelho de quem viu guarda uma cópia, para uma imagem apagada não continuar na rede do Supabase.
      await pedir('POST', `${BALDE}/${nome}`, bytes, { 'Content-Type': tipo, 'Cache-Control': 'private, max-age=604800' })
    },
    async assinar(nomes, validade) {
      const lista: any[] = await pedir('POST', `sign/${BALDE}`, JSON.stringify({ expiresIn: validade, paths: nomes }), json)
      return new Map(lista.filter((x) => x?.signedURL).map((x) => [x.path, `${endereco}/storage/v1${x.signedURL}`]))
    },
    async apagar(nomes) {
      await pedir('DELETE', BALDE, JSON.stringify({ prefixes: nomes }), json)
    },
    async copiar(de, para) {
      const corpo = JSON.stringify({ bucketId: BALDE, sourceKey: de, destinationKey: para })
      const resposta = await buscar(`${endereco}/storage/v1/object/copy`, {
        method: 'POST',
        headers: { ...json, apikey: segredo, 'x-upsert': 'true' },
        body: corpo,
        signal: AbortSignal.timeout(ESPERA_MS)
      })
      if (resposta.ok) return true
      const texto = await resposta.text()
      // Outra denúncia já tinha copiado.
      if (resposta.status === 409 || /"409"|duplicate/i.test(texto)) return true
      // O Storage responde 400 para um arquivo que não existe e diz o motivo no corpo.
      if (resposta.status === 404 || /"404"|not_found/i.test(texto)) return false
      throw new Error(`Storage, copiar: resposta ${resposta.status} ${texto.slice(0, 300)}`)
    }
  }
}

interface Arquivo {
  bytes: Uint8Array<ArrayBuffer>
  tipo: 'image/webp' | 'image/gif'
  largura: number
  altura: number
}

/** Os pedaços de um WebP que mudam o que aparece. Os outros levam dados da câmera, do programa ou de quem fez a imagem. */
const DO_WEBP = ['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP']
/** Os blocos de aplicativo de um GIF que só dizem como a animação se repete. */
const REPETICAO = ['NETSCAPE2.0', 'ANIMEXTS1.0']

const letras = (bytes: Uint8Array, de: number, ate: number) => String.fromCharCode(...bytes.subarray(de, ate))
/** Um número com o byte menos importante primeiro, como nos dois formatos. */
const numero = (bytes: Uint8Array, onde: number, quantos: number) => {
  let soma = 0
  for (let i = quantos - 1; i >= 0; i--) soma = soma * 256 + (bytes[onde + i] ?? 0)
  return soma
}

/** O mesmo WebP só com os pedaços da imagem, ou `null` se ele estiver cortado. */
function limparWebp(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | null {
  // O que vem depois do tamanho escrito no começo não é da imagem.
  const fim = numero(bytes, 4, 4) + 8
  if (fim > bytes.length) return null
  const partes: Uint8Array[] = [bytes.subarray(0, 12)]
  for (let onde = 12; onde < fim; ) {
    if (onde + 8 > fim) return null
    const tamanho = numero(bytes, onde + 4, 4)
    const proximo = onde + 8 + tamanho + (tamanho & 1)
    if (proximo > fim) return null
    if (DO_WEBP.includes(letras(bytes, onde, onde + 4))) partes.push(bytes.subarray(onde, proximo))
    onde = proximo
  }
  const limpo = juntar(partes)
  new DataView(limpo.buffer).setUint32(4, limpo.length - 8, true)
  const [EXIF, XMP] = [0x08, 0x04]
  if (letras(limpo, 12, 16) === 'VP8X') limpo[20]! &= ~(EXIF | XMP)
  return limpo
}

/** O mesmo GIF sem comentários nem metadados, ou `null` se ele estiver cortado. */
function limparGif(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | null {
  const cores = (marcas: number) => (marcas & 0x80 ? 3 * 2 ** ((marcas & 7) + 1) : 0)
  /** Onde termina uma fila de blocos, que acaba em um vazio. */
  const depoisDosBlocos = (inicio: number): number => {
    let onde = inicio
    while (onde < bytes.length && bytes[onde] !== 0) onde += bytes[onde]! + 1
    return onde + 1
  }
  let onde = 13 + cores(bytes[10] ?? 0)
  const partes: Uint8Array[] = [bytes.subarray(0, onde)]
  while (onde < bytes.length && bytes[onde] !== 0x3b) {
    const inicio = onde
    let fica = true
    if (bytes[onde] === 0x21) {
      const tipo = bytes[onde + 1]
      const repete = tipo === 0xff && bytes[onde + 2] === 11 && REPETICAO.includes(letras(bytes, onde + 3, onde + 14))
      fica = tipo === 0xf9 || repete
      onde = depoisDosBlocos(onde + 2)
    } else if (bytes[onde] === 0x2c) {
      onde = depoisDosBlocos(onde + 11 + cores(bytes[onde + 9] ?? 0))
    } else if (bytes[onde] === 0) {
      // Alguns programas deixam um byte vazio entre os blocos.
      fica = false
      onde++
    } else return null
    if (onde > bytes.length) return null
    if (fica) partes.push(bytes.subarray(inicio, onde))
  }
  return juntar([...partes, new Uint8Array([0x3b])])
}

function juntar(partes: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const tudo = new Uint8Array(partes.reduce((soma, p) => soma + p.length, 0))
  let onde = 0
  for (const parte of partes) {
    tudo.set(parte, onde)
    onde += parte.length
  }
  return tudo
}

/**
 * Lê uma imagem em base64, ou `null` se ela não for das que os aplicativos enviam. As que se mexem chegam como a pessoa
 * as escolheu, então daqui saem sem os dados da câmera, como o lugar da foto, nem comentários.
 */
export function lerImagem(valor: unknown, maximo: number): Arquivo | null {
  if (typeof valor !== 'string' || valor.length > Math.ceil(maximo / 3) * 4) return null
  const inteira = new Uint8Array(Buffer.from(valor, 'base64'))
  let bytes: Uint8Array<ArrayBuffer> | null = null
  let tipo: Arquivo['tipo'] = 'image/webp'
  let largura = 0
  let altura = 0
  if (/^GIF8[79]a$/.test(letras(inteira, 0, 6))) {
    bytes = limparGif(inteira)
    tipo = 'image/gif'
    largura = numero(inteira, 6, 2)
    altura = numero(inteira, 8, 2)
  } else if (letras(inteira, 0, 4) === 'RIFF' && letras(inteira, 8, 12) === 'WEBP') {
    bytes = limparWebp(inteira)
    if (!bytes) return null
    // Cabeçalhos cortados davam lados lidos de bytes que nem existem.
    const forma = letras(bytes, 12, 16)
    if (forma === 'VP8 ' && bytes.length >= 30) {
      largura = numero(bytes, 26, 2) & 0x3fff
      altura = numero(bytes, 28, 2) & 0x3fff
    } else if (forma === 'VP8L' && bytes.length >= 25) {
      const lados = numero(bytes, 21, 4)
      largura = (lados % 2 ** 14) + 1
      altura = (Math.floor(lados / 2 ** 14) % 2 ** 14) + 1
    } else if (forma === 'VP8X' && bytes.length >= 30) {
      largura = numero(bytes, 24, 3) + 1
      altura = numero(bytes, 27, 3) + 1
    }
  }
  const cabe = Math.min(largura, altura) >= 1 && Math.max(largura, altura) <= LADO_MAXIMO
  return bytes && cabe ? { bytes, tipo, largura, altura } : null
}

export interface Gif {
  id: string
  endereco: string
  largura: number
  altura: number
  /** O nome que o KLIPY dá, para o leitor de tela. */
  descricao: string
}

/** Só entram endereços de imagens do KLIPY, que o aplicativo abre direto de lá e do jeito que ele mandou. */
export function lerGif(valor: any): Gif | null {
  const { id, endereco, largura, altura } = valor ?? {}
  if (typeof id !== 'string' || !/^[\w-]{1,200}$/.test(id)) return null
  if (typeof endereco !== 'string' || endereco.length > 1000) return null
  if (!/^https:\/\/static\d{0,2}\.klipy\.com\/[\w./%~-]+(\?[\w./%~&=+-]*)?$/.test(endereco)) return null
  if (![largura, altura].every((lado) => Number.isSafeInteger(lado) && lado >= 1 && lado <= 4096)) return null
  return { id, endereco, largura, altura, descricao: limpar(valor.descricao, 200) }
}

const PREVIA = '-previa'
/** Onde ficam as cópias das imagens denunciadas. */
const copia = (id: string) => `denuncias/${id}`
/** Só a administração recebe estes endereços, para ver na hora. */
const VALIDADE_DA_COPIA_S = 60 * 60
const nomes = ({ id, tem_previa }: { id: string; tem_previa: boolean }) => (tem_previa ? [id, id + PREVIA] : [id])

export type Album = ReturnType<typeof criarAlbum>

/** Imagens das mensagens. Sem o depósito, só há texto e GIFs. */
export function criarAlbum(banco: Banco, deposito: Deposito | null) {
  /** Apaga os arquivos das mensagens que já não existem. */
  const faxina = async (): Promise<void> => {
    if (!deposito) return
    try {
      // Um servidor apagado pode levar muitas imagens. O que sobrar sai na próxima vez.
      for (let i = 0; i < 10; i++) {
        const velhos: { id: string; tem_previa: boolean }[] = (await banco('arquivos_para_apagar', {})) ?? []
        if (velhos.length === 0) break
        await deposito.apagar(velhos.flatMap(nomes))
        await banco('arquivos_apagados', { p_ids: velhos.map((v) => v.id) })
      }
    } catch (erro) {
      // Continuam na lista para a próxima vez.
      console.error('Apagar imagens:', erro)
    }
    try {
      const copias: string[] = (await banco('copias_para_apagar', {})) ?? []
      if (copias.length === 0) return
      await deposito.apagar(copias.map(copia))
      await banco('copias_foram_apagadas', { p_imagens: copias })
    } catch (erro) {
      console.error('Apagar cópias:', erro)
    }
  }

  /** Copia as imagens denunciadas, antes que quem enviou as apague. As que já não existem ficam sem cópia. */
  const copiar = async (ids: string[]): Promise<void> => {
    if (!deposito || ids.length === 0) return
    const feitas = await Promise.all(ids.map((id) => deposito.copiar(id, copia(id))))
    await banco('imagens_copiadas', { p_imagens: ids.filter((_, i) => feitas[i]) })
  }

  /** O endereço de cada cópia, por uma hora. */
  const assinarCopias = async (ids: string[]): Promise<Map<string, string>> => {
    if (!deposito || ids.length === 0) return new Map()
    const links = await deposito.assinar(ids.map(copia), VALIDADE_DA_COPIA_S)
    return new Map(ids.flatMap((id) => (links.has(copia(id)) ? [[id, links.get(copia(id))!] as const] : [])))
  }

  /** Assina o que falta. Se o depósito não responder, a mensagem aparece sem a imagem. */
  const assinar = async (imagens: any[]): Promise<void> => {
    if (!deposito || imagens.length === 0) return
    try {
      const links = await deposito.assinar(imagens.flatMap(nomes), VALIDADE_S)
      const prontas = imagens.flatMap((i) => {
        const inteira = links.get(i.id)
        if (!inteira) return []
        i.links = { inteira, previa: links.get(i.id + PREVIA) ?? inteira }
        return [{ id: i.id, links: i.links }]
      })
      const vencem = new Date(Date.now() + VALIDADE_S * 1000).toISOString()
      if (prontas.length > 0) await banco('guardar_links', { p_links: prontas, p_vencem_em: vencem })
    } catch (erro) {
      console.error('Assinar imagens:', erro)
    }
  }

  /** Troca os endereços guardados pelos que o aplicativo abre, em mensagens recém-lidas. */
  const completar = async <T extends { mensagens: any[] } | null>(lido: T): Promise<T> => {
    const imagens = lido?.mensagens.flatMap((m) => m.imagens ?? []) ?? []
    await assinar(imagens.filter((i) => !i.links))
    for (const m of lido?.mensagens ?? []) {
      if (!m.imagens) continue
      m.imagens = m.imagens.map(({ id, largura, altura, links }: any) => ({
        id,
        largura,
        altura,
        endereco: links?.inteira ?? null,
        previa: links?.previa ?? null
      }))
    }
    return lido
  }

  const app = new Hono<{ Variables: Variaveis }>()

  /** Guarda uma imagem antes da mensagem que a leva. */
  app.post('/imagens', async (c) => {
    if (!deposito) return c.json({ erro: 'Este servidor ainda não guarda imagens.' }, 400)
    const corpo: any = await c.req.json().catch(() => null)
    const imagem = lerImagem(corpo?.imagem, BYTES_NA_IMAGEM)
    const previa = corpo?.previa ? lerImagem(corpo.previa, BYTES_NA_PREVIA) : null
    if (!imagem || (corpo.previa && !previa)) return c.json({ erro: 'Não deu para usar essa imagem. Escolha outra.' }, 400)
    const eu = (await c.get('conta')()).id
    const reservar = () =>
      banco('reservar_imagem', {
        p_eu: eu,
        p_largura: imagem.largura,
        p_altura: imagem.altura,
        p_bytes: imagem.bytes.length + (previa?.bytes.length ?? 0),
        p_tem_previa: previa !== null
      })
    let { id, recusa } = await reservar()
    // Imagens de mensagens já apagadas ainda contam até a faxina. Ela roda antes de recusar.
    if (recusa === 'espaco' || recusa === 'cheio') {
      await faxina()
      ;({ id, recusa } = await reservar())
    }
    if (recusa) return c.json({ erro: RECUSAS[recusa] }, 400)
    try {
      await Promise.all([
        deposito.guardar(id, imagem.bytes, imagem.tipo),
        previa && deposito.guardar(id + PREVIA, previa.bytes, previa.tipo)
      ])
    } catch (erro) {
      console.error('Guardar imagem:', erro)
      await banco('soltar_imagem', { p_eu: eu, p_id: id })
      return c.json({ erro: 'Não deu para guardar a imagem agora. Tente de novo.' }, 502)
    }
    await faxina()
    return c.json({ id })
  })

  return { rotas: app, faxina, completar, copiar, assinarCopias, disponivel: deposito !== null }
}
