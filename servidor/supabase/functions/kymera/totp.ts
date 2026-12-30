import { Buffer } from 'node:buffer'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/** Alfabeto do Base32, em que os aplicativos autenticadores leem a chave. */
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const PASSO_MS = 30_000

/** Uma chave nova de 160 bits, o tamanho que a RFC 4226 recomenda. */
export const sortearChave = () => Array.from(randomBytes(32), (b) => BASE32[b % 32]).join('')

function lerChave(chave: string): Buffer {
  let bits = ''
  for (const letra of chave) bits += BASE32.indexOf(letra).toString(2).padStart(5, '0')
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)))
}

/** O código de 6 números de um passo de 30 segundos (RFC 6238), como o Google Authenticator calcula. */
export function codigoDoPasso(chave: string, passo: number): string {
  const contador = Buffer.alloc(8)
  contador.writeBigUInt64BE(BigInt(passo))
  const hash = createHmac('sha1', lerChave(chave)).update(contador).digest()
  const inicio = hash[hash.length - 1]! & 15
  return String((hash.readUInt32BE(inicio) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

export const passoDe = (quando: number) => Math.floor(quando / PASSO_MS)

/** O passo a que o código pertence, com 30 segundos de folga para cada lado, ou `null` se ele estiver errado. */
export function acharPasso(chave: string, codigo: string, agora = Date.now()): number | null {
  const atual = passoDe(agora)
  // O mais novo primeiro, porque o passo usado não vale de novo.
  return [atual + 1, atual, atual - 1].find((passo) => timingSafeEqual(Buffer.from(codigoDoPasso(chave, passo)), Buffer.from(codigo))) ?? null
}

/** Endereço que o aplicativo autenticador lê no QR Code. https://github.com/google/google-authenticator/wiki/Key-Uri-Format */
export const enderecoDoAutenticador = (chave: string, conta: string) =>
  `otpauth://totp/${encodeURIComponent(`Kymera:${conta}`)}?${new URLSearchParams({ secret: chave, issuer: 'Kymera' })}`
