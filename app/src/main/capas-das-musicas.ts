import { FAIXA } from '../compartilhado/musica'

/** Dá o endereço da capa de uma faixa, sem conta: https://developer.spotify.com/documentation/embeds/reference/oembed */
const OEMBED = 'https://open.spotify.com/oembed'
/** De onde o Spotify serve as capas. A do que vier de outro lugar não é aberta. */
const IMAGENS = /^https:\/\/(i\.scdn\.co|[a-z0-9-]+\.spotifycdn\.com)\//
const ESPERA_MS = 10_000
const TENTAR_DE_NOVO_MS = 5 * 60_000
const GUARDADAS = 200

/** As capas das músicas do Spotify, no computador e no celular. */
export class CapasDasMusicas {
  private readonly capas = new Map<string, Promise<string | null>>()

  constructor(private readonly buscar: (url: string, opcoes: RequestInit) => Promise<Response>) {}

  /** O endereço da capa, ou `null` se o Spotify não tiver ou não responder. */
  ver(faixa: string | null): Promise<string | null> {
    if (!faixa || !FAIXA.test(faixa)) return Promise.resolve(null)
    let capa = this.capas.get(faixa)
    if (!capa) {
      capa = this.pedir(faixa).catch((erro) => {
        console.error('Capa da música:', erro)
        setTimeout(() => this.capas.delete(faixa), TENTAR_DE_NOVO_MS)
        return null
      })
      if (this.capas.size >= GUARDADAS) this.capas.delete(this.capas.keys().next().value!)
      this.capas.set(faixa, capa)
    }
    return capa
  }

  private async pedir(faixa: string): Promise<string | null> {
    const url = encodeURIComponent(`https://open.spotify.com/track/${faixa}`)
    const resposta = await this.buscar(`${OEMBED}?url=${url}`, { signal: AbortSignal.timeout(ESPERA_MS) })
    if (resposta.status === 404) return null
    if (!resposta.ok) throw new Error(`resposta ${resposta.status}`)
    const { thumbnail_url: capa } = (await resposta.json()) as { thumbnail_url?: unknown }
    return typeof capa === 'string' && IMAGENS.test(capa) ? capa : null
  }
}
