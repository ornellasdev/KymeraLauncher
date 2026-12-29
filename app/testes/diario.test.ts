import { describe, expect, it } from 'vitest'
import type { RegistroNovo } from '../src/compartilhado/api'
import { Diario } from '../src/main/diario'

const montar = (dados: unknown, ok = true) => {
  const pedidos: unknown[][] = []
  const diario = new Diario({
    pedir: async (...pedido: unknown[]) => {
      pedidos.push(pedido)
      return (ok ? { ok, dados } : { ok, erro: 'Não deu.' }) as any
    },
    imagens: (appId) => ({ capa: `capa/${appId}` })
  })
  return { diario, pedidos }
}
const registro: RegistroNovo = { jogo: 'Farol', appId: '100', situacao: 'zerei', texto: 'Fim.', spoiler: false, dia: '2026-12-10' }

describe('diário', () => {
  it('põe a capa nos jogos da loja e pede o filtro ao servidor', async () => {
    const { diario, pedidos } = montar({ total: 2, quantos: { zerei: 1 }, registros: [{ ...registro, id: 1 }, { ...registro, id: 2, appId: null }] })
    expect(await diario.ver(null, null, 0)).toEqual({
      ok: true,
      diario: { total: 2, quantos: { zerei: 1 }, registros: [{ ...registro, id: 1, capa: 'capa/100' }, { ...registro, id: 2, appId: null, capa: null }] }
    })
    await diario.ver('b/1', 'zerei', 20)
    expect(pedidos).toEqual([['GET', '/diario?pular=0'], ['GET', '/amigos/b%2F1/diario?pular=20&situacao=zerei']])
  })

  it('cria sem id, muda com id e repassa o erro', async () => {
    const { diario, pedidos } = montar({})
    expect(await diario.escrever(null, registro)).toEqual({ ok: true })
    await diario.escrever(7, registro)
    await diario.apagar(7)
    expect(pedidos).toEqual([['POST', '/diario', registro], ['PUT', '/diario/7', registro], ['DELETE', '/diario/7']])
    expect(await montar(null, false).diario.apagar(7)).toEqual({ ok: false, erro: 'Não deu.' })
  })
})
