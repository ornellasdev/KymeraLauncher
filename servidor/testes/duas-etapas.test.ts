import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { criarCarteiro } from '../supabase/functions/kymera/email.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { acharPasso, codigoDoPasso, passoDe } from '../supabase/functions/kymera/totp.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const NOVO = 'segredo-novo-de-teste-com-mais-de-32-letras'
const VERIFICADOR = 'v'.repeat(43)
const DESAFIO = createHash('sha256').update(VERIFICADOR).digest('base64url')

let enviados: { email: string; numero: string; uso: string | undefined }[] = []
let emailFora = false
const criar = (segredo = SEGREDO, segredoAnterior: string | null = null) =>
  criarServidor({
    chaveSteam: 'x', segredo, segredoAnterior, enderecoPublico: 'https://k.e/api', banco,
    carteiro: async (email, numero, _, uso) => {
      if (emailFora) throw new Error('fora do ar')
      enviados.push({ email, numero, uso })
    }
  })
let app = criar()
let assinante = new Selo(SEGREDO)

async function pedir(metodo: string, caminho: string, corpo?: unknown, token?: string) {
  const resposta = await app.request(`/kymera${caminho}`, {
    method: metodo,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    ...(corpo !== undefined && { body: JSON.stringify(corpo) })
  })
  return { status: resposta.status, corpo: (await resposta.json()) as any }
}
/** A primeira etapa, como o servidor a entrega depois do provedor. */
const entrar = (provedor: string, sujeito: string) =>
  pedir('POST', '/sessao', { codigo: assinante.criar('codigo', { provedor, sujeito, desafio: DESAFIO }, 60), verificador: VERIFICADOR })
const ajustar = (token: string, caminho: string, corpo: object = {}) => pedir('POST', `/eu/duas-etapas${caminho}`, corpo, token)
const situacao = async (token: string) => (await pedir('GET', '/eu/duas-etapas', undefined, token)).corpo
const etapa = (bilhete: string, codigo: unknown) => pedir('POST', '/sessao/etapa', { bilhete, codigo })
const ultimo = () => enviados.at(-1)!.numero
const outro = (numero: string) => String((Number(numero) + 1) % 1_000_000).padStart(6, '0')
const passarTempo = (tempo: string) => pg.exec(`update public.codigos_email set enviado_em = enviado_em - interval '${tempo}' where true`)
/** O código que o autenticador mostra agora, ou daqui a um passo. */
const doApp = (chave: string, mais = 0) => codigoDoPasso(chave, passoDe(Date.now()) + mais)

async function ligarEmail(token: string, email = 'ana@exemplo.com', prova?: string): Promise<string[]> {
  assert.equal((await ajustar(token, '/email', { email, prova })).status, 200)
  const { status, corpo } = await ajustar(token, '/email/ligar', { email, codigo: ultimo(), prova })
  assert.equal(status, 200)
  await passarTempo('2 minutes')
  return corpo.reservas
}
async function ligarApp(token: string, prova?: string): Promise<{ chave: string; reservas: string[] }> {
  const { chave, pedido } = (await ajustar(token, '/app', { prova })).corpo
  const { status, corpo } = await ajustar(token, '/app/ligar', { pedido, codigo: doApp(chave, -1), prova })
  assert.equal(status, 200)
  return { chave, reservas: corpo.reservas }
}

before(() => montarBanco())
after(() => pg.close())
beforeEach(async () => {
  await limparBanco()
  enviados = []
  emailFora = false
  app = criar()
  assinante = new Selo(SEGREDO)
})

describe('código do autenticador', () => {
  it('segue os exemplos da RFC 6238', () => {
    const chave = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
    const exemplos: [number, string][] = [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [20000000000, '353130']]
    for (const [segundos, codigo] of exemplos) assert.equal(codigoDoPasso(chave, passoDe(segundos * 1000)), codigo)
    assert.equal(acharPasso(chave, '287082', 59_000 + 30_000), 1)
    assert.equal(acharPasso(chave, '287082', 59_000 + 60_000), null)
  })
})

describe('entrar em duas etapas', () => {
  it('por e-mail: a Steam sozinha não entra mais', async () => {
    const { token } = (await entrar('google', 'g1')).corpo
    assert.deepEqual(await situacao(token), { meio: null, para: null, reservas: 0, dono: false, email: true, guard: null })
    assert.equal((await ligarEmail(token)).length, 8)
    assert.deepEqual(await situacao(token), { meio: 'email', para: 'a•••@exemplo.com', reservas: 8, dono: false, email: true, guard: null })

    const { status, corpo } = await entrar('google', 'g1')
    assert.equal(status, 403)
    assert.equal(corpo.token, undefined)
    assert.match(corpo.erro, /Atualize o Kymera/)
    assert.deepEqual([corpo.etapa.meio, corpo.etapa.para, corpo.etapa.aviso], ['email', 'a•••@exemplo.com', null])
    assert.deepEqual(enviados.map((e) => e.uso), ['ajuste', 'etapa'])
    // O bilhete não é uma sessão, nem uma prova.
    assert.equal((await pedir('GET', '/eu/perfil', undefined, corpo.etapa.bilhete)).status, 401)
    assert.equal((await etapa(corpo.etapa.bilhete, outro(ultimo()))).status, 400)
    const certa = await etapa(corpo.etapa.bilhete, ultimo())
    assert.equal((await pedir('GET', '/eu/perfil', undefined, certa.corpo.token)).status, 200)
    assert.equal((await etapa(corpo.etapa.bilhete, ultimo())).status, 400)
  })

  it('não pede outro código no mesmo e-mail por onde a pessoa entrou', async () => {
    const { token } = (await entrar('email', 'ana@exemplo.com')).corpo
    await ligarEmail(token)
    assert.equal((await entrar('email', 'ana@exemplo.com')).status, 200)
    const prova = await provar(token)
    await ligarEmail(token, 'outro@exemplo.com', prova)
    assert.equal((await entrar('email', 'ana@exemplo.com')).status, 403)
  })

  const provar = async (token: string) => {
    assert.equal((await ajustar(token, '/codigo')).status, 200)
    const { prova } = (await ajustar(token, '/confirmar', { codigo: ultimo() })).corpo
    await passarTempo('2 minutes')
    return prova as string
  }

  it('com o aplicativo: cada código vale uma vez, e o e-mail de entrar também precisa dele', async () => {
    const { token } = (await entrar('email', 'ana@exemplo.com')).corpo
    const { chave } = await ligarApp(token)
    const { rows } = await pg.query('select * from public.duas_etapas')
    assert.ok(!JSON.stringify(rows).includes(chave))

    const { bilhete, meio, para } = (await entrar('email', 'ana@exemplo.com')).corpo.etapa
    assert.deepEqual([meio, para], ['app', null])
    // O código usado para ligar já foi gasto.
    assert.equal((await etapa(bilhete, doApp(chave, -1))).status, 400)
    const codigo = doApp(chave)
    assert.equal((await etapa(bilhete, `${codigo.slice(0, 3)} ${codigo.slice(3)}`)).status, 200)
    assert.equal((await etapa(bilhete, codigo)).status, 400)
    assert.equal((await pedir('POST', '/sessao/etapa/codigo', { bilhete })).status, 400)
  })

  it('para depois de 5 erros, mesmo com o código certo, e volta em 15 minutos', async () => {
    const { token } = (await entrar('google', 'g1')).corpo
    const { chave, reservas } = await ligarApp(token)
    const { bilhete } = (await entrar('google', 'g1')).corpo.etapa
    for (let i = 0; i < 5; i++) assert.equal((await etapa(bilhete, 'ABCD-EFGH-JKLM')).status, 400)
    const novo = (await entrar('google', 'g1')).corpo.etapa.bilhete
    for (const codigo of [doApp(chave), reservas[0]]) assert.equal((await etapa(novo, codigo)).status, 429)
    await pg.exec(`update public.duas_etapas set tentativas_desde = now() - interval '16 minutes' where true`)
    assert.equal((await etapa(novo, doApp(chave))).status, 200)
  })

  it('um código reserva vale uma vez, e só na conta dele', async () => {
    const ana = (await entrar('google', 'g1')).corpo.token
    const bia = (await entrar('google', 'g2')).corpo.token
    const { reservas } = await ligarApp(ana)
    await ligarApp(bia)
    const daBia = (await entrar('google', 'g2')).corpo.etapa.bilhete
    assert.equal((await etapa(daBia, reservas[0])).status, 400)
    const { bilhete } = (await entrar('google', 'g1')).corpo.etapa
    assert.equal((await etapa(bilhete, reservas[0]!.toLowerCase())).status, 200)
    assert.equal((await etapa(bilhete, reservas[0])).status, 400)
    assert.equal((await situacao(ana)).reservas, 7)
  })

  it('quando o e-mail não sai, avisa e aceita um código reserva', async (t) => {
    t.mock.method(console, 'error', () => {})
    const { token } = (await entrar('google', 'g1')).corpo
    const reservas = await ligarEmail(token)
    emailFora = true
    const { bilhete, aviso } = (await entrar('google', 'g1')).corpo.etapa
    assert.match(aviso, /Não foi possível enviar/)
    assert.equal((await pedir('POST', '/sessao/etapa/codigo', { bilhete })).status, 429)
    assert.equal((await etapa(bilhete, reservas[0])).status, 200)
  })

  it('recusa bilhetes falsos, vencidos ou de outro uso', async () => {
    const { token } = (await entrar('google', 'g1')).corpo
    const { id } = (await pedir('GET', '/eu/perfil', undefined, token)).corpo
    const { chave } = await ligarApp(token)
    const vencido = assinante.criar('etapa', { pessoa: id }, 60, Date.now() - 61_000)
    for (const bilhete of [vencido, assinante.criar('prova', { pessoa: id }, 60), token, '', null]) {
      const { status, corpo } = await pedir('POST', '/sessao/etapa', { bilhete, codigo: doApp(chave) })
      assert.deepEqual([status, corpo.erro], [400, 'O login venceu. Tente de novo.'])
    }
  })
})

describe('mudar a verificação', () => {
  it('só com um código da atual: uma sessão roubada não desliga nem troca', async () => {
    const { token } = (await entrar('google', 'g1')).corpo
    const { chave } = await ligarApp(token)
    const bia = (await entrar('google', 'g2')).corpo.token
    const biaApp = await ligarApp(bia)
    const daBia = (await ajustar(bia, '/confirmar', { codigo: doApp(biaApp.chave) })).corpo.prova
    for (const prova of [undefined, 'x', token, daBia]) {
      for (const caminho of ['/desligar', '/reservas', '/app', '/app/ligar', '/email/ligar']) {
        assert.equal((await ajustar(token, caminho, { prova })).status, 403, caminho)
      }
      assert.equal((await ajustar(token, '/email', { prova, email: 'x@exemplo.com' })).status, 403)
    }
    assert.equal(enviados.length, 0)

    assert.equal((await ajustar(token, '/confirmar', { codigo: '12345' })).status, 400)
    const { prova } = (await ajustar(token, '/confirmar', { codigo: doApp(chave) })).corpo
    const { reservas } = (await ajustar(token, '/reservas', { prova })).corpo
    assert.equal(new Set(reservas).size, 8)
    await ligarEmail(token, 'ana@exemplo.com', prova)
    assert.equal((await situacao(token)).meio, 'email')
    assert.equal((await ajustar(token, '/desligar', { prova })).status, 200)
    assert.equal((await situacao(token)).meio, null)
    assert.equal((await entrar('google', 'g1')).status, 200)
  })

  it('só liga depois de um código certo, da mesma pessoa', async () => {
    const ana = (await entrar('google', 'g1')).corpo.token
    const bia = (await entrar('google', 'g2')).corpo.token
    const { chave, endereco, pedido } = (await ajustar(ana, '/app')).corpo
    assert.match(endereco, new RegExp(`^otpauth://totp/Kymera%3A.+secret=${chave}&issuer=Kymera$`))
    assert.equal((await ajustar(bia, '/app/ligar', { pedido, codigo: doApp(chave) })).status, 400)
    assert.equal((await ajustar(ana, '/app/ligar', { pedido, codigo: 'abc' })).status, 400)
    await ajustar(ana, '/email', { email: 'ana@exemplo.com' })
    assert.equal((await ajustar(bia, '/email/ligar', { email: 'ana@exemplo.com', codigo: ultimo() })).status, 400)
    // O código da segunda etapa não serve para entrar por e-mail.
    assert.equal((await pedir('POST', '/email/conferir', { email: 'ana@exemplo.com', numero: ultimo(), desafio: DESAFIO })).status, 400)
    assert.deepEqual([(await situacao(ana)).meio, (await situacao(bia)).meio], [null, null])
  })

  it('uma conta não gasta os e-mails do dia', async () => {
    const { token } = (await entrar('google', 'g1')).corpo
    for (let i = 0; i < 5; i++) assert.equal((await ajustar(token, '/email', { email: `a${i}@exemplo.com` })).status, 200)
    assert.equal((await ajustar(token, '/email', { email: 'a6@exemplo.com' })).status, 429)
    assert.equal((await pedir('POST', '/email', { email: 'bia@exemplo.com' })).status, 200)
  })

  it('juntar contas não passa por cima da verificação da outra', async () => {
    const ana = (await entrar('google', 'g1')).corpo.token
    const { chave } = await ligarApp(ana)
    const intrusa = (await entrar('email', 'x@exemplo.com')).corpo.token
    const codigo = assinante.criar('codigo', { provedor: 'google', sujeito: 'g1', desafio: DESAFIO }, 60)
    for (const juntar of [false, true]) {
      const { status, corpo } = await pedir('POST', '/eu/logins', { codigo, verificador: VERIFICADOR, juntar }, intrusa)
      assert.deepEqual([status, corpo.juntar], [409, undefined])
      assert.match(corpo.erro, /duas etapas/)
    }
    const { prova } = (await ajustar(ana, '/confirmar', { codigo: doApp(chave) })).corpo
    await ajustar(ana, '/desligar', { prova })
    assert.equal((await pedir('POST', '/eu/logins', { codigo, verificador: VERIFICADOR, juntar: true }, intrusa)).status, 200)
  })

  it('continua valendo depois de o servidor trocar de segredo, e some com a conta', async () => {
    const { token } = (await entrar('google', 'g1')).corpo
    const { chave } = await ligarApp(token)
    assinante = new Selo(NOVO)
    app = criar(NOVO, SEGREDO)
    assert.equal((await etapa((await entrar('google', 'g1')).corpo.etapa.bilhete, doApp(chave))).status, 200)
    // Já foi cifrada de novo, então o segredo antigo pode sair.
    app = criar(NOVO)
    assert.equal((await etapa((await entrar('google', 'g1')).corpo.etapa.bilhete, doApp(chave, 1))).status, 200)

    const nova = (await entrar('google', 'g2')).corpo.token
    await ligarApp(nova)
    await pedir('DELETE', '/eu', undefined, nova)
    for (const tabela of ['duas_etapas', 'codigos_reserva']) {
      const { rows } = await pg.query<{ n: number }>(`select count(distinct pessoa)::int as n from public.${tabela}`)
      assert.equal(rows[0]!.n, 1, tabela)
    }
  })

  it('diz se a pessoa é dona de um servidor', async () => {
    const { token } = (await entrar('google', 'g1')).corpo
    await pedir('POST', '/eu/servidores', { nome: 'Nosso', simbolo: 'raio', cor: 'azul' }, token)
    assert.equal((await situacao(token)).dono, true)
  })
})

it('o e-mail da segunda etapa avisa que alguém entrou com a outra conta', async () => {
  const corpos: any[] = []
  const carteiro = criarCarteiro('chave', 'K <k@k.e>', (async (_: string, { body }: RequestInit) => {
    corpos.push(JSON.parse(String(body)))
    return Response.json({})
  }) as typeof fetch)
  await carteiro('a@b.com', '123456', 'pt', 'etapa')
  await carteiro('a@b.com', '123456', 'en', 'ajuste')
  assert.match(corpos[0].text, /troque a senha/)
  assert.match(corpos[1].text, /change two-step verification/)
})
