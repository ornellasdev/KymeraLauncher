import type { ApiDoBacklog, BacklogNaTela, RegistroNaTela, RegistroNovo, Resultado, SituacaoNoBacklog } from '../compartilhado/api'
import type { Resposta } from './conta'

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  /** Endereços que a interface consegue abrir. */
  imagens(appId: string): { capa: string | null } | Promise<{ capa: string | null }>
}

type BacklogDoServidor = Omit<BacklogNaTela, 'registros'> & { registros: Omit<RegistroNaTela, 'capa'>[] }

const semDados = (resposta: Resposta<unknown>): Resultado => (resposta.ok ? { ok: true } : resposta)

/** O backlog de jogos do perfil, no computador e no celular. */
export class Backlog implements ApiDoBacklog {
  constructor(private readonly opcoes: Opcoes) {}

  async ver(amigo: string | null, situacao: SituacaoNoBacklog | null, pular: number) {
    const { pedir, imagens } = this.opcoes
    const busca = new URLSearchParams({ pular: String(pular), ...(situacao && { situacao }) })
    const caminho = amigo === null ? '/backlog' : `/amigos/${encodeURIComponent(amigo)}/backlog`
    const resposta = await pedir<BacklogDoServidor>('GET', `${caminho}?${busca}`)
    if (!resposta.ok) return resposta
    const { registros, ...resto } = resposta.dados
    const backlog: BacklogNaTela = {
      ...resto,
      registros: await Promise.all(registros.map(async (r) => ({ ...r, capa: r.appId && (await imagens(r.appId)).capa })))
    }
    return { ok: true as const, backlog }
  }

  async escrever(id: number | null, registro: RegistroNovo) {
    return semDados(await (id === null ? this.opcoes.pedir('POST', '/backlog', registro) : this.opcoes.pedir('PUT', `/backlog/${Number(id)}`, registro)))
  }

  async apagar(id: number) {
    return semDados(await this.opcoes.pedir('DELETE', `/backlog/${Number(id)}`))
  }
}
