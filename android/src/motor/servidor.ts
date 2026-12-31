import type { Resultado } from '@app/compartilhado/api'
import { idioma, t } from '@app/compartilhado/idioma'
import type { EtapaPendente } from '@app/compartilhado/etapa'
import type { Resposta } from '@app/main/conta'
import type { Partes } from './tipos'

export class ErroServidor extends Error {
  constructor(
    mensagem: string,
    readonly sessaoVencida = false,
    readonly juntar = false,
    readonly status?: number,
    readonly etapa?: EtapaPendente
  ) {
    super(mensagem)
  }
}

export const comCorpo = (method: string, corpo?: unknown): RequestInit =>
  corpo === undefined
    ? { method }
    : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) }

/** Fala com o servidor do Kymera e explica o que deu errado. */
export class Servidor {
  constructor(private readonly partes: Pick<Partes, 'opcoes' | 'conta'>) {}

  async pedir<T>(caminho: string, sessao: string | null, opcoes: RequestInit = {}): Promise<T> {
    const { buscar, servidor } = this.partes.opcoes
    let resposta: Response
    let corpo: unknown
    try {
      resposta = await buscar(servidor + caminho, {
        ...opcoes,
        headers: {
          ...opcoes.headers,
          ...(sessao && { Authorization: `Bearer ${sessao}` }),
          ...(idioma() === 'en' && { 'Kymera-Idioma': 'en' })
        }
      })
      corpo = await resposta.json()
    } catch {
      throw new ErroServidor(t('Não foi possível falar com o Kymera. Confira a internet e tente de novo.'))
    }
    if (resposta.ok) return corpo as T
    const { erro, juntar, etapa } = (corpo ?? {}) as { erro?: unknown; juntar?: unknown; etapa?: EtapaPendente }
    throw new ErroServidor(
      typeof erro === 'string' ? erro : t('O servidor do Kymera falhou.'),
      resposta.status === 401,
      juntar === true,
      resposta.status,
      etapa
    )
  }

  readonly pedirComSessao = async <T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>> => {
    const { sessao } = this.partes.conta
    if (!sessao) return { ok: false, erro: t('Entre na sua conta primeiro.') }
    try {
      return { ok: true, dados: await this.pedir<T>(`/eu${caminho}`, sessao, comCorpo(metodo, corpo)) }
    } catch (erro) {
      await this.conferirSessao(erro, sessao)
      const status = erro instanceof ErroServidor ? erro.status : undefined
      return { ok: false, erro: this.mensagem(erro), ...(status !== undefined && { status }) }
    }
  }

  async pedirPelaPessoa(metodo: string, caminho: string, corpo?: unknown): Promise<Resultado> {
    const resposta = await this.pedirComSessao(metodo, caminho, corpo)
    return resposta.ok ? { ok: true } : { ok: false, erro: resposta.erro }
  }

  /** O servidor recusou a sessão: a pessoa sai. Devolve se foi isso. */
  async conferirSessao(erro: unknown, sessao: string): Promise<boolean> {
    const { conta } = this.partes
    // A pessoa pode ter saído ou trocado de conta enquanto o servidor respondia.
    if (!(erro instanceof ErroServidor) || !erro.sessaoVencida || conta.sessao !== sessao) return false
    await conta.limpar()
    return true
  }

  falhar(erro: unknown): { ok: false; erro: string; juntar?: boolean } {
    const juntar = erro instanceof ErroServidor && erro.juntar
    return { ok: false, erro: this.mensagem(erro), ...(juntar && { juntar }) }
  }

  mensagem(erro: unknown): string {
    if (erro instanceof ErroServidor) return erro.message
    console.error('Conta:', erro)
    return t('Algo deu errado. Tente de novo.')
  }
}
