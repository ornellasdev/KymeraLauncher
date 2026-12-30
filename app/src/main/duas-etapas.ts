import type { ApiDasEtapas, DuasEtapasNaTela, Resultado } from '../compartilhado/api'
import type { Resposta } from './conta'

type Pedir = <T>(metodo: string, caminho: string, corpo?: unknown) => Promise<Resposta<T>>

const semDados = (resposta: Resposta<unknown>): Resultado => (resposta.ok ? { ok: true } : { ok: false, erro: resposta.erro })
const comDados = <T>(resposta: Resposta<T>) => (resposta.ok ? { ok: true as const, ...resposta.dados } : { ok: false as const, erro: resposta.erro })

/** Os ajustes da verificação em duas etapas, no computador e no celular. */
export class DuasEtapas implements ApiDasEtapas {
  constructor(private readonly opcoes: { pedir: Pedir }) {}

  private mandar<T>(caminho: string, corpo: object = {}): Promise<Resposta<T>> {
    return this.opcoes.pedir<T>('POST', `/duas-etapas${caminho}`, corpo)
  }

  async ver() {
    const resposta = await this.opcoes.pedir<DuasEtapasNaTela>('GET', '/duas-etapas')
    return resposta.ok ? { ok: true as const, etapas: resposta.dados } : { ok: false as const, erro: resposta.erro }
  }

  async pedirCodigo() {
    return semDados(await this.mandar('/codigo'))
  }

  async confirmar(codigo: string) {
    return comDados(await this.mandar<{ prova: string }>('/confirmar', { codigo }))
  }

  async pedirEmail(email: string, prova: string | null) {
    return semDados(await this.mandar('/email', { email, prova }))
  }

  async ligarEmail(email: string, codigo: string, prova: string | null) {
    return comDados(await this.mandar<{ reservas: string[] }>('/email/ligar', { email, codigo, prova }))
  }

  async comecarApp(prova: string | null) {
    return comDados(await this.mandar<{ chave: string; endereco: string; pedido: string }>('/app', { prova }))
  }

  async ligarApp(pedido: string, codigo: string, prova: string | null) {
    return comDados(await this.mandar<{ reservas: string[] }>('/app/ligar', { pedido, codigo, prova }))
  }

  async trocarReservas(prova: string) {
    return comDados(await this.mandar<{ reservas: string[] }>('/reservas', { prova }))
  }

  async desligar(prova: string) {
    return semDados(await this.mandar('/desligar', { prova }))
  }
}
