import { Buffer } from 'node:buffer'
import { createHash, createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { Hono } from 'hono'
import type { Banco } from './banco.ts'
import { criarCifra } from './cifra.ts'
import { limpar, RECUSAS_EMAIL, sortearCodigo, UUID, type NomeDoProvedor, type Variaveis } from './contas.ts'
import { canalDaPessoa, type Campainha } from './conversas.ts'
import { acordarPessoa, type Despertador } from './despertador.ts'
import { lerEmail, type Carteiro, type UsoDoCodigo } from './email.ts'
import { idiomaDe, type Idioma } from './idioma.ts'
import type { Identidade } from './provedores.ts'
import type { Selo } from './selo.ts'
import { acharPasso, enderecoDoAutenticador, sortearChave } from './totp.ts'

/** Como o banco a guarda. */
interface Etapas {
  meio: 'email' | 'app' | null
  email: string | null
  chave: string | null
  reservas: number
  dono: boolean
  /** O celular do Kymera Guard, se a chave estiver em um. */
  guard: string | null
  aparelho: string | null
}

/** O que o aplicativo precisa para pedir o código que falta. */
interface EtapaPendente {
  /** Prova da primeira etapa. */
  bilhete: string
  meio: 'email' | 'app'
  /** O e-mail, com só o começo à mostra. */
  para: string | null
  /** Por que o código não foi enviado agora. */
  aviso: string | null
  /**
   * Só no Kymera Guard. O `id` diz ao próprio celular que a chave está nele, e `numero` é o que a pessoa toca no celular
   * para aprovar. Sem número, só o código serve.
   */
  guard?: { id: string; numero: number | null }
}

const VALIDADE = 10 * 60
const QUANTAS_RESERVAS = 8
/** Quantos números o celular mostra para a pessoa achar o da tela do login. */
const QUANTAS_OPCOES = 3
const LETRAS_NO_APARELHO = 60
const LETRAS_NA_RESERVA = 12
const VENCEU = 'O login venceu. Tente de novo.'
const ERRADO = 'Código errado ou vencido. Confira ou peça outro.'
const PEDIDO_VENCEU = 'Esse pedido de login não vale mais.'
const JA_LIGADA = 'Confirme a verificação atual antes de mudar.'

const RECUSAS: Record<string, { erro: string; status: 400 | 429 }> = {
  errada: { erro: ERRADO, status: 400 },
  bloqueada: { erro: 'Você errou o código muitas vezes. Espere 15 minutos e tente de novo.', status: 429 },
  desligada: { erro: VENCEU, status: 400 }
}

const esconder = (email: string) => email.replace(/^(.)[^@]*/u, '$1•••')
const lerDigitado = (valor: unknown) => (typeof valor === 'string' ? valor.toUpperCase().replace(/[\s-]/g, '') : '')
/** O código tem 60 bits sorteados, então o resumo não precisa de um segredo, que um dia pode ser trocado. */
const resumirReserva = (pessoa: string, codigo: string) => createHash('sha256').update(`${pessoa}.${codigo}`).digest('base64url')

/** Números de dois dígitos, todos diferentes. */
function sortearNumeros(): number[] {
  const numeros = new Set<number>()
  while (numeros.size < QUANTAS_OPCOES) numeros.add(randomInt(10, 100))
  return [...numeros]
}

/** O que o celular assina com a chave dele ao responder. Uma sessão aberta em outro aparelho não aprova nada. */
export const assinarResposta = (chave: string, pedido: string, numero: number | null) =>
  createHmac('sha256', chave).update(`guard.${pedido}.${numero ?? 'recusar'}`).digest('base64url')

interface Opcoes {
  banco: Banco
  selo: Selo
  segredo: string
  segredoAnterior: string | null
  /** `null` enquanto o envio de e-mails não estiver configurado. */
  carteiro: Carteiro | null
  /** Avisam o celular de que há um login esperando. */
  campainha: Campainha | null
  despertador: Despertador | null
}

/** A verificação em duas etapas, depois do login: um código do e-mail ou de um aplicativo autenticador, ou o Kymera Guard. */
export class DuasEtapas {
  readonly #opcoes: Opcoes
  /** A primeira cifra. As outras só abrem. */
  readonly #cifras: ReturnType<typeof criarCifra>[]

  constructor(opcoes: Opcoes) {
    this.#opcoes = opcoes
    const { segredo, segredoAnterior } = opcoes
    this.#cifras = [segredo, ...(segredoAnterior ? [segredoAnterior] : [])].map((s) => criarCifra(s, 'duas-etapas'))
  }

  #ver(pessoa: string): Promise<Etapas> {
    return this.#opcoes.banco('ver_etapas', { p_eu: pessoa })
  }

  #resumirNumero(pessoa: string, numero: string): string {
    return createHmac('sha256', this.#opcoes.segredo).update(`etapa.${pessoa}.${numero}`).digest('base64url')
  }

  /** Envia um código novo. Devolve o motivo de não ter enviado, ou `null`. */
  async #enviar(pessoa: string, email: string, idioma: Idioma, uso: UsoDoCodigo): Promise<{ erro: string; situacao: string } | null> {
    const { banco, carteiro } = this.#opcoes
    if (!carteiro) return { erro: 'O envio de códigos por e-mail não está disponível agora.', situacao: 'desligado' }
    const numero = String(randomInt(1_000_000)).padStart(6, '0')
    const situacao = await banco('pedir_codigo_email', { p_email: email, p_resumo: this.#resumirNumero(pessoa, numero), p_pessoa: pessoa })
    const recusa = situacao === 'lotado' ? 'O Kymera chegou ao limite de e-mails de hoje. Tente amanhã.' : RECUSAS_EMAIL[situacao]
    if (recusa) return { erro: recusa, situacao }
    try {
      await carteiro(email, numero, idioma, uso)
      return null
    } catch (erro) {
      console.error('E-mail:', erro)
      return { erro: 'Não foi possível enviar o e-mail. Tente de novo em um minuto.', situacao: 'falhou' }
    }
  }

  /** Pergunta ao celular do Kymera Guard se é a pessoa que está entrando. */
  async #perguntar(pessoa: string, guard: string, aparelho: unknown): Promise<EtapaPendente> {
    const { banco, selo, segredo, campainha, despertador } = this.#opcoes
    const opcoes = sortearNumeros()
    const numero = opcoes[randomInt(opcoes.length)]!
    const de = aparelho === 'computador' || aparelho === 'celular' ? aparelho : null
    const pedido: string | null = await banco('pedir_entrada', { p_eu: pessoa, p_numero: numero, p_opcoes: opcoes, p_de: de })
    if (pedido) {
      await Promise.all([
        campainha?.tocar([{ canal: canalDaPessoa(segredo, pessoa), dados: { tipo: 'entrada' } }]).catch((erro) => console.error('Campainha:', erro)),
        acordarPessoa(banco, despertador, pessoa, 'entrada')
      ])
    }
    const bilhete = selo.criar('etapa', { pessoa, ...(pedido && { pedido }) }, VALIDADE)
    return { bilhete, meio: 'app', para: null, aviso: null, guard: { id: guard, numero: pedido ? numero : null } }
  }

  /** O que falta para entrar, ou `null` se o login já basta. Envia o código de quem usa o e-mail. */
  async pedir(pessoa: string, login: { provedor: NomeDoProvedor; identidade: Identidade }, idioma: Idioma, aparelho?: unknown): Promise<EtapaPendente | null> {
    const { meio, email, guard } = await this.#ver(pessoa)
    if (!meio) return null
    if (guard) return this.#perguntar(pessoa, guard, aparelho)
    const bilhete = this.#opcoes.selo.criar('etapa', { pessoa }, VALIDADE)
    if (meio === 'app') return { bilhete, meio, para: null, aviso: null }
    // Um segundo código no mesmo e-mail não provaria mais nada.
    if (login.provedor === 'email' && login.identidade.sujeito === email) return null
    const falha = await this.#enviar(pessoa, email!, idioma, 'etapa')
    return { bilhete, meio, para: esconder(email!), aviso: falha?.erro ?? null }
  }

  #abrirChave(pessoa: string, cifrada: string): string | null {
    for (const cifra of this.#cifras) {
      const chave = cifra.abrir(cifrada, pessoa)
      if (chave) return chave
    }
    return null
  }

  /** Confere o código digitado, que pode ser um dos códigos reserva. Devolve a recusa, ou `null` se ele estiver certo. */
  async #conferir(pessoa: string, digitado: unknown): Promise<{ erro: string; status: 400 | 429 } | null> {
    const { banco } = this.#opcoes
    const codigo = lerDigitado(digitado)
    const numerico = /^\d{6}$/.test(codigo)
    if (!numerico && codigo.length !== LETRAS_NA_RESERVA) return RECUSAS.errada!
    const { meio, chave: cifrada } = await this.#ver(pessoa)
    const chave = numerico && meio === 'app' ? this.#abrirChave(pessoa, cifrada!) : null
    const situacao: string = await banco('passar_etapa', {
      p_eu: pessoa,
      p_passo: chave && acharPasso(chave, codigo),
      p_resumo_email: numerico && meio === 'email' ? this.#resumirNumero(pessoa, codigo) : null,
      p_reserva: numerico ? null : resumirReserva(pessoa, codigo)
    })
    if (situacao !== 'certa') return RECUSAS[situacao]!
    // O servidor trocou de segredo. Sem isto, a chave se perderia com o antigo.
    if (chave && !this.#cifras[0]!.abrir(cifrada!, pessoa)) {
      await banco('recifrar_etapa', { p_eu: pessoa, p_antes: cifrada, p_chave: this.#cifras[0]!.fechar(chave, pessoa) })
    }
    return null
  }

  /** Rotas de quem passou pela primeira etapa e ainda não tem sessão. */
  rotasDeEntrada(criarSessao: (pessoa: string) => string) {
    const { banco, selo } = this.#opcoes
    const app = new Hono()

    app.post('/', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const { pessoa, pedido } = selo.ler('etapa', String(corpo?.bilhete ?? '')) ?? {}
      if (!pessoa) return c.json({ erro: VENCEU }, 400)
      // A pessoa recusou no celular, ou este pedido já foi usado ou venceu.
      if (pedido) {
        const situacao = await banco('conferir_entrada', { p_eu: pessoa, p_pedido: pedido, p_usar: false })
        if (situacao === 'recusado' || situacao === 'usado') return c.json({ erro: VENCEU }, 400)
      }
      const recusa = await this.#conferir(pessoa, corpo.codigo)
      if (recusa) return c.json({ erro: recusa.erro }, recusa.status)
      if (pedido) await banco('encerrar_entrada', { p_eu: pessoa, p_pedido: pedido })
      return c.json({ token: criarSessao(pessoa) })
    })

    /** O aplicativo pergunta de tempos em tempos se o celular já respondeu. Aprovado, recebe a sessão. */
    app.post('/guard', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const { pessoa, pedido } = selo.ler('etapa', String(corpo?.bilhete ?? '')) ?? {}
      if (!pessoa || !pedido) return c.json({ situacao: 'venceu' })
      const situacao = await banco('conferir_entrada', { p_eu: pessoa, p_pedido: pedido, p_usar: true })
      if (situacao === 'aprovado') return c.json({ token: criarSessao(pessoa) })
      return c.json({ situacao: situacao === 'usado' ? 'venceu' : situacao })
    })

    /** Envia outro código por e-mail. */
    app.post('/codigo', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const pessoa = selo.ler('etapa', String(corpo?.bilhete ?? ''))?.pessoa
      const email = pessoa && (await this.#ver(pessoa)).email
      if (!pessoa || !email) return c.json({ erro: VENCEU }, 400)
      const falha = await this.#enviar(pessoa, email, idiomaDe(c), 'etapa')
      return falha ? c.json({ erro: falha.erro }, 429) : c.json({ ok: true })
    })

    return app
  }

  /** Rotas para ligar, mudar e desligar. Quem já a tem ligada precisa confirmar um código antes de mudar qualquer coisa. */
  rotas() {
    const { banco, selo } = this.#opcoes
    const app = new Hono<{ Variables: Variaveis }>()

    const confirmou = (pessoa: string, prova: unknown) => selo.ler('prova', String(prova ?? ''))?.pessoa === pessoa
    /** Se dá para ligar: ela está desligada, ou a pessoa confirmou a atual. */
    const podeLigar = async (pessoa: string, prova: unknown) => confirmou(pessoa, prova) || !(await this.#ver(pessoa)).meio
    const sortearReservas = (pessoa: string) => {
      const codigos = Array.from({ length: QUANTAS_RESERVAS }, () => sortearCodigo(LETRAS_NA_RESERVA))
      return { reservas: codigos.map((r) => r.match(/.{4}/g)!.join('-')), p_reservas: codigos.map((r) => resumirReserva(pessoa, r)) }
    }

    app.get('/', async (c) => {
      const { meio, email, reservas, dono, guard, aparelho } = await this.#ver((await c.get('conta')()).id)
      return c.json({
        meio, para: email && esconder(email), reservas, dono, email: this.#opcoes.carteiro !== null,
        guard: guard && { id: guard, aparelho }
      })
    })

    /** Os logins que esperam a resposta do celular. `hora` acerta o relógio dele, de que o código depende. */
    app.get('/pedidos', async (c) => {
      const { id } = await c.get('conta')()
      const { guard } = await this.#ver(id)
      return c.json({ guard, pedidos: guard ? await banco('ver_pedidos_de_entrada', { p_eu: id }) : [], hora: Date.now() })
    })

    app.post('/pedidos/:pedido', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const { id } = await c.get('conta')()
      const pedido = c.req.param('pedido').toLowerCase()
      const numero: unknown = corpo?.numero ?? null
      if (!UUID.test(pedido) || (numero !== null && !(Number.isInteger(numero) && Number(numero) >= 10 && Number(numero) <= 99))) {
        return c.json({ erro: PEDIDO_VENCEU }, 400)
      }
      const { guard, chave: cifrada } = await this.#ver(id)
      const chave = guard && this.#abrirChave(id, cifrada!)
      const esperada = chave && Buffer.from(assinarResposta(chave, pedido, numero as number | null))
      const recebida = Buffer.from(String(corpo?.assinatura ?? ''))
      if (!esperada || recebida.length !== esperada.length || !timingSafeEqual(recebida, esperada)) {
        return c.json({ erro: 'O Kymera Guard não está neste celular.' }, 403)
      }
      const situacao = await banco('responder_entrada', { p_eu: id, p_pedido: pedido, p_numero: numero })
      return situacao ? c.json({ situacao }) : c.json({ erro: PEDIDO_VENCEU }, 409)
    })

    /** Envia um código ao e-mail que já está ligado, para confirmar uma mudança. */
    app.post('/codigo', async (c) => {
      const { id } = await c.get('conta')()
      const { email } = await this.#ver(id)
      if (!email) return c.json({ erro: 'A verificação por e-mail não está ligada.' }, 400)
      const falha = await this.#enviar(id, email, idiomaDe(c), 'ajuste')
      return falha ? c.json({ erro: falha.erro }, 429) : c.json({ ok: true })
    })

    /** Troca um código certo por uma prova, que vale por 10 minutos para mudar a verificação. */
    app.post('/confirmar', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const { id } = await c.get('conta')()
      const recusa = await this.#conferir(id, corpo?.codigo)
      return recusa ? c.json({ erro: recusa.erro }, recusa.status) : c.json({ prova: selo.criar('prova', { pessoa: id }, VALIDADE) })
    })

    /** Envia um código ao e-mail que a pessoa quer usar. */
    app.post('/email', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const email = lerEmail(corpo?.email)
      if (!email) return c.json({ erro: 'Confira o e-mail digitado.' }, 400)
      const { id } = await c.get('conta')()
      if (!(await podeLigar(id, corpo.prova))) return c.json({ erro: JA_LIGADA }, 403)
      const falha = await this.#enviar(id, email, idiomaDe(c), 'ajuste')
      return falha ? c.json({ erro: falha.erro }, 429) : c.json({ ok: true })
    })

    app.post('/email/ligar', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const email = lerEmail(corpo?.email)
      const { id } = await c.get('conta')()
      if (!(await podeLigar(id, corpo?.prova))) return c.json({ erro: JA_LIGADA }, 403)
      const numero = lerDigitado(corpo?.codigo)
      const certo =
        email !== null && /^\d{6}$/.test(numero) &&
        (await banco('conferir_codigo_email', { p_email: email, p_resumo: this.#resumirNumero(id, numero) }))
      if (!certo) return c.json({ erro: ERRADO }, 400)
      const { reservas, p_reservas } = sortearReservas(id)
      const p_trocar = confirmou(id, corpo.prova)
      const ligada = await banco('ligar_etapas', { p_eu: id, p_meio: 'email', p_email: email, p_chave: null, p_passo: 0, p_reservas, p_trocar })
      return ligada ? c.json({ reservas }) : c.json({ erro: JA_LIGADA }, 403)
    })

    /** Sorteia a chave do aplicativo autenticador. Ela só vale depois de a pessoa digitar um código certo. */
    app.post('/app', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const { id, nome } = await c.get('conta')()
      if (!(await podeLigar(id, corpo?.prova))) return c.json({ erro: JA_LIGADA }, 403)
      const chave = sortearChave()
      // A própria pessoa vê a chave na tela, então o pedido não precisa escondê-la.
      const guard = randomUUID()
      const pedido = selo.criar('autenticador', { pessoa: id, chave, guard }, 2 * VALIDADE)
      return c.json({ chave, endereco: enderecoDoAutenticador(chave, nome), pedido, guard, hora: Date.now() })
    })

    /** Com `aparelho`, a chave é do Kymera Guard desse celular. */
    app.post('/app/ligar', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const { id } = await c.get('conta')()
      if (!(await podeLigar(id, corpo?.prova))) return c.json({ erro: JA_LIGADA }, 403)
      const pedido = selo.ler('autenticador', String(corpo?.pedido ?? ''))
      if (pedido?.pessoa !== id) return c.json({ erro: 'O QR Code venceu. Comece de novo.' }, 400)
      const codigo = lerDigitado(corpo.codigo)
      const passo = /^\d{6}$/.test(codigo) ? acharPasso(pedido.chave!, codigo) : null
      if (passo === null) return c.json({ erro: 'Código errado. Confira se a hora do celular está certa e digite o código que aparece agora.' }, 400)
      const { reservas, p_reservas } = sortearReservas(id)
      const p_trocar = confirmou(id, corpo.prova)
      const p_chave = this.#cifras[0]!.fechar(pedido.chave!, id)
      const p_aparelho = typeof corpo.aparelho === 'string' ? limpar(corpo.aparelho, LETRAS_NO_APARELHO) || 'Android' : null
      const p_guard = p_aparelho && pedido.guard!
      const ligada = await banco('ligar_etapas', { p_eu: id, p_meio: 'app', p_email: null, p_chave, p_passo: passo, p_reservas, p_trocar, p_guard, p_aparelho })
      return ligada ? c.json({ reservas }) : c.json({ erro: JA_LIGADA }, 403)
    })

    /** Troca todos os códigos reserva. */
    app.post('/reservas', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const { id } = await c.get('conta')()
      if (!confirmou(id, corpo?.prova)) return c.json({ erro: JA_LIGADA }, 403)
      const { reservas, p_reservas } = sortearReservas(id)
      const trocadas = await banco('trocar_reservas', { p_eu: id, p_reservas })
      return trocadas ? c.json({ reservas }) : c.json({ erro: 'A verificação em duas etapas está desligada.' }, 400)
    })

    app.post('/desligar', async (c) => {
      const corpo: any = await c.req.json().catch(() => null)
      const { id } = await c.get('conta')()
      if (!confirmou(id, corpo?.prova)) return c.json({ erro: JA_LIGADA }, 403)
      await banco('desligar_etapas', { p_eu: id })
      return c.json({ ok: true })
    })

    return app
  }
}
