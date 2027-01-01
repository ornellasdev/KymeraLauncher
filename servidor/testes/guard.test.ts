import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import type { Despertador } from '../supabase/functions/kymera/despertador.ts'
import { assinarResposta } from '../supabase/functions/kymera/duas-etapas.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { codigoDoPasso, passoDe } from '../supabase/functions/kymera/totp.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const VERIFICADOR = 'v'.repeat(43)
const DESAFIO = createHash('sha256').update(VERIFICADOR).digest('base64url')
const assinante = new Selo(SEGREDO)

let acordados: string[] = []
let tocados: unknown[] = []
const app = criarServidor({
  chaveSteam: 'x', segredo: SEGREDO, enderecoPublico: 'https://k.e/api', banco,
  campainha: { endereco: 'wss://x', chave: 'x', tocar: async (avisos) => void tocados.push(...avisos.map((a) => a.dados)) },
  despertador: { aplicativo: {} as Despertador['aplicativo'], acordar: async (fid, tipo) => Boolean(acordados.push(`${fid} ${tipo}`)) }
})

async function pedir(metodo: string, caminho: string, corpo?: unknown, token?: string) {
  const resposta = await app.request(`/kymera${caminho}`, {
    method: metodo,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    ...(corpo !== undefined && { body: JSON.stringify(corpo) })
  })
  return { status: resposta.status, corpo: (await resposta.json()) as any }
}
const entrar = (sujeito: string, aparelho?: unknown) =>
  pedir('POST', '/sessao', { codigo: assinante.criar('codigo', { provedor: 'google', sujeito, desafio: DESAFIO }, 60), verificador: VERIFICADOR, aparelho })
const doApp = (chave: string, mais = 0) => codigoDoPasso(chave, passoDe(Date.now()) + mais)
const esperar = async (bilhete: string) => (await pedir('POST', '/sessao/etapa/guard', { bilhete })).corpo
const pendentes = async (token: string) => (await pedir('GET', '/eu/duas-etapas/pedidos', undefined, token)).corpo
const responder = (token: string, pedido: string, numero: number | null, chave: string) =>
  pedir('POST', `/eu/duas-etapas/pedidos/${pedido}`, { numero, assinatura: assinarResposta(chave, pedido, numero) }, token)

async function ligar(sujeito = 'g1') {
  const { token } = (await entrar(sujeito)).corpo
  await pedir('PUT', '/eu/aparelho', { fid: `celular-de-${sujeito}` }, token)
  const { chave, pedido, guard, hora } = (await pedir('POST', '/eu/duas-etapas/app', {}, token)).corpo
  assert.ok(Math.abs(hora - Date.now()) < 5000)
  const { status, corpo } = await pedir('POST', '/eu/duas-etapas/app/ligar', { pedido, codigo: doApp(chave, -1), aparelho: ' Galaxy\nS24 ' }, token)
  assert.equal(status, 200)
  return { token: token as string, chave: chave as string, guard: guard as string, reservas: corpo.reservas as string[] }
}

before(() => montarBanco())
after(() => pg.close())
beforeEach(async () => {
  await limparBanco()
  acordados = []
  tocados = []
})

describe('Kymera Guard', () => {
  it('avisa o celular e só entra depois de a pessoa tocar no número certo', async () => {
    const { token, chave, guard } = await ligar()
    assert.deepEqual((await pedir('GET', '/eu/duas-etapas', undefined, token)).corpo.guard, { id: guard, aparelho: 'GalaxyS24' })

    const { status, corpo } = await entrar('g1', 'computador')
    assert.equal(status, 403)
    // As versões antigas pedem o código, como em qualquer autenticador.
    assert.equal(corpo.etapa.meio, 'app')
    const { bilhete, guard: { id, numero } } = corpo.etapa
    assert.equal(id, guard)
    assert.deepEqual([acordados, tocados], [['celular-de-g1 entrada'], [{ tipo: 'entrada' }]])
    assert.deepEqual(await esperar(bilhete), { situacao: 'esperando' })

    const { pedidos } = await pendentes(token)
    assert.equal(pedidos.length, 1)
    assert.deepEqual([pedidos[0].de, pedidos[0].opcoes.length, new Set(pedidos[0].opcoes).size], ['computador', 3, 3])
    assert.ok(pedidos[0].opcoes.includes(numero))
    assert.equal(pedidos[0].numero, undefined)

    assert.deepEqual((await responder(token, pedidos[0].id, numero, chave)).corpo, { situacao: 'aprovado' })
    const { token: novo } = await esperar(bilhete)
    assert.equal((await pedir('GET', '/eu/perfil', undefined, novo)).status, 200)
    // A aprovação vale uma vez, e o bilhete já usado não aceita nem um código reserva.
    assert.deepEqual(await esperar(bilhete), { situacao: 'venceu' })
    assert.equal((await pedir('POST', '/sessao/etapa', { bilhete, codigo: doApp(chave, 1) })).status, 400)
    assert.equal((await responder(token, pedidos[0].id, numero, chave)).status, 409)
    assert.deepEqual((await pendentes(token)).pedidos, [])
  })

  it('recusar, ou tocar no número errado, barra o login até com o código certo', async () => {
    const { token, chave } = await ligar()
    for (const recusar of [true, false]) {
      const { bilhete, guard } = (await entrar('g1')).corpo.etapa
      const [pedido] = (await pendentes(token)).pedidos
      const errado = pedido.opcoes.find((n: number) => n !== guard.numero)
      assert.deepEqual((await responder(token, pedido.id, recusar ? null : errado, chave)).corpo, { situacao: 'recusado' })
      assert.deepEqual(await esperar(bilhete), { situacao: 'recusado' })
      assert.equal((await pedir('POST', '/sessao/etapa', { bilhete, codigo: doApp(chave) })).status, 400)
    }
  })

  it('uma sessão aberta em outro aparelho não aprova sem a chave, nem a de outra pessoa', async () => {
    const ana = await ligar()
    const bia = await ligar('g2')
    const { bilhete, guard } = (await entrar('g1')).corpo.etapa
    const [pedido] = (await pendentes(ana.token)).pedidos
    assert.equal((await responder(ana.token, pedido.id, guard.numero, bia.chave)).status, 403)
    assert.equal((await pedir('POST', `/eu/duas-etapas/pedidos/${pedido.id}`, { numero: guard.numero }, ana.token)).status, 403)
    // A assinatura de uma recusa não serve para aprovar.
    const assinatura = assinarResposta(ana.chave, pedido.id, null)
    assert.equal((await pedir('POST', `/eu/duas-etapas/pedidos/${pedido.id}`, { numero: guard.numero, assinatura }, ana.token)).status, 403)
    assert.equal((await responder(bia.token, pedido.id, guard.numero, bia.chave)).status, 409)
    for (const numero of ['12', 9, 100, 10.5]) assert.equal((await responder(ana.token, pedido.id, numero as number, ana.chave)).status, 400)
    assert.deepEqual(await esperar(bilhete), { situacao: 'esperando' })
  })

  it('também entra com o código do celular ou um reserva, e o celular para de perguntar', async () => {
    const { token, chave, reservas } = await ligar()
    for (const codigo of [doApp(chave), reservas[0]]) {
      const { bilhete } = (await entrar('g1')).corpo.etapa
      assert.equal((await pedir('POST', '/sessao/etapa', { bilhete, codigo })).status, 200)
      assert.equal((await pedir('POST', '/sessao/etapa', { bilhete, codigo: reservas[1] })).status, 400)
      assert.deepEqual((await pendentes(token)).pedidos, [])
      assert.deepEqual(await esperar(bilhete), { situacao: 'venceu' })
    }
  })

  it('usa Android como nome do aparelho quando o celular manda o nome em branco', async () => {
    const { token } = (await entrar('g3')).corpo
    const { chave, pedido, guard } = (await pedir('POST', '/eu/duas-etapas/app', {}, token)).corpo
    assert.equal((await pedir('POST', '/eu/duas-etapas/app/ligar', { pedido, codigo: doApp(chave), aparelho: '   \n ' }, token)).status, 200)
    assert.deepEqual((await pedir('GET', '/eu/duas-etapas', undefined, token)).corpo.guard, { id: guard, aparelho: 'Android' })
  })

  it('o pedido vence em 10 minutos, e muitos seguidos deixam só o código', async () => {
    const { token, chave } = await ligar()
    const { bilhete, guard } = (await entrar('g1', 'geladeira')).corpo.etapa
    const [pedido] = (await pendentes(token)).pedidos
    assert.equal(pedido.de, null)
    for (let i = 0; i < 4; i++) await entrar('g1')
    acordados = []
    const sexto = (await entrar('g1')).corpo.etapa
    assert.equal(sexto.guard.numero, null)
    assert.deepEqual(acordados, [])
    assert.deepEqual(await esperar(sexto.bilhete), { situacao: 'venceu' })
    assert.equal((await pedir('POST', '/sessao/etapa', { bilhete: sexto.bilhete, codigo: doApp(chave) })).status, 200)

    await pg.exec(`update public.pedidos_de_entrada set criado_em = criado_em - interval '11 minutes' where true`)
    assert.deepEqual((await pendentes(token)).pedidos, [])
    assert.equal((await responder(token, pedido.id, guard.numero, chave)).status, 409)
    assert.deepEqual(await esperar(bilhete), { situacao: 'venceu' })
    assert.notEqual((await entrar('g1')).corpo.etapa.guard.numero, null)
  })

  it('trocar de celular tira o antigo, e desligar volta ao login simples', async () => {
    const antigo = await ligar()
    const { bilhete } = (await entrar('g1')).corpo.etapa
    const { prova } = (await pedir('POST', '/eu/duas-etapas/confirmar', { codigo: antigo.reservas[0] }, antigo.token)).corpo
    const { chave, pedido, guard } = (await pedir('POST', '/eu/duas-etapas/app', { prova }, antigo.token)).corpo
    await pedir('POST', '/eu/duas-etapas/app/ligar', { prova, pedido, codigo: doApp(chave), aparelho: 'Outro' }, antigo.token)
    assert.equal((await pendentes(antigo.token)).guard, guard)
    // O login que esperava o celular antigo não vale mais.
    assert.deepEqual(await esperar(bilhete), { situacao: 'venceu' })
    await pedir('POST', '/eu/duas-etapas/desligar', { prova }, antigo.token)
    assert.deepEqual((await pendentes(antigo.token)).guard, null)
    assert.equal((await entrar('g1')).status, 200)
  })
})
