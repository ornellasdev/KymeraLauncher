import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const app = criarServidor({ chaveSteam: 'x', segredo: SEGREDO, enderecoPublico: 'https://k.e/api', banco })
const pessoas: Record<string, string> = {}

async function pedir(metodo: string, caminho: string, quem = 'ana', corpo?: unknown) {
  const resposta = await app.request(`/kymera/eu${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${new Selo(SEGREDO).criar('sessao', { pessoa: pessoas[quem]! }, 60)}` },
    ...(corpo !== undefined && { body: JSON.stringify(corpo) })
  })
  return { status: resposta.status, corpo: (await resposta.json()) as any }
}
const FAROL = { jogo: 'Farol', appId: '100', situacao: 'jogando', texto: 'Comecei hoje.', spoiler: false, dia: '2026-12-01' }
const registrar = (mais: object = {}, quem = 'ana') => pedir('POST', '/backlog', quem, { ...FAROL, ...mais })
const meu = async (busca = '', quem = 'ana') => (await pedir('GET', `/backlog${busca}`, quem)).corpo
const deAna = async (quem: string) => (await pedir('GET', `/amigos/${pessoas.ana}/backlog`, quem)).corpo
const VAZIO = { total: 0, quantos: {}, registros: [] }
const dono = async (sql: string) => {
  await pg.exec('reset role')
  await pg.exec(sql)
  await pg.exec('set role service_role')
}

before(() => montarBanco())
after(() => pg.close())
beforeEach(async () => {
  await limparBanco()
  for (const [quem, provedor] of [['ana', 'google'], ['bia', 'email'], ['caio', 'epic']] as const) {
    pessoas[quem] = await banco('entrar', {
      p_provedor: provedor, p_sujeito: quem, p_rotulo: null, p_nome: quem, p_avatar: null, p_codigo: quem.padEnd(8, 'A').toUpperCase()
    })
  }
  // A Bia é amiga da Ana. O Caio só pediu.
  await dono(`insert into public.amizades (de, para, aceita_em) values ('${pessoas.bia}', '${pessoas.ana}', now()), ('${pessoas.caio}', '${pessoas.ana}', null)`)
})

describe('Backlog', () => {
  it('guarda várias páginas do mesmo jogo, e a mais nova diz a situação dele', async () => {
    assert.deepEqual(await meu(), VAZIO)
    // Registrado depois, mas de um dia mais antigo.
    await registrar({ situacao: 'zerei', texto: 'Que final!', dia: '2026-12-10', spoiler: true })
    await registrar()
    await registrar({ jogo: 'Vila', appId: null, situacao: 'quero', texto: '', dia: '2026-12-05' })
    await registrar({ jogo: 'VILA', appId: null, situacao: 'jogando', texto: '', dia: '2026-12-06' })
    const tudo = await meu()
    assert.deepEqual([tudo.total, tudo.quantos], [4, { zerei: 1, jogando: 1 }])
    assert.deepEqual(tudo.registros.map((r: any) => `${r.dia} ${r.jogo} ${r.situacao}`), [
      '2026-12-10 Farol zerei', '2026-12-06 VILA jogando', '2026-12-05 Vila quero', '2026-12-01 Farol jogando'
    ])
    const { id, ...primeiro } = tudo.registros[0]
    assert.deepEqual(primeiro, { ...FAROL, situacao: 'zerei', texto: 'Que final!', dia: '2026-12-10', spoiler: true })
    assert.equal(typeof id, 'number')
    // O filtro é pela situação de agora: a Vila não está mais na lista de quero jogar.
    assert.deepEqual((await meu('?situacao=quero')).registros, [])
    assert.deepEqual((await meu('?situacao=jogando')).registros.map((r: any) => r.jogo), ['VILA'])
  })

  it('muda e apaga só o que é da própria pessoa', async () => {
    await registrar()
    const { id } = (await meu()).registros[0]
    for (const metodo of ['PUT', 'DELETE']) assert.equal((await pedir(metodo, `/backlog/${id}`, 'bia', FAROL)).status, 404)
    assert.equal((await pedir('PUT', `/backlog/${id}`, 'ana', { ...FAROL, situacao: 'larguei' })).status, 200)
    assert.deepEqual((await meu()).quantos, { larguei: 1 })
    assert.equal((await pedir('DELETE', `/backlog/${id}`)).status, 200)
    assert.equal((await pedir('DELETE', `/backlog/${id}`)).status, 404)
    assert.deepEqual(await meu(), VAZIO)
    for (const caminho of ['/backlog', '/backlog/x', '/backlog/0']) assert.equal((await pedir('PUT', caminho, 'ana', FAROL)).status, 404)
    assert.equal((await pedir('POST', '/backlog/5', 'ana', FAROL)).status, 404)
  })

  it('entrega 20 por vez', async () => {
    for (let i = 1; i <= 22; i++) await registrar({ jogo: `Jogo ${i}`, appId: null })
    const [a, b] = [await meu(), await meu('?pular=20')]
    assert.deepEqual([a.total, a.registros.length, b.registros.map((r: any) => r.jogo)], [22, 20, ['Jogo 2', 'Jogo 1']])
  })

  it('recusa o que não serve', async () => {
    const amanha = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
    for (const ruim of [{ jogo: ' ' }, { situacao: 'outra' }, { dia: '2026-02-30' }, { dia: amanha }, { dia: '1969-12-31' }, { dia: 5 }]) {
      assert.equal((await registrar(ruim)).status, 400, JSON.stringify(ruim))
    }
    assert.equal((await pedir('POST', '/backlog', 'ana', null)).status, 400)
    await registrar({ appId: '../x', texto: 'a'.repeat(3000), jogo: 'b'.repeat(300) })
    const [r] = (await meu()).registros
    assert.deepEqual([r.appId, r.texto.length, r.jogo.length], [null, 2000, 120])
    await dono(`insert into public.backlog (pessoa, jogo, situacao, dia) select '${pessoas.ana}', 'x', 'quero', '2020-01-01' from generate_series(1, 4999)`)
    assert.match((await registrar()).corpo.erro, /limite/)
  })

  it('só mostra a amigos aceitos, e nunca o que está escondido', async () => {
    await registrar()
    assert.equal((await deAna('bia')).total, 1)
    assert.deepEqual(await deAna('caio'), VAZIO)
    assert.equal((await pedir('GET', '/amigos/nada/backlog')).status, 404)
    assert.equal((await app.request(`/kymera/eu/amigos/${pessoas.ana}/backlog`)).status, 401)
    assert.equal((await pedir('PUT', '/resumo/escondidas', 'ana', { escondidas: ['backlog'] })).status, 200)
    assert.deepEqual(await deAna('bia'), VAZIO)
    assert.equal((await meu()).total, 1)
    await pedir('PUT', '/resumo/escondidas', 'ana', { escondidas: [] })
    await dono(`update public.pessoas set suspensa_em = now() where id = '${pessoas.ana}'`)
    assert.deepEqual(await deAna('bia'), VAZIO)
    await dono(`update public.pessoas set suspensa_em = null where id = '${pessoas.ana}'`)
    await pedir('PUT', `/bloqueios/${pessoas.bia}`)
    assert.deepEqual(await deAna('bia'), VAZIO)
  })

  it('leva uma denúncia de quem lê, e remover apaga só o registro', async () => {
    await registrar({ texto: 'ofensa' })
    await registrar({ texto: 'normal' })
    const alvo = String((await meu()).registros[1].id)
    const denunciar = (quem: string) => pedir('POST', '/denuncias', quem, { tipo: 'backlog', alvo, motivo: 'odio', texto: '' })
    assert.match((await denunciar('caio')).corpo.erro, /não existe mais/)
    assert.match((await denunciar('ana')).corpo.erro, /é seu/)
    assert.equal((await denunciar('bia')).status, 200)
    await dono(`update public.pessoas set administra = true where id = '${pessoas.caio}'`)
    const [d] = (await pedir('GET', '/admin/denuncias', 'caio')).corpo.denuncias
    assert.deepEqual([d.tipo, d.copia.texto, d.copia.registro], ['backlog', 'ofensa', 'Farol'])
    assert.equal((await pedir('PUT', `/admin/denuncias/${d.id}/decisao`, 'caio', { decisao: 'remover', explicacao: 'Ofensa.' })).status, 200)
    assert.deepEqual((await meu()).registros.map((r: any) => r.texto), ['normal'])
  })

  it('junta os backlogs de duas contas e some com a conta', async () => {
    await registrar()
    await registrar({ jogo: 'Vila' }, 'caio')
    await banco('ligar_login', { p_eu: pessoas.ana, p_provedor: 'epic', p_sujeito: 'caio', p_rotulo: null, p_juntar: true })
    assert.equal((await meu()).total, 2)
    await pedir('DELETE', '')
    await pg.exec('reset role')
    assert.deepEqual((await pg.query('select count(*)::int as n from public.backlog')).rows, [{ n: 0 }])
  })
})
