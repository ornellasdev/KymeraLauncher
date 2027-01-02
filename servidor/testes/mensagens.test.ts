import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { before, beforeEach, describe, it } from 'node:test'
import type { Aviso } from '../supabase/functions/kymera/conversas.ts'
import type { Despertador } from '../supabase/functions/kymera/despertador.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const ENVIAR = 2 ** 12
const MENCIONAR_TODOS = 2 ** 21
const CRIAR_ENQUETES = 2 ** 22

let toques: Aviso[] = []
let acordados: string[] = []
const app = criarServidor({
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  buscar: (async (entrada: string | URL) => {
    const id = new URL(entrada).searchParams.get('steamids')!
    return Response.json({ response: { players: [{ personaname: `Pessoa ${id.at(-1)}`, avatarfull: 'https://a/a.jpg' }] } })
  }) as typeof fetch,
  campainha: { endereco: 'wss://b', chave: 'publica', tocar: async (avisos) => void toques.push(...avisos) },
  despertador: { aplicativo: {} as Despertador['aplicativo'], acordar: async (fid, tipo) => Boolean(acordados.push(`${fid} ${tipo}`)) }
})

function entrar(steamId: string) {
  const token = new Selo(SEGREDO).criar('sessao', { steamId }, 60)
  const pedir = async (method: string, caminho: string, corpo?: unknown) => {
    const resposta = await app.request(`/kymera/eu${caminho}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
      ...(corpo !== undefined && { body: JSON.stringify(corpo) })
    })
    return { status: resposta.status, corpo: (await resposta.json()) as any }
  }
  const dizer = async (canal: number, texto: string, mais = {}) =>
    (await pedir('POST', `/canais/${canal}/mensagens`, { texto, chave: randomUUID(), ...mais })).corpo
  const ler = async (canal: number) => (await pedir('GET', `/canais/${canal}/mensagens`)).corpo.mensagens as any[]
  return {
    pedir,
    dizer,
    ler,
    achar: async (canal: number, id: number) => (await ler(canal)).find((m) => m.id === id),
    id: async () => (await pedir('GET', '/perfil')).corpo.id as string,
    canal: async (id: number) => (await pedir('GET', '/servidores')).corpo.servidores[0].canais.find((c: any) => c.id === id)
  }
}
const sql = (texto: string) => pg.exec(`reset role; ${texto}; set role service_role`)

describe('mensagens', () => {
  const [ana, bia, caio] = ['1', '2', '3'].map((n) => entrar(`7656119797261140${n}`)) as [ReturnType<typeof entrar>, ReturnType<typeof entrar>, ReturnType<typeof entrar>]
  let servidor = ''
  let geral = 0
  let [idAna, idBia, idCaio] = ['', '', '']

  /** Muda o que todo mundo pode, a partir do que já podia. */
  const deTodos = async (mudar: (antes: number) => number) => {
    const { cargos } = (await ana.pedir('GET', `/servidores/${servidor}/cargos`)).corpo
    const { id, permissoes } = cargos.at(-1)
    const resposta = await ana.pedir('PUT', `/servidores/${servidor}/cargos/${id}`, { nome: 'todos', cor: null, permissoes: mudar(permissoes), separado: false })
    assert.equal(resposta.status, 200)
  }
  const criarCargo = async (nome: string, mencionavel: boolean, pessoas: string[]) => {
    const { id } = (await ana.pedir('POST', `/servidores/${servidor}/cargos`, { nome })).corpo
    await ana.pedir('PUT', `/servidores/${servidor}/cargos/${id}`, { nome, cor: '#e67e22', permissoes: 0, separado: false, mencionavel })
    for (const pessoa of pessoas) await ana.pedir('PUT', `/servidores/${servidor}/membros/${pessoa}/cargos`, { cargos: [id] })
    return id as number
  }
  const avisados = () => (toques.find((a) => a.dados.tipo === 'mensagem')?.dados.mencoes ?? []) as string[]

  before(() => montarBanco())
  beforeEach(async () => {
    await limparBanco()
    ;[idAna, idBia, idCaio] = await Promise.all([ana.id(), bia.id(), caio.id()])
    servidor = (await ana.pedir('POST', '/servidores', { nome: 'Farol', simbolo: 'gato', cor: 'roxo' })).corpo.id
    const { convite } = (await ana.pedir('POST', `/servidores/${servidor}/convite`)).corpo
    await bia.pedir('POST', '/convites', { convite })
    await caio.pedir('POST', '/convites', { convite })
    geral = (await ana.pedir('GET', '/servidores')).corpo.servidores[0].canais[0].id
    toques = []
    acordados = []
  })

  it('edita a própria mensagem, e só ela', async () => {
    const { id } = await ana.dizer(geral, 'farol as 21h')
    toques = []
    assert.equal((await ana.pedir('PUT', `/canais/${geral}/mensagens/${id}`, { texto: ' Farol às 21h ' })).status, 200)
    assert.deepEqual(toques.map((a) => a.dados), [{ servidor, tipo: 'mudou', canal: geral }])
    const mudada = await bia.achar(geral, id)
    assert.equal(mudada.texto, 'Farol às 21h')
    assert.ok(mudada.editadaEm)
    assert.equal((await bia.pedir('PUT', `/canais/${geral}/mensagens/${id}`, { texto: 'outra' })).status, 400)
    assert.equal((await ana.pedir('PUT', `/canais/${geral}/mensagens/${id}`, { texto: '  ' })).corpo.erro, 'A mensagem precisa ter de 1 a 2000 letras.')
    await ana.pedir('PUT', `/canais/${geral}/mensagens/${id}`, { texto: 'Farol às 21h' })
    assert.equal((await bia.achar(geral, id)).editadaEm, mudada.editadaEm)
  })

  it('de castigo ou sem poder enviar, também não edita', async () => {
    const { id } = await bia.dizer(geral, 'oi')
    await ana.pedir('PUT', `/servidores/${servidor}/membros/${idBia}/castigo`, { minutos: 10 })
    assert.match((await bia.pedir('PUT', `/canais/${geral}/mensagens/${id}`, { texto: 'x' })).corpo.erro, /castigo/)
    await ana.pedir('PUT', `/servidores/${servidor}/membros/${idBia}/castigo`, { minutos: 0 })
    await deTodos((p) => p - ENVIAR)
    assert.match((await bia.pedir('PUT', `/canais/${geral}/mensagens/${id}`, { texto: 'x' })).corpo.erro, /permissão/)
  })

  it('responde e chama quem foi respondido, a não ser que a pessoa não queira', async () => {
    const { id } = await ana.dizer(geral, 'quem vai?')
    toques = []
    const sim = await bia.dizer(geral, 'eu!', { resposta: id })
    assert.deepEqual(avisados(), [idAna])
    const lida = await ana.achar(geral, sim.id)
    assert.deepEqual([lida.resposta.id, lida.resposta.texto, lida.resposta.minha, lida.resposta.autor.id, lida.mencionado], [id, 'quem vai?', true, idAna, true])
    assert.equal((await ana.canal(geral)).mencoes, 1)
    toques = []
    const calada = await caio.dizer(geral, 'eu também', { resposta: id, avisar: false })
    assert.deepEqual(avisados(), [])
    assert.equal((await ana.achar(geral, calada.id)).mencionado, undefined)
    await ana.pedir('DELETE', `/canais/${geral}/mensagens/${id}`)
    assert.deepEqual((await ana.achar(geral, sim.id)).resposta, { id })
    assert.match((await bia.dizer(geral, 'x', { resposta: id })).erro, /não existe/)
  })

  it('não responde a uma mensagem de outro canal nem mostra o que a pessoa não pode ler', async () => {
    const outro = (await ana.pedir('POST', `/servidores/${servidor}/canais`, { nome: 'outro', tipo: 'texto' })).corpo.id
    const { id } = await ana.dizer(outro, 'aqui')
    assert.match((await ana.dizer(geral, 'x', { resposta: id })).erro, /não existe/)
    const antiga = await ana.dizer(geral, 'segredo de antes')
    await deTodos((p) => p - 2 ** 17)
    const davi = entrar('76561197972611404')
    const { convite } = (await ana.pedir('GET', `/servidores/${servidor}/convite`)).corpo
    await davi.pedir('POST', '/convites', { convite })
    const nova = await ana.dizer(geral, 'de novo', { resposta: antiga.id })
    assert.deepEqual((await davi.achar(geral, nova.id)).resposta, { id: antiga.id })
  })

  it('menciona pessoas e cargos, com os nomes, e conta até a pessoa ler', async () => {
    const livre = await criarCargo('Faroleiros', true, [idCaio])
    await banco('registrar_aparelho', { p_eu: idBia, p_fid: 'celular-da-bia' })
    await ana.pedir('PUT', `/servidores/${servidor}/membros/${idBia}/apelido`, { apelido: 'Bibi' })
    toques = []
    const { id } = await ana.dizer(geral, `<@${idBia}> e <@&${livre}>, hoje? <@${randomUUID()}>`)
    assert.deepEqual(avisados().sort(), [idBia, idCaio].sort())
    assert.deepEqual(acordados, ['celular-da-bia mencao'])
    const lida = await bia.achar(geral, id)
    assert.deepEqual(lida.citados, { pessoas: { [idBia]: 'Bibi' }, cargos: { [livre]: { nome: 'Faroleiros', cor: '#e67e22' } } })
    assert.equal(lida.mencionado, true)
    assert.equal((await ana.achar(geral, id)).mencionado, undefined)
    const [mencao] = (await bia.pedir('GET', '/mencoes')).corpo.mencoes
    assert.deepEqual([mencao.texto, mencao.nome, mencao.nomeDoCanal, mencao.nomeDoServidor], ['@Bibi e @Faroleiros, hoje? @?', 'Pessoa 1', 'geral', 'Farol'])
    await bia.pedir('PUT', `/canais/${geral}/lida`, { ate: id })
    assert.equal((await bia.canal(geral)).mencoes, 0)
    assert.deepEqual((await bia.pedir('GET', '/mencoes')).corpo.mencoes, [])
    assert.equal((await caio.canal(geral)).mencoes, 1)
  })

  it('só chama todos, e os cargos fechados, quem tem a permissão', async () => {
    const fechado = await criarCargo('Fechado', false, [idCaio])
    await deTodos((p) => p - MENCIONAR_TODOS)
    toques = []
    const sem = await bia.dizer(geral, `@everyone @here <@&${fechado}>`)
    assert.deepEqual(avisados(), [])
    assert.equal((await ana.achar(geral, sem.id)).aTodos, undefined)
    toques = []
    const com = await ana.dizer(geral, 'Olá @everyone!')
    assert.deepEqual(avisados().sort(), [idBia, idCaio].sort())
    assert.equal((await bia.achar(geral, com.id)).aTodos, true)
    toques = []
    await ana.dizer(geral, 'mande para x@everyone.com')
    assert.deepEqual(avisados(), [])
    toques = []
    await sql(`update public.pessoas set visto_em = now(), celular_em = null where id = '${idBia}'; update public.pessoas set visto_em = null, celular_em = null where id = '${idCaio}'`)
    await ana.dizer(geral, '@here')
    assert.deepEqual(avisados(), [idBia])
  })

  it('não chama quem não vê o canal, quem bloqueou, nem acorda quem silenciou', async () => {
    await banco('registrar_aparelho', { p_eu: idBia, p_fid: 'celular-da-bia' })
    await bia.pedir('PUT', `/canais/${geral}/silenciado`, { silenciado: true })
    await caio.pedir('PUT', `/bloqueios/${idAna}`)
    toques = []
    await ana.dizer(geral, '@everyone')
    assert.deepEqual(avisados(), [idBia])
    assert.deepEqual(acordados, [])
    assert.deepEqual((await bia.pedir('GET', '/mencoes')).corpo.mencoes, [])
    await ana.pedir('PUT', `/canais/${geral}/permissoes`, { pessoa: idBia, permite: 0, nega: 2 })
    toques = []
    await ana.dizer(geral, `<@${idBia}>`)
    assert.deepEqual(avisados(), [])
  })

  it('ao editar, destaca quem entrou sem avisar, e mantém quem foi respondido', async () => {
    const { id: antes } = await bia.dizer(geral, 'oi')
    const { id } = await ana.dizer(geral, 'olá', { resposta: antes })
    toques = []
    acordados = []
    await ana.pedir('PUT', `/canais/${geral}/mensagens/${id}`, { texto: `olá <@${idCaio}>` })
    assert.deepEqual(toques.map((a) => a.dados.tipo), ['mudou'])
    assert.equal((await caio.achar(geral, id)).mencionado, true)
    assert.equal((await bia.achar(geral, id)).mencionado, true)
  })

  it('apaga várias de uma vez, com uma linha só no registro', async () => {
    const ids = []
    for (const texto of ['a', 'b', 'c']) ids.push((await bia.dizer(geral, texto)).id)
    const outro = (await ana.pedir('POST', `/servidores/${servidor}/canais`, { nome: 'outro', tipo: 'texto' })).corpo.id
    const fora = (await ana.dizer(outro, 'fica')).id
    assert.equal((await bia.pedir('POST', `/canais/${geral}/mensagens/apagar`, { ids })).status, 403)
    assert.equal((await ana.pedir('POST', `/canais/${geral}/mensagens/apagar`, { ids: [] })).status, 400)
    assert.equal((await ana.pedir('POST', `/canais/${geral}/mensagens/apagar`, { ids: Array.from({ length: 101 }, (_, i) => i) })).status, 400)
    toques = []
    assert.deepEqual((await ana.pedir('POST', `/canais/${geral}/mensagens/apagar`, { ids: [ids[0], ids[2], fora] })).corpo, { quantas: 2 })
    assert.deepEqual(toques.map((a) => a.dados), [{ servidor, tipo: 'apagada', canal: geral }])
    assert.deepEqual((await ana.ler(geral)).map((m) => m.texto), ['b'])
    assert.equal((await ana.ler(outro)).length, 1)
    const [linha] = (await ana.pedir('GET', `/servidores/${servidor}/registro`)).corpo.registro
    assert.deepEqual([linha.acao, linha.dados], ['mensagens_apagadas', { canal: 'geral', quantas: 2 }])
  })

  describe('enquetes', () => {
    const enquete = { opcoes: [{ texto: 'Farol', emoji: '🔥' }, { texto: 'Pedra' }, { texto: 'Ilha' }], varias: false, horas: 24 }
    const votar = (quem: typeof ana, id: number, opcoes: number[]) => quem.pedir('PUT', `/canais/${geral}/mensagens/${id}/voto`, { opcoes })

    it('faz, vota, troca o voto e mostra quem votou', async () => {
      const { id } = await ana.dizer(geral, 'Qual jogo hoje?', { enquete })
      assert.equal((await votar(bia, id, [0])).status, 200)
      await votar(caio, id, [0])
      await votar(bia, id, [1])
      assert.equal((await votar(caio, id, [0, 1])).status, 400)
      assert.equal((await votar(caio, id, [3])).status, 400)
      const { enquete: lida, texto } = await bia.achar(geral, id)
      assert.equal(texto, 'Qual jogo hoje?')
      assert.deepEqual([lida.varias, lida.acabou, lida.pessoas], [false, false, 2])
      assert.deepEqual(lida.opcoes, [
        { texto: 'Farol', emoji: '🔥', votos: 1, minha: false },
        { texto: 'Pedra', emoji: null, votos: 1, minha: true },
        { texto: 'Ilha', emoji: null, votos: 0, minha: false }
      ])
      const votos = await ana.pedir('GET', `/canais/${geral}/mensagens/${id}/votos/0`)
      assert.deepEqual(votos.corpo.pessoas.map((p: any) => p.id), [idCaio])
      await votar(bia, id, [])
      assert.equal((await bia.achar(geral, id)).enquete.pessoas, 1)
      assert.match((await ana.pedir('PUT', `/canais/${geral}/mensagens/${id}`, { texto: 'Outra?' })).corpo.erro, /não pode ser editada/)
    })

    it('aceita várias respostas, e só quem fez encerra', async () => {
      const { id } = await ana.dizer(geral, 'Quais dias?', { enquete: { ...enquete, varias: true } })
      assert.equal((await votar(bia, id, [0, 2])).status, 200)
      assert.equal((await ana.achar(geral, id)).enquete.pessoas, 1)
      assert.equal((await bia.pedir('PUT', `/canais/${geral}/mensagens/${id}/encerrada`)).status, 403)
      assert.equal((await ana.pedir('PUT', `/canais/${geral}/mensagens/${id}/encerrada`)).status, 200)
      assert.equal((await ana.achar(geral, id)).enquete.acabou, true)
      assert.match((await votar(caio, id, [1])).corpo.erro, /já acabou/)
    })

    it('recusa enquete torta, sem permissão e voto de castigo', async () => {
      for (const errada of [{ ...enquete, opcoes: [{ texto: 'só uma' }] }, { ...enquete, horas: 0 }, { ...enquete, horas: 999 }, { ...enquete, opcoes: [{ texto: 'a' }, { texto: ' ' }] }]) {
        assert.match((await ana.dizer(geral, 'x', { enquete: errada })).erro, /Confira/)
      }
      const { id } = await ana.dizer(geral, 'Qual?', { enquete })
      await ana.pedir('PUT', `/servidores/${servidor}/membros/${idBia}/castigo`, { minutos: 10 })
      assert.match((await votar(bia, id, [0])).corpo.erro, /castigo/)
      await deTodos((p) => p - CRIAR_ENQUETES)
      assert.match((await caio.dizer(geral, 'x', { enquete })).erro, /enquetes/)
    })
  })

  it('cada pessoa silencia @everyone e as menções de cargos no servidor, e continua podendo ser chamada pelo nome', async () => {
    const { id: cargo } = (await ana.pedir('POST', `/servidores/${servidor}/cargos`, { nome: 'Guias' })).corpo
    await ana.pedir('PUT', `/servidores/${servidor}/membros/${idBia}/cargos`, { cargos: [cargo] })
    const avisos = (corpo: unknown) => bia.pedir('PUT', `/servidores/${servidor}/avisos`, corpo)
    const chamada = async (texto: string) => (await bia.achar(geral, (await ana.dizer(geral, texto)).id)).mencionado === true
    const tudo = async () => [await chamada('@everyone'), await chamada(`<@&${cargo}>`), await chamada(`<@${idBia}>`)]
    assert.deepEqual(await tudo(), [true, true, true])
    assert.equal((await avisos({ semTodos: true, semCargos: false })).status, 200)
    assert.deepEqual(await tudo(), [false, true, true])
    assert.equal((await avisos({ semTodos: false, semCargos: true })).status, 200)
    assert.deepEqual(await tudo(), [true, false, true])
    const daLista = (await bia.pedir('GET', '/servidores')).corpo.servidores[0]
    assert.deepEqual([daLista.semTodos, daLista.semCargos], [false, true])
    assert.equal((await bia.pedir('PUT', `/servidores/${randomUUID()}/avisos`, {})).status, 404)
  })

  it('a denúncia leva os nomes e as opções da enquete', async () => {
    const { id } = await ana.dizer(geral, `O <@${idCaio}> é chato?`, { enquete: { opcoes: [{ texto: 'Sim', emoji: '🔥' }, { texto: 'Muito' }], varias: false, horas: 1 } })
    assert.equal((await bia.pedir('POST', '/denuncias', { tipo: 'canal', alvo: String(id), motivo: 'assedio', texto: '' })).status, 200)
    await pg.exec('reset role')
    const { rows } = await pg.query<{ texto: string }>("select copia ->> 'texto' as texto from public.denuncias")
    await pg.exec('set role service_role')
    assert.equal(rows[0]!.texto, 'O @Pessoa 3 é chato?\n- 🔥 Sim\n- Muito')
  })

  it('com um amigo, edita e responde', async () => {
    const { codigo } = (await ana.pedir('GET', '/amigos')).corpo
    await bia.pedir('POST', '/amigos', { codigo })
    await ana.pedir('PUT', `/amigos/${idBia}`)
    const primeira = (await ana.pedir('POST', `/conversas/${idBia}`, { texto: 'bora?', chave: randomUUID() })).corpo.id
    const sim = (await bia.pedir('POST', `/conversas/${idAna}`, { texto: 'bora', chave: randomUUID(), resposta: primeira })).corpo.id
    assert.equal((await ana.pedir('PUT', `/mensagens/${sim}`, { texto: 'não' })).status, 400)
    toques = []
    assert.equal((await ana.pedir('PUT', `/mensagens/${primeira}`, { texto: 'bora jogar?' })).status, 200)
    assert.equal(toques.length, 2)
    const ler = async () => (await bia.pedir('GET', `/conversas/${idAna}`)).corpo.mensagens as any[]
    const [a, b] = await ler()
    assert.ok(a.editadaEm)
    assert.deepEqual(b.resposta, { id: primeira, minha: false, texto: 'bora jogar?' })
    await ana.pedir('DELETE', `/mensagens/${primeira}`)
    assert.deepEqual((await ler())[0].resposta, { id: primeira })
    const geralNela = await ana.dizer(geral, 'x')
    assert.match((await bia.pedir('POST', `/conversas/${idAna}`, { texto: 'x', chave: randomUUID(), resposta: geralNela.id + 999 })).corpo.erro, /não existe/)
  })

  it('ao juntar duas contas, as menções e os votos vão para a que fica', async () => {
    const { id } = await ana.dizer(geral, `<@${idCaio}>`)
    const { id: qual } = await ana.dizer(geral, 'Qual?', { enquete: { opcoes: [{ texto: 'a' }, { texto: 'b' }], varias: false, horas: 1 } })
    await caio.pedir('PUT', `/canais/${geral}/mensagens/${qual}/voto`, { opcoes: [1] })
    // As duas eram da Steam, e cada conta só tem uma de cada lugar.
    await sql(`update public.logins set provedor = 'google' where pessoa = '${idBia}'; update public.logins set pessoa = '${idBia}' where pessoa = '${idCaio}'`)
    const lida = await caio.achar(geral, id)
    assert.equal(lida.texto, `<@${idBia}>`)
    assert.equal(lida.mencionado, true)
    assert.equal((await caio.achar(geral, qual)).enquete.opcoes[1].minha, true)
  })
})
