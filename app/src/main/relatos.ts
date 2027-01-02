import type { ApiDosRelatos, Resultado, TelaDoRelato } from '../compartilhado/api'
import type { Resposta } from './conta'

const PUBLICO = 'https://github.com/ornellasdev/KymeraLauncher/issues'

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  versao: string
  sistema: string
  /** Abre um endereço fora do Kymera. */
  abrir(endereco: string): Promise<unknown>
}

/** Os relatos de bugs, no computador e no celular. */
export class Relatos implements ApiDosRelatos {
  constructor(private readonly opcoes: Opcoes) {}

  async enviar(tela: TelaDoRelato, texto: string) {
    const { pedir, versao, sistema } = this.opcoes
    const resposta = await pedir<{ numero: number }>('POST', '/relatos', { tela, texto, versao, sistema })
    return resposta.ok ? { ok: true as const, numero: resposta.dados.numero } : resposta
  }

  async abrirPublico(): Promise<Resultado> {
    try {
      await this.opcoes.abrir(PUBLICO)
      return { ok: true }
    } catch (erro) {
      console.error('Não foi possível abrir a página de problemas:', erro)
      return { ok: false, erro: 'Não foi possível abrir o navegador.' }
    }
  }
}
