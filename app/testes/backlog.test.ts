import { describe, expect, it } from 'vitest'
import type { RegistroNovo } from '../src/compartilhado/api'
import { Backlog } from '../src/main/backlog'

const montar = (dados: unknown, ok = true) => {
  const pedidos: unknown[][] = []
  const backlog = new Backlog({
    pedir: async (...pedido: unknown[]) => {
      pedidos.push(pedido)
      return (ok ? { ok, dados } : { ok, erro: 'Não deu.' }) as any
    },
    imagens: (appId) => ({ capa: `capa/${appId}` })
  })
  return { backlog, pedidos }
}
const registro: RegistroNovo = { jogo: 'Farol', appId: '100', situacao: 'zerei', texto: 'Fim.', spoiler: false, dia: '2026-12-10' }

describe('backlog', () => {
  it('põe a capa nos jogos da loja e pede o filtro ao servidor', async () => {
    const { backlog, pedidos } = montar({ total: 2, quantos: { zerei: 1 }, registros: [{ ...registro, id: 1 }, { ...registro, id: 2, appId: null }] })
    expect(await backlog.ver(null, null, 0)).toEqual({
      ok: true,
      backlog: { total: 2, quantos: { zerei: 1 }, registros: [{ ...registro, id: 1, capa: 'capa/100' }, { ...registro, id: 2, appId: null, capa: null }] }
    })
    await backlog.ver('b/1', 'zerei', 20)
    expect(pedidos).toEqual([['GET', '/backlog?pular=0'], ['GET', '/amigos/b%2F1/backlog?pular=20&situacao=zerei']])
  })

  it('cria sem id, muda com id e repassa o erro', async () => {
    const { backlog, pedidos } = montar({})
    expect(await backlog.escrever(null, registro)).toEqual({ ok: true })
    await backlog.escrever(7, registro)
    await backlog.apagar(7)
    expect(pedidos).toEqual([['POST', '/backlog', registro], ['PUT', '/backlog/7', registro], ['DELETE', '/backlog/7']])
    expect(await montar(null, false).backlog.apagar(7)).toEqual({ ok: false, erro: 'Não deu.' })
  })
})
