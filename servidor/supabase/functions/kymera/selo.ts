import { Buffer } from 'node:buffer'
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

/** Para que serve o texto assinado. Impede que um código de login seja aceito como sessão. */
export type Uso = 'estado' | 'codigo' | 'sessao' | 'drive' | 'etapa' | 'prova' | 'autenticador'

/** Assina e confere textos curtos com prazo de validade, sem precisar de banco de dados. */
export class Selo {
  readonly #segredos: string[]

  /** Assina com o primeiro e aceita também o `anterior`, para trocar de segredo sem desconectar ninguém. */
  constructor(segredo: string, anterior: string | null = null) {
    this.#segredos = [segredo, ...(anterior ? [anterior] : [])]
    if (this.#segredos.some((s) => s.length < 32)) throw new Error('SEGREDO precisa ter pelo menos 32 caracteres.')
  }

  criar(uso: Uso, dados: Record<string, string>, validadeSegundos: number, agora = Date.now()): string {
    const vence = Math.floor(agora / 1000) + validadeSegundos
    const corpo = Buffer.from(JSON.stringify({ ...dados, vence })).toString('base64url')
    return `${corpo}.${this.#assinar(this.#segredos[0]!, uso, corpo).toString('base64url')}`
  }

  /** Devolve os dados, ou `null` se o texto foi alterado, venceu ou serve para outro uso. */
  ler(uso: Uso, texto: string, agora = Date.now()): Record<string, string> | null {
    const [corpo, assinatura, sobra] = texto.split('.')
    if (!corpo || !assinatura || sobra !== undefined) return null
    const recebida = Buffer.from(assinatura, 'base64url')
    const confere = this.#segredos.some((segredo) => {
      const esperada = this.#assinar(segredo, uso, corpo)
      return recebida.length === esperada.length && timingSafeEqual(recebida, esperada)
    })
    if (!confere) return null
    const { vence, ...dados } = JSON.parse(Buffer.from(corpo, 'base64url').toString())
    return vence > agora / 1000 ? dados : null
  }

  /**
   * O que identifica um texto que `ler` já aceitou, sem servir no lugar dele. A assinatura fica de fora, porque o mesmo
   * valor pode ser escrito de mais de um jeito.
   */
  identificar(texto: string): { resumo: string; vence: Date } {
    const [corpo = ''] = texto.split('.')
    const { vence } = JSON.parse(Buffer.from(corpo, 'base64url').toString())
    return { resumo: createHash('sha256').update(corpo).digest('base64url'), vence: new Date(vence * 1000) }
  }

  #assinar(segredo: string, uso: Uso, corpo: string): Buffer {
    return createHmac('sha256', segredo).update(`${uso}.${corpo}`).digest()
  }
}
