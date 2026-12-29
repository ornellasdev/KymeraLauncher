import { safeStorage } from 'electron'
import type { Cofre } from '../conta'

/** Usa o cofre de senhas do sistema. Sem ele, a sessão fica só com a proteção do arquivo. */
export const cofre: Cofre = {
  async cifrar(texto) {
    if (!(await safeStorage.isAsyncEncryptionAvailable())) return `texto:${texto}`
    return `cofre:${(await safeStorage.encryptStringAsync(texto)).toString('base64')}`
  },
  async decifrar(texto) {
    if (!texto.startsWith('cofre:')) return texto.slice('texto:'.length)
    const cifrado = Buffer.from(texto.slice('cofre:'.length), 'base64')
    return (await safeStorage.decryptStringAsync(cifrado)).result
  }
}
