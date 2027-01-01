import type { ApiDoGuard, GuardNaTela, PedidoDeEntrada, ResultadoCom } from '@app/compartilhado/api'
import { t } from '@app/compartilhado/idioma'
import { Avisos } from './avisos'
import type { Partes } from './tipos'

const PASSO_MS = 30_000
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

/** Uma conta que este celular protege. */
interface ChaveDoGuard {
  /** O servidor sorteia um a cada vez que a pessoa liga. */
  id: string
  chave: string
  conta: string
  nome: string
}

interface Guardado {
  chaves: ChaveDoGuard[]
  /** Quanto o relógio do servidor está à frente do deste celular, em milissegundos. */
  desvio: number
}

const base64url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')

async function assinar(hash: 'SHA-1' | 'SHA-256', chave: Uint8Array<ArrayBuffer>, dados: Uint8Array<ArrayBuffer>): Promise<ArrayBuffer> {
  const pronta = await crypto.subtle.importKey('raw', chave, { name: 'HMAC', hash }, false, ['sign'])
  return crypto.subtle.sign('HMAC', pronta, dados)
}

/** O mesmo código que o servidor calcula em `totp.ts` (RFC 6238). */
export async function codigoDoPasso(chave: string, passo: number): Promise<string> {
  const bits = [...chave].map((letra) => BASE32.indexOf(letra).toString(2).padStart(5, '0')).join('')
  const bytes = Uint8Array.from(bits.match(/.{8}/g) ?? [], (b) => parseInt(b, 2))
  const contador = new DataView(new ArrayBuffer(8))
  contador.setBigUint64(0, BigInt(passo))
  const hash = new DataView(await assinar('SHA-1', bytes, new Uint8Array(contador.buffer)))
  const inicio = hash.getUint8(hash.byteLength - 1) & 15
  return String((hash.getUint32(inicio) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/** O mesmo que `assinarResposta`, no servidor. */
export async function assinarResposta(chave: string, pedido: string, numero: number | null): Promise<string> {
  const letras = new TextEncoder()
  return base64url(await assinar('SHA-256', letras.encode(chave), letras.encode(`guard.${pedido}.${numero ?? 'recusar'}`)))
}

/** O Kymera Guard: este celular guarda a chave da segunda etapa, mostra o código e aprova logins. */
export class Guard implements ApiDoGuard {
  private readonly mudou = new Avisos<GuardNaTela>()
  readonly aoMudar = this.mudou.ouvir
  private guardado: Guardado = { chaves: [], desvio: 0 }
  private pedidos: PedidoDeEntrada[] = []
  private lendo: Promise<void> | null = null
  /** Enquanto a chave nova não vale no servidor, a busca não pode apagá-la. */
  private ligando = false
  /** O último passo que este celular usou sozinho, porque cada código vale uma vez. */
  private usado = 0

  constructor(private readonly partes: Pick<Partes, 'conta' | 'opcoes' | 'servidor'>) {}

  private carregar(): Promise<void> {
    return (this.lendo ??= this.partes.opcoes.celular
      .lerGuard()
      .then(({ guard }) => {
        if (guard) this.guardado = JSON.parse(guard)
      })
      .catch((erro) => {
        this.lendo = null
        throw erro
      }))
  }

  private async guardar(mudancas: Partial<Guardado>): Promise<void> {
    const proximo = { ...this.guardado, ...mudancas }
    await this.partes.opcoes.celular.gravarGuard({ guard: JSON.stringify(proximo) })
    this.guardado = proximo
  }

  private get daConta(): string | undefined {
    return this.partes.conta.dados?.perfil.id
  }

  private naTela(): GuardNaTela {
    return { contas: this.guardado.chaves.map(({ id, nome }) => ({ id, nome })), pedidos: this.pedidos }
  }

  async ver(): Promise<GuardNaTela> {
    await this.carregar()
    return this.naTela()
  }

  /** Confere se a chave da conta aberta ainda vale e busca os logins que esperam a resposta. */
  async buscar(): Promise<void> {
    await this.carregar()
    const conta = this.daConta
    if (!conta || this.ligando || !this.guardado.chaves.some((c) => c.conta === conta)) {
      if (this.pedidos.length === 0) return
      this.pedidos = []
      return this.mudou.enviar(this.naTela())
    }
    const resposta = await this.partes.servidor.pedirComSessao<{ guard: string | null; pedidos: PedidoDeEntrada[]; hora: number }>('GET', '/duas-etapas/pedidos')
    if (!resposta.ok || this.ligando || this.daConta !== conta) return
    const { guard, pedidos, hora } = resposta.dados
    const nome = this.partes.conta.dados?.perfil.nome
    const chaves = this.guardado.chaves
      .filter((c) => c.conta !== conta || c.id === guard)
      .map((c) => (c.conta === conta && nome ? { ...c, nome } : c))
    await this.guardar({ chaves, desvio: hora - Date.now() })
    this.pedidos = chaves.some((c) => c.id === guard) ? pedidos : []
    this.mudou.enviar(this.naTela())
  }

  async ligar(prova: string | null): Promise<ResultadoCom<{ reservas: string[] }>> {
    await this.carregar()
    const { conta, opcoes, servidor } = this.partes
    const perfil = conta.dados?.perfil
    if (!perfil?.id) return { ok: false, erro: t('Entre na sua conta primeiro.') }
    this.ligando = true
    const antes = this.guardado.chaves
    let enviado = false
    try {
      const comeco = await servidor.pedirComSessao<{ chave: string; pedido: string; guard?: string; hora: number }>('POST', '/duas-etapas/app', { prova })
      if (!comeco.ok) return comeco
      const { chave, pedido, guard: id, hora } = comeco.dados
      if (!id) return { ok: false, erro: t('O Kymera Guard ainda não está disponível.') }
      const { nome } = await opcoes.celular.verAparelho()
      const aparelho = nome.replace(/\p{C}/gu, '').trim() || 'Android'
      // Antes de valer no servidor: se o Android fechar o Kymera agora, a pessoa não pode ficar sem a chave.
      await this.guardar({ chaves: [...antes, { id, chave, conta: perfil.id, nome: perfil.nome }], desvio: hora - Date.now() })
      const codigo = await this.usarCodigo(id)
      enviado = true
      const ligado = await servidor.pedirComSessao<{ reservas: string[] }>('POST', '/duas-etapas/app/ligar', { pedido, codigo, prova, aparelho })
      if (!ligado.ok) {
        // Sem resposta, ele pode ter ligado. A próxima busca descobre.
        if (ligado.status !== undefined) await this.guardar({ chaves: antes })
        return ligado
      }
      await this.guardar({ chaves: this.guardado.chaves.filter((c) => c.conta !== perfil.id || c.id === id) }).catch((erro) =>
        console.error('Kymera Guard:', erro)
      )
      return { ok: true, reservas: ligado.dados.reservas }
    } catch (erro) {
      if (!enviado && this.guardado.chaves !== antes) {
        await this.guardar({ chaves: antes }).catch(() => {})
      }
      console.error('Kymera Guard:', erro)
      return { ok: false, erro: t('Não foi possível guardar a chave neste celular.') }
    } finally {
      this.ligando = false
      this.mudou.enviar(this.naTela())
    }
  }

  private get agora(): number {
    return Date.now() + this.guardado.desvio
  }

  private achar(id: string): ChaveDoGuard | undefined {
    return this.guardado.chaves.find((c) => c.id === id)
  }

  async verCodigo(id: string): Promise<{ codigo: string; faltam: number } | null> {
    await this.carregar()
    const chave = this.achar(id)?.chave
    if (!chave) return null
    const { agora } = this
    return { codigo: await codigoDoPasso(chave, Math.floor(agora / PASSO_MS)), faltam: Math.ceil((PASSO_MS - (agora % PASSO_MS)) / 1000) }
  }

  /** Um código para este celular usar sozinho. O servidor aceita também o próximo, então dois seguidos não precisam esperar. */
  async usarCodigo(id: string): Promise<string | null> {
    await this.carregar()
    const chave = this.achar(id)?.chave
    if (!chave) return null
    const passo = Math.max(Math.floor(this.agora / PASSO_MS), this.usado + 1)
    this.usado = passo
    const espera = (passo - 1) * PASSO_MS - this.agora
    if (espera > 0) await new Promise((seguir) => setTimeout(seguir, espera))
    return codigoDoPasso(chave, passo)
  }

  async confirmar(id: string): Promise<ResultadoCom<{ prova: string }>> {
    const codigo = await this.usarCodigo(id)
    if (!codigo) return { ok: false, erro: t('O Kymera Guard não está neste celular.') }
    const resposta = await this.partes.servidor.pedirComSessao<{ prova: string }>('POST', '/duas-etapas/confirmar', { codigo })
    return resposta.ok ? { ok: true, prova: resposta.dados.prova } : resposta
  }

  async responder(pedido: string, numero: number | null): Promise<ResultadoCom<{ situacao: 'aprovado' | 'recusado' }>> {
    await this.carregar()
    const chave = this.guardado.chaves.findLast((c) => c.conta === this.daConta)?.chave
    if (!chave) return { ok: false, erro: t('O Kymera Guard não está neste celular.') }
    const assinatura = await assinarResposta(chave, pedido, numero)
    const resposta = await this.partes.servidor.pedirComSessao<{ situacao: 'aprovado' | 'recusado' }>('POST', `/duas-etapas/pedidos/${encodeURIComponent(pedido)}`, { numero, assinatura })
    // Sem resposta do servidor, a pessoa ainda pode tentar de novo.
    if (resposta.ok || resposta.status === 409) {
      this.pedidos = this.pedidos.filter((p) => p.id !== pedido)
      this.mudou.enviar(this.naTela())
    }
    return resposta.ok ? { ok: true, situacao: resposta.dados.situacao } : resposta
  }

  /** A conta foi apagada, e a chave não abre mais nada. */
  async esquecerConta(conta: string): Promise<void> {
    await this.carregar()
    await this.guardar({ chaves: this.guardado.chaves.filter((c) => c.conta !== conta) })
    this.pedidos = []
  }
}
