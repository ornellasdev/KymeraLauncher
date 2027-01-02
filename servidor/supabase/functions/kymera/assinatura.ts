import { Buffer } from 'node:buffer'
import { createHmac } from 'node:crypto'

/** O começo de toda chave Ed25519 no formato PKCS #8. Os 32 bytes da chave vêm depois. */
const INICIO = Buffer.from('302e020100300506032b657004220420', 'hex')

/**
 * Prova a outro serviço do Kymera que um pedido saiu daqui. A chave nasce do segredo do servidor, e quem confere usa só a
 * parte pública: assim não há mais um segredo para criar e guardar nos dois lados.
 */
export function criarAssinatura(segredo: string, uso: string) {
  const semente = createHmac('sha256', segredo).update(`assinatura.${uso}`).digest()
  const chave = crypto.subtle.importKey('pkcs8', Buffer.concat([INICIO, semente]), 'Ed25519', true, ['sign'])
  chave.catch(() => {})
  return {
    publica: async (): Promise<string> => (await crypto.subtle.exportKey('jwk', await chave)).x!,
    assinar: async (texto: string): Promise<string> =>
      Buffer.from(await crypto.subtle.sign('Ed25519', await chave, new TextEncoder().encode(texto))).toString('base64url')
  }
}
export type Assinatura = ReturnType<typeof criarAssinatura>
