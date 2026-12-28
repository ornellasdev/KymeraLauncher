import { copyFileSync, renameSync } from 'node:fs'

/**
 * Põe de lado um arquivo que não deu para ler, em vez de gravar por cima dele. Devolve `false` se o sistema não deixar, como
 * com outro programa usando o arquivo, e então nada pode ser gravado no lugar.
 */
export function porDeLado(arquivo: string, motivo: unknown): boolean {
  const copia = `${arquivo}.com-erro-${Date.now()}`
  console.error(`Arquivo ilegível, guardado em ${copia}:`, motivo)
  for (const guardar of [renameSync, copyFileSync]) {
    try {
      guardar(arquivo, copia)
      return true
    } catch (erro) {
      console.error('Não foi possível guardar o arquivo ilegível:', erro)
    }
  }
  return false
}
