import { net, protocol } from 'electron'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

export const PROTOCOLO_APP_UI = 'kymera-app'

protocol.registerSchemesAsPrivileged([
  { scheme: PROTOCOLO_APP_UI, privileges: { standard: true, secure: true } }
])

export function registrarProtocoloApp(diretorio: string): void {
  const raiz = resolve(diretorio)
  protocol.handle(PROTOCOLO_APP_UI, async (pedido) => {
    if (pedido.method !== 'GET' && pedido.method !== 'HEAD') return new Response(null, { status: 405 })
    const url = new URL(pedido.url)
    if (url.hostname !== 'app') return new Response(null, { status: 404 })
    let caminho: string
    try {
      caminho = resolve(raiz, `.${decodeURIComponent(url.pathname)}`)
    } catch {
      return new Response(null, { status: 400 })
    }
    if (caminho !== raiz && !caminho.startsWith(raiz + sep)) return new Response(null, { status: 404 })
    try {
      return await net.fetch(pathToFileURL(caminho).href, { method: pedido.method })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
}
