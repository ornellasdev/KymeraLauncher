import type { ApiDoDiario, DiarioNaTela, RegistroNaTela, RegistroNovo, Resultado, SituacaoNoDiario } from '../compartilhado/api'
import type { Resposta } from './conta'

interface Opcoes {
  pedir<T>(metodo: string, caminho: string, corpo?: unknown): Promise<Resposta<T>>
  /** Endereços que a interface consegue abrir. */
  imagens(appId: string): { capa: string | null } | Promise<{ capa: string | null }>
}

type DiarioDoServidor = Omit<DiarioNaTela, 'registros'> & { registros: Omit<RegistroNaTela, 'capa'>[] }

const semDados = (resposta: Resposta<unknown>): Resultado => (resposta.ok ? { ok: true } : resposta)

/** O diário de jogos do perfil, no computador e no celular. */
export class Diario implements ApiDoDiario {
  constructor(private readonly opcoes: Opcoes) {}

  async ver(amigo: string | null, situacao: SituacaoNoDiario | null, pular: number) {
    const { pedir, imagens } = this.opcoes
    const busca = new URLSearchParams({ pular: String(pular), ...(situacao && { situacao }) })
    const caminho = amigo === null ? '/diario' : `/amigos/${encodeURIComponent(amigo)}/diario`
    const resposta = await pedir<DiarioDoServidor>('GET', `${caminho}?${busca}`)
    if (!resposta.ok) return resposta
    const { registros, ...resto } = resposta.dados
    const diario: DiarioNaTela = {
      ...resto,
      registros: await Promise.all(registros.map(async (r) => ({ ...r, capa: r.appId && (await imagens(r.appId)).capa })))
    }
    return { ok: true as const, diario }
  }

  async escrever(id: number | null, registro: RegistroNovo) {
    return semDados(await (id === null ? this.opcoes.pedir('POST', '/diario', registro) : this.opcoes.pedir('PUT', `/diario/${Number(id)}`, registro)))
  }

  async apagar(id: number) {
    return semDados(await this.opcoes.pedir('DELETE', `/diario/${Number(id)}`))
  }
}
