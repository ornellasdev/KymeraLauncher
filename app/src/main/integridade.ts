import { basename, extname } from 'node:path'

/**
 * O SHA-512 publicado do arquivo que foi baixado. A lista do Linux traz mais de um pacote, então o primeiro dela pode não
 * ser o desta instalação.
 */
export function hashPublicado(arquivos: { url: string; sha512?: string }[], baixado: string): Buffer | null {
  const nomes = arquivos.map(({ url, sha512 }) => ({ nome: basename(decodeURIComponent(url.split('?')[0]!)), sha512 }))
  const doMesmoTipo = nomes.filter(({ nome }) => extname(nome).toLowerCase() === extname(baixado).toLowerCase())
  const achado = nomes.find(({ nome }) => nome === basename(baixado)) ?? (doMesmoTipo.length === 1 ? doMesmoTipo[0] : undefined)
  const hash = Buffer.from(achado?.sha512 ?? '', 'base64')
  return hash.length === 64 ? hash : null
}
