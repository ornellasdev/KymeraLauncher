import { existsSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, net, protocol } from 'electron'
import { PROTOCOLO_DA_INTERFACE } from '../compartilhado/api'

const PASTA = join(__dirname, '../renderer')
const ENDERECO = `${PROTOCOLO_DA_INTERFACE}://app/`
/** Não tem código nem nada para ver. Só dá acesso ao que o navegador guardou para o endereço dela. */
const VAZIA = 'vazia.html'
/** Diz que as preferências já vieram do endereço antigo. */
const MARCA = 'interface-propria'

/** O arquivo de um endereço da interface, ou nulo se ele sair da pasta dela. */
export function arquivoDaInterface(endereco: string, pasta: string): string | null {
  try {
    const { host, pathname } = new URL(endereco)
    const arquivo = resolve(pasta, `.${decodeURIComponent(pathname)}`)
    return host === 'app' && arquivo.startsWith(resolve(pasta) + sep) ? arquivo : null
  } catch {
    return null
  }
}

/**
 * A interface tem um endereço só dela, e não `file:`, que é o de qualquer página aberta do disco. Assim o site pode
 * dizer que só o Kymera mostra a página da verificação humana.
 */
export function atenderInterface(): void {
  protocol.handle(PROTOCOLO_DA_INTERFACE, async ({ url }) => {
    const arquivo = arquivoDaInterface(url, PASTA)
    const ausente = new Response(null, { status: 404 })
    return arquivo ? net.fetch(pathToFileURL(arquivo).href).catch(() => ausente) : ausente
  })
}

export const enderecoDaInterface = (busca: string) => `${ENDERECO}index.html?${busca}`

/** Até a 0.48.0, a interface abria por `file:`, e o navegador guarda as preferências por endereço. Traz uma vez só. */
export async function trazerPreferencias(): Promise<void> {
  const dados = app.getPath('userData')
  const marca = join(dados, MARCA)
  if (existsSync(marca)) return
  // Ele grava o tamanho da janela ao fechar. Sem isso, é a primeira vez do Kymera neste computador.
  if (existsSync(join(dados, 'janela.json'))) {
    const janela = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } })
    try {
      await janela.loadFile(join(PASTA, VAZIA))
      const antigas = (await janela.webContents.executeJavaScript('({ ...localStorage })')) as Record<string, string>
      await janela.loadURL(ENDERECO + VAZIA)
      await janela.webContents.executeJavaScript(
        `for (const [chave, valor] of Object.entries(${JSON.stringify(antigas)})) if (localStorage.getItem(chave) === null) localStorage.setItem(chave, valor)`
      )
    } catch (erro) {
      // Sem a marca, tenta de novo na próxima vez.
      return console.error('Não foi possível trazer as preferências:', erro)
    } finally {
      janela.destroy()
    }
  }
  try {
    writeFileSync(marca, '')
  } catch (erro) {
    console.error('Não foi possível marcar as preferências:', erro)
  }
}
