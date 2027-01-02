import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { criarAssinatura } from '../supabase/functions/kymera/assinatura.ts'
// @ts-ignore O site não tem tipos.
import worker from '../../site/worker.js'
import { criarTriagem, SemIA, type ParaTriar, type Triado } from '../supabase/functions/kymera/triagem.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const VERIFICADOR = 'v'.repeat(43)
const DESAFIO = createHash('sha256').update(VERIFICADOR).digest('base64url')

/** O que a IA recebeu, e o que ela responde. */
let lidos: ParaTriar[] = []
let ia: (relato: ParaTriar) => Triado | Promise<Triado>
let trabalhos: Promise<void>[] = []
/** Espera a IA acabar de ler o que chegou. */
const esperar = async () => {
  while (trabalhos.length) await trabalhos.pop()
}

const criar = (comIA: boolean) =>
  criarServidor({
    chaveSteam: 'x',
    segredo: SEGREDO,
    enderecoPublico: 'https://kymera.exemplo/api',
    banco,
    triagem: comIA
      ? async (relato) => {
          lidos.push(relato)
          return ia(relato)
        }
      : null,
    depois: (trabalho) => void trabalhos.push(trabalho),
    buscar: (async () => Response.json({ response: { players: [{ personaname: 'Alguém', avatarfull: 'https://a/a.jpg' }] } })) as typeof fetch
  })
const app = criar(true)

const noPainel = (sql: string) => pg.exec(`reset role; ${sql}; set role service_role`)
async function pessoa(n: number) {
  const codigo = new Selo(SEGREDO).criar('codigo', { provedor: 'steam', sujeito: `7656119797261140${n}`, desafio: DESAFIO }, 60)
  const pedir = async (servidor: typeof app, token: string, method: string, caminho: string, corpo?: unknown) => {
    const resposta = await servidor.request(`/kymera${caminho}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      ...(corpo !== undefined && { body: JSON.stringify(corpo) })
    })
    return { status: resposta.status, corpo: (await resposta.json()) as any }
  }
  const { token } = (await pedir(app, '', 'POST', '/sessao', { codigo, verificador: VERIFICADOR })).corpo
  const eu = (method: string, caminho: string, corpo?: unknown, servidor = app) => pedir(servidor, token, method, `/eu${caminho}`, corpo)
  const relatar = async (texto: string, mais: object = {}) => {
    const resposta = await eu('POST', '/relatos', { tela: 'saves', texto, versao: '0.57.0', sistema: 'Linux', ...mais })
    await esperar()
    return resposta
  }
  return { eu, relatar, id: (await eu('GET', '/perfil')).corpo.id as string }
}

describe('relatos de bugs', () => {
  let ana: Awaited<ReturnType<typeof pessoa>>, bia: typeof ana, caio: typeof ana
  const abertos = async (mais = '') => (await ana.eu('GET', `/admin/bugs${mais}`)).corpo.problemas as any[]

  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    await limparBanco()
    await noPainel('alter sequence public.relatos_numero_seq restart')
    ana = await pessoa(1)
    bia = await pessoa(2)
    caio = await pessoa(3)
    await noPainel(`update public.pessoas set administra = true where id = '${ana.id}'`)
    lidos = []
    trabalhos = []
    // Repete o problema aberto que tem a mesma primeira palavra. A criticidade vem entre parênteses.
    ia = ({ texto, outros }) => ({
      titulo: texto.split(' ')[0]!,
      criticidade: /\((\w+)\)/.exec(texto)?.[1] ?? 'media',
      igualA: outros.find((o) => o.titulo === texto.split(' ')[0])?.numero ?? null
    })
  })

  it('guarda o relato, e a administração vê tudo dele', async () => {
    assert.deepEqual(await bia.relatar('Save sumiu (critica)'), { status: 200, corpo: { numero: 1 } })
    const { corpo } = await ana.eu('GET', '/admin/bugs')
    assert.equal(corpo.ia, true)
    assert.equal(corpo.total, 1)
    const { ultimo: _, ...problema } = corpo.problemas[0]
    assert.deepEqual(problema, {
      numero: 1, titulo: 'Save', texto: 'Save sumiu (critica)', tela: 'saves', situacao: 'novo', criticidade: 'critica', prioridade: 'urgente', relatos: 1, analise: 'pronta'
    })
    const [relato] = (await ana.eu('GET', '/admin/bugs/1/relatos')).corpo.relatos
    assert.equal(relato.versao, '0.57.0')
    assert.equal(relato.sistema, 'Linux')
    assert.deepEqual(relato.de, { id: bia.id, nome: 'Alguém' })
    assert.equal((await ana.eu('GET', '/admin/resumo')).corpo.bugs, 1)
  })

  it('não diz à IA de quem é o relato', async () => {
    await bia.relatar('Save sumiu')
    assert.deepEqual(Object.keys(lidos[0]!).sort(), ['numero', 'outros', 'tela', 'texto', 'vez'])
  })

  it('junta os iguais, e a prioridade sobe com a quantidade', async () => {
    await bia.relatar('Menu torto (baixa)')
    await bia.relatar('Som falha (media)')
    assert.deepEqual((await abertos()).map((p) => [p.titulo, p.relatos, p.prioridade]), [['Som', 1, 'media'], ['Menu', 1, 'baixa']])
    for (const quem of [ana, bia, caio]) await quem.relatar(`Menu torto de novo ${quem.id} (baixa)`)
    assert.deepEqual((await abertos()).map((p) => [p.titulo, p.relatos, p.prioridade]), [['Menu', 4, 'alta'], ['Som', 1, 'media']])
    assert.equal((await ana.eu('GET', '/admin/bugs/1/relatos')).corpo.relatos.length, 4)
    assert.equal((await ana.eu('GET', '/admin/bugs/3/relatos')).status, 404)
  })

  it('um relato igual sobe a criticidade e nunca desce, e a escolhida pela administração fica', async () => {
    await bia.relatar('Som falha (media)')
    await bia.relatar('Som falha muito (alta)')
    await bia.relatar('Som falha pouco (baixa)')
    assert.equal((await abertos())[0].criticidade, 'alta')
    await ana.eu('PUT', '/admin/bugs/1/situacao', { situacao: 'confirmado', criticidade: 'baixa' })
    await bia.relatar('Som acabou (critica)')
    const [som] = await abertos()
    assert.deepEqual([som.criticidade, som.situacao, som.relatos], ['baixa', 'confirmado', 4])
  })

  it('mudar só a situação não prende a criticidade', async () => {
    await bia.relatar('Som falha (media)')
    await ana.eu('PUT', '/admin/bugs/1/situacao', { situacao: 'confirmado' })
    await bia.relatar('Som acabou (critica)')
    assert.equal((await abertos())[0].criticidade, 'critica')
  })

  it('corrigido sai da lista com os iguais, e um relato novo abre outro problema', async () => {
    await bia.relatar('Som falha')
    await caio.relatar('Som falha também')
    assert.equal((await ana.eu('PUT', '/admin/bugs/1/situacao', { situacao: 'corrigido' })).status, 200)
    assert.deepEqual(await abertos(), [])
    assert.deepEqual((await abertos('?fechados=1')).map((p) => p.relatos), [2])
    await bia.relatar('Som voltou a falhar')
    assert.deepEqual((await abertos()).map((p) => p.numero), [3])
    // Reaberto, ele volta com os iguais.
    await ana.eu('PUT', '/admin/bugs/1/situacao', { situacao: 'novo' })
    assert.deepEqual((await abertos()).map((p) => [p.numero, p.relatos]), [[1, 2], [3, 1]])
  })

  it('a administração separa e junta à mão', async () => {
    await bia.relatar('Som falha')
    await bia.relatar('Som baixo')
    assert.equal((await ana.eu('DELETE', '/admin/bugs/2/igual')).status, 200)
    assert.equal((await abertos()).length, 2)
    assert.equal((await ana.eu('DELETE', '/admin/bugs/2/igual')).status, 404)
    await bia.relatar('Menu torto')
    assert.equal((await ana.eu('PUT', '/admin/bugs/2/igual', { com: 3 })).status, 200)
    assert.equal((await ana.eu('PUT', '/admin/bugs/3/igual', { com: 1 })).status, 200)
    assert.deepEqual((await abertos()).map((p) => [p.numero, p.relatos]), [[1, 3]])
    for (const com of [1, 2, 99, 'x', null]) assert.equal((await ana.eu('PUT', '/admin/bugs/1/igual', { com })).status, 409)
  })

  it('filtra pela criticidade e recusa o que não conhece', async () => {
    await bia.relatar('Som falha (alta)')
    await bia.relatar('Menu torto (baixa)')
    assert.deepEqual((await abertos('?criticidade=baixa')).map((p) => p.titulo), ['Menu'])
    assert.equal((await ana.eu('PUT', '/admin/bugs/1/situacao', { situacao: 'x' })).status, 400)
    assert.equal((await ana.eu('PUT', '/admin/bugs/1/situacao', { situacao: 'novo', criticidade: 'x' })).status, 400)
    assert.equal((await ana.eu('PUT', '/admin/bugs/99/situacao', { situacao: 'novo' })).status, 404)
    assert.equal((await ana.eu('GET', '/admin/bugs/x/relatos')).status, 404)
  })

  it('recusa vazio, não repete o mesmo texto e para em 10 por dia', async () => {
    assert.equal((await bia.relatar('  ')).status, 400)
    assert.equal((await bia.relatar('Caso 1', { tela: 'inventada' })).corpo.numero, 1)
    assert.equal((await abertos())[0].tela, 'outra')
    await bia.relatar('Igual')
    assert.equal((await bia.relatar('Igual')).corpo.numero, 2)
    for (let i = 3; i <= 10; i++) assert.equal((await bia.relatar(`Caso ${i}`)).status, 200)
    assert.equal((await bia.relatar('Caso 11')).status, 400)
    assert.equal((await caio.relatar('Caso 11')).status, 200)
  })

  it('sem IA, o relato chega do mesmo jeito', async () => {
    const semIA = criar(false)
    assert.equal((await bia.eu('POST', '/relatos', { tela: 'saves', texto: 'Som' }, semIA)).status, 200)
    await esperar()
    const { corpo } = await ana.eu('GET', '/admin/bugs', undefined, semIA)
    assert.equal(corpo.ia, false)
    assert.deepEqual([corpo.problemas[0].analise, corpo.problemas[0].criticidade, corpo.problemas[0].prioridade], ['esperando', null, null])
  })

  it('sem cota, espera sem gastar a tentativa; com erro do relato, desiste na terceira', async () => {
    const passarTempo = () => noPainel(`update public.relatos set analise_desde = analise_desde - interval '11 minutes'`)
    ia = () => Promise.reject(new SemIA('cota'))
    await bia.relatar('Som falha')
    for (let i = 0; i < 4; i++) {
      await passarTempo()
      await abertos()
      await esperar()
    }
    assert.equal(lidos.length, 5)
    assert.equal((await abertos())[0].analise, 'esperando')
    ia = () => Promise.reject(new Error('formato'))
    for (let i = 0; i < 4; i++) {
      await passarTempo()
      await abertos()
      await esperar()
    }
    assert.equal(lidos.length, 8)
    assert.equal((await abertos())[0].analise, 'falhou')
    ia = () => ({ titulo: 'Som', criticidade: 'alta', igualA: null })
    assert.equal((await ana.eu('POST', '/admin/bugs/1/analise')).status, 200)
    await esperar()
    assert.equal((await abertos())[0].analise, 'pronta')
    assert.equal((await ana.eu('POST', '/admin/bugs/1/analise')).status, 404)
  })

  it('a IA lê um relato por vez, e a resposta atrasada não vale', async () => {
    await bia.eu('POST', '/relatos', { tela: 'saves', texto: 'Som' }, criar(false))
    await bia.eu('POST', '/relatos', { tela: 'saves', texto: 'Menu' }, criar(false))
    const primeiro = await banco('pegar_relato', {})
    assert.equal(primeiro.numero, 1)
    assert.equal(await banco('pegar_relato', {}), null)
    await noPainel(`update public.relatos set analise_desde = now() - interval '11 minutes' where numero = 1`)
    assert.equal((await banco('pegar_relato', {})).numero, 1)
    const guardar = { p_numero: 1, p_vez: primeiro.vez, p_titulo: 'Velho', p_criticidade: 'alta', p_igual_a: null }
    assert.equal(await banco('guardar_analise', guardar), null)
  })

  it('para no limite do dia', async () => {
    await bia.relatar('Som falha')
    await noPainel('update public.relatos set tentativas = 150')
    await bia.relatar('Menu torto')
    assert.equal(lidos.length, 1)
  })

  it('o relato fica sem nome quando a conta é apagada, e os fechados saem depois de 180 dias', async () => {
    await bia.relatar('Som falha')
    await banco('apagar_pessoa', { p_eu: bia.id })
    assert.equal((await ana.eu('GET', '/admin/bugs/1/relatos')).corpo.relatos[0].de, null)
    await ana.eu('PUT', '/admin/bugs/1/situacao', { situacao: 'descartado' })
    await noPainel(`update public.relatos set fechado_em = now() - interval '181 days'`)
    assert.deepEqual(await abertos('?fechados=1'), [])
    assert.equal((await pg.query('select 1 from public.relatos')).rows.length, 0)
  })
})

describe('triagem no Cloudflare', () => {
  const relato = { tela: 'saves', texto: 'Sumiu', outros: [{ numero: 7, tela: 'saves', titulo: 'Save some', texto: 'x' }] }
  const responder = (content: unknown, status = 200) => {
    const pedidos: { url: string; init: RequestInit }[] = []
    const buscar = (async (url: string, init: RequestInit) => {
      pedidos.push({ url, init })
      return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }] }, { status })
    }) as unknown as typeof fetch
    return { pedidos, triagem: criarTriagem('https://kymera.exemplo/ia', criarAssinatura(SEGREDO, 'ia'), buscar) }
  }

  it('lê a resposta', async () => {
    const { pedidos, triagem } = responder({ igualA: 7, titulo: 'Save some', criticidade: 'critica' })
    assert.deepEqual(await triagem(relato), { igualA: 7, titulo: 'Save some', criticidade: 'critica' })
    assert.equal(pedidos[0]!.url, 'https://kymera.exemplo/ia')
  })

  it('ignora um número inventado e recusa o que foge do formato', async () => {
    assert.equal((await responder({ igualA: 99, titulo: 'A', criticidade: 'alta' }).triagem(relato)).igualA, null)
    await assert.rejects(responder({ igualA: null, titulo: 'A', criticidade: 'enorme' }).triagem(relato), (e) => !(e instanceof SemIA))
    await assert.rejects(responder({}, 400).triagem(relato), (e) => !(e instanceof SemIA))
  })

  it('separa a falta de cota do erro do relato', async () => {
    for (const status of [401, 403, 429, 500]) await assert.rejects(responder({}, status).triagem(relato), SemIA)
    const cair = criarTriagem('https://kymera.exemplo/ia', criarAssinatura(SEGREDO, 'ia'), (() => Promise.reject(new Error('rede'))) as typeof fetch)
    await assert.rejects(cair(relato), SemIA)
  })

  it('só chega à IA pelo Worker do site com a assinatura deste servidor', async (t) => {
    t.mock.method(console, 'error', () => {})
    const assinatura = criarAssinatura(SEGREDO, 'ia')
    const servidor = criarServidor({ chaveSteam: 'x', segredo: SEGREDO, enderecoPublico: 'https://kymera.exemplo/api', banco, chaveDaIA: assinatura.publica })
    t.mock.method(globalThis, 'fetch', async (url: string) => servidor.request(url.replace(/^.*\/v1/, '')))
    let usos = 0
    let falha: Error | null = null
    const AI = {
      run: async (modelo: string, { messages }: { messages: { content: string }[] }) => {
        usos++
        if (falha) throw falha
        assert.match(modelo, /^@cf\//)
        assert.equal(JSON.parse(messages[1]!.content).relatoNovo.texto, 'Sumiu')
        return { choices: [{ message: { content: JSON.stringify({ igualA: 7, titulo: 'Save some', criticidade: 'critica' }) } }] }
      }
    }
    const pedidos: Request[] = []
    const peloWorker = (async (url: string, init: RequestInit) => {
      const pedido = new Request(url, init)
      pedidos.push(pedido.clone())
      return worker.fetch(pedido, { AI })
    }) as unknown as typeof fetch
    const triar = (quem = assinatura) => criarTriagem('https://kymera.exemplo/ia', quem, peloWorker)(relato)

    assert.deepEqual(await triar(), { igualA: 7, titulo: 'Save some', criticidade: 'critica' })
    await assert.rejects(triar(criarAssinatura('outro segredo', 'ia')), SemIA)
    const { headers } = pedidos[0]!
    const mandar = async (body: string, mais: Record<string, string> = {}) =>
      (await worker.fetch(new Request('https://kymera.exemplo/ia', { method: 'POST', body, headers: { ...Object.fromEntries(headers), ...mais } }), { AI })).status
    const corpo = await pedidos[0]!.clone().text()
    assert.equal(await mandar(corpo.replace('Sumiu', 'Outro')), 403)
    assert.equal(await mandar(corpo, { 'Kymera-Hora': String(Date.now() - 10 * 60_000) }), 403)
    assert.equal(await mandar(corpo, { 'Kymera-Assinatura': '' }), 403)
    assert.equal(await mandar('x'.repeat(200_001)), 413)
    assert.equal(usos, 1)

    falha = new Error('3036: You have used up your daily free allocation')
    await assert.rejects(triar(), SemIA)
    falha = new Error('5006: Error: required properties')
    await assert.rejects(triar(), (e) => !(e instanceof SemIA))
  })
})
