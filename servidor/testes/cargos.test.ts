import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import type { Aviso } from '../supabase/functions/kymera/conversas.ts'
import { Selo } from '../supabase/functions/kymera/selo.ts'
import { criarServidor } from '../supabase/functions/kymera/servidor.ts'
import { banco, limparBanco, montarBanco, pg } from './banco-de-teste.ts'

const SEGREDO = 'segredo-de-teste-com-mais-de-32-letras'
const NOMES = [
  'administrador', 'ver_canais', 'gerenciar_canais', 'gerenciar_cargos', 'ver_registro', 'gerenciar_servidor', 'criar_convite',
  'mudar_apelido', 'gerenciar_apelidos', 'expulsar', 'banir', 'castigar', 'enviar', 'anexar', 'reagir', 'gerenciar_mensagens', 'fixar',
  'historico', 'sem_modo_lento', 'conectar', 'criar_eventos', 'mencionar_todos', 'criar_enquetes'
]
const p = (...nomes: string[]) => nomes.reduce((soma, nome) => soma + 2 ** NOMES.indexOf(nome), 0)

let toques: Aviso[] = []
const app = criarServidor({
  chaveSteam: 'x',
  segredo: SEGREDO,
  enderecoPublico: 'https://kymera.exemplo/api',
  banco,
  buscar: (async (entrada: string | URL) => {
    const id = new URL(entrada).searchParams.get('steamids')!
    return Response.json({ response: { players: [{ personaname: `Pessoa ${id.at(-1)}`, avatarfull: 'https://a/a.jpg' }] } })
  }) as typeof fetch,
  campainha: { endereco: 'wss://b', chave: 'publica', tocar: async (avisos) => void toques.push(...avisos) }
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
  return {
    pedir,
    id: async () => (await pedir('GET', '/perfil')).corpo.id as string,
    servidor: async () => (await pedir('GET', '/servidores')).corpo.servidores[0],
    dizer: (canal: number, texto: string) => pedir('POST', `/canais/${canal}/mensagens`, { texto, chave: randomUUID() }),
    textos: async (canal: number) => (await pedir('GET', `/canais/${canal}/mensagens`)).corpo.mensagens?.map((m: any) => m.texto)
  }
}
type Pessoa = ReturnType<typeof entrar>
const sql = (texto: string) => pg.exec(`reset role; ${texto}; set role service_role`)

describe('cargos e permissões', () => {
  const [ana, bia, caio] = ['1', '2', '3'].map((n) => entrar(`7656119797261140${n}`)) as [Pessoa, Pessoa, Pessoa]
  let id = ''
  let geral = 0
  let sala = 0
  let convite = ''
  let [idAna, idBia, idCaio] = ['', '', '']

  const cargos = async () => (await ana.pedir('GET', `/servidores/${id}/cargos`)).corpo.cargos as any[]
  const todos = async () => (await cargos()).at(-1)
  /** Cria um cargo abaixo de todos os outros, com estas permissões. */
  const criarCargo = async (nome: string, permissoes: number, quem = ana) => {
    const { corpo } = await quem.pedir('POST', `/servidores/${id}/cargos`, { nome })
    await quem.pedir('PUT', `/servidores/${id}/cargos/${corpo.id}`, { nome, cor: null, permissoes, separado: false })
    return corpo.id as number
  }
  const dar = (pessoa: string, lista: number[], quem = ana) => quem.pedir('PUT', `/servidores/${id}/membros/${pessoa}/cargos`, { cargos: lista })
  const noCanal = (canal: number, corpo: object, quem = ana) => quem.pedir('PUT', `/canais/${canal}/permissoes`, { permite: 0, nega: 0, ...corpo })
  const registro = async (quem = ana, filtro = '') => (await quem.pedir('GET', `/servidores/${id}/registro${filtro}`)).corpo.registro as any[]

  before(() => montarBanco())
  after(() => pg.close())
  beforeEach(async () => {
    await limparBanco()
    await sql('truncate public.servidores cascade')
    id = (await ana.pedir('POST', '/servidores', { nome: 'Galera', simbolo: 'gato', cor: 'roxo' })).corpo.id
    ;[geral, sala] = (await ana.servidor()).canais.map((c: any) => c.id)
    convite = (await ana.pedir('POST', `/servidores/${id}/convite`)).corpo.convite
    for (const quem of [bia, caio]) await quem.pedir('POST', '/convites', { convite })
    ;[idAna, idBia, idCaio] = [await ana.id(), await bia.id(), await caio.id()]
    toques = []
  })

  it('cada número é o da mesma permissão no banco', async () => {
    const { rows } = await pg.query<{ n: string }>('select public.permissoes(nome)::text as n from unnest($1::text[]) nome', [NOMES])
    assert.deepEqual(rows.map((r) => Number(r.n)), NOMES.map((_, i) => 2 ** i))
    assert.equal((await ana.servidor()).permissoes, 2 ** NOMES.length - 1)
  })

  it('os cargos somam, e sem nenhum vale o de todos', async () => {
    const basico = (await todos()).permissoes
    assert.equal((await bia.servidor()).permissoes, basico)
    const [um, dois] = [await criarCargo('Um', p('gerenciar_canais')), await criarCargo('Dois', p('fixar'))]
    assert.equal((await dar(idBia, [um, dois])).status, 200)
    assert.equal((await bia.servidor()).permissoes, basico + p('gerenciar_canais', 'fixar'))
    assert.equal((await bia.pedir('POST', `/servidores/${id}/canais`, { tipo: 'texto', nome: 'dela' })).status, 200)
    assert.equal((await caio.pedir('POST', `/servidores/${id}/canais`, { tipo: 'texto', nome: 'dele' })).status, 400)
    await ana.pedir('DELETE', `/servidores/${id}/cargos/${um}`)
    assert.equal((await bia.servidor()).permissoes, basico + p('fixar'))
  })

  it('ninguém mexe em um cargo da própria altura ou acima, nem dá o que não tem', async () => {
    const chefe = await criarCargo('Chefe', p('gerenciar_cargos', 'expulsar'))
    const comum = await criarCargo('Comum', 0)
    await dar(idBia, [chefe])
    const mudar = (cargo: number, permissoes: number) => bia.pedir('PUT', `/servidores/${id}/cargos/${cargo}`, { nome: 'x', cor: '#aabbcc', permissoes, separado: true })
    assert.equal((await mudar(chefe, 0)).status, 403)
    assert.equal((await bia.pedir('DELETE', `/servidores/${id}/cargos/${chefe}`)).status, 403)
    assert.equal((await mudar(comum, p('administrador'))).corpo.erro, 'Você só pode dar ou tirar permissões que também tem.')
    assert.equal((await mudar(comum, 2 ** 40)).status, 400)
    assert.equal((await mudar(comum, p('expulsar'))).status, 200)
    assert.equal((await dar(idCaio, [chefe], bia)).status, 403)
    assert.equal((await dar(idBia, [], bia)).status, 403)
    assert.equal((await dar(idCaio, [comum], bia)).status, 200)
    // O cargo de todos não se dá, não se apaga e não muda de nome.
    const { id: deTodos } = await todos()
    assert.equal((await dar(idCaio, [comum, deTodos])).status, 403)
    assert.equal((await ana.pedir('DELETE', `/servidores/${id}/cargos/${deTodos}`)).status, 403)
    // Quem não gerencia cargos não faz nada disso, e quem é de fora nem os vê.
    assert.equal((await caio.pedir('POST', `/servidores/${id}/cargos`, { nome: 'x' })).status, 403)
    assert.equal((await entrar('76561197972611409').pedir('GET', `/servidores/${id}/cargos`)).status, 404)
  })

  it('um cargo de outro servidor não serve', async () => {
    const outro = (await bia.pedir('POST', '/servidores', { nome: 'Dela', simbolo: 'gato', cor: 'roxo' })).corpo.id
    const dela = (await bia.pedir('POST', `/servidores/${outro}/cargos`, { nome: 'Dela' })).corpo.id
    assert.equal((await dar(idCaio, [dela])).status, 403)
    assert.equal((await noCanal(geral, { cargo: dela, permite: p('enviar') })).status, 400)
    assert.equal((await ana.pedir('DELETE', `/servidores/${id}/cargos/${dela}`)).status, 403)
  })

  it('a ordem muda quem manda em quem, sem passar por cima da própria altura', async () => {
    const [alto, meio, baixo] = [await criarCargo('Alto', p('gerenciar_cargos')), await criarCargo('Meio', 0), await criarCargo('Baixo', 0)]
    assert.deepEqual((await cargos()).map((c) => [c.nome, c.posicao]), [['Alto', 3], ['Meio', 2], ['Baixo', 1], ['todos', 0]])
    await dar(idBia, [alto])
    const ordenar = (quem: Pessoa, lista: number[]) => quem.pedir('PUT', `/servidores/${id}/cargos/ordem`, { cargos: lista })
    assert.equal((await ordenar(bia, [meio, alto, baixo])).status, 403)
    assert.equal((await ordenar(bia, [alto, baixo])).status, 400)
    assert.equal((await ordenar(bia, [alto, baixo, meio])).status, 200)
    assert.deepEqual((await cargos()).map((c) => c.nome), ['Alto', 'Baixo', 'Meio', 'todos'])
  })

  it('um canal privado some para os outros, com as mensagens e os avisos', async () => {
    const equipe = await criarCargo('Equipe', 0)
    await dar(idBia, [equipe])
    const { id: deTodos } = await todos()
    await ana.dizer(geral, 'segredo')
    assert.equal((await noCanal(geral, { cargo: deTodos, nega: p('ver_canais') })).status, 200)
    assert.equal((await noCanal(geral, { cargo: equipe, permite: p('ver_canais') })).status, 200)

    assert.deepEqual((await caio.servidor()).canais.map((c: any) => c.id), [sala])
    for (const caminho of ['mensagens', 'fixadas', 'busca?texto=segredo']) {
      assert.equal((await caio.pedir('GET', `/canais/${geral}/${caminho}`)).status, 404, caminho)
    }
    assert.equal((await caio.dizer(geral, 'oi')).status, 400)
    assert.equal((await caio.pedir('PUT', `/canais/${geral}`, { nome: 'x' })).status, 403)
    assert.deepEqual(await bia.textos(geral), ['segredo'])

    toques = []
    const { corpo } = await bia.dizer(geral, 'oi')
    const naBia = (await bia.servidor()).canais[0]
    assert.equal(naBia.privado, true)
    assert.deepEqual(toques.map((t) => t.canal), [naBia.avisos])
    assert.notEqual(naBia.avisos, (await caio.servidor()).avisos)
    await caio.pedir('PUT', `/canais/${geral}/mensagens/${corpo.id}/reacao`, { emoji: '👍', por: true })
    await caio.pedir('DELETE', `/canais/${geral}/mensagens/${corpo.id}`)
    assert.equal((await caio.pedir('POST', '/denuncias', { tipo: 'canal', alvo: String(corpo.id), motivo: 'assedio', texto: '' })).status, 400)
    assert.deepEqual(await bia.textos(geral), ['segredo', 'oi'])

    // Quem perde o cargo para de ouvir, porque o caminho dos avisos muda.
    await dar(idBia, [])
    await ana.dizer(geral, 'depois')
    assert.notEqual((await ana.servidor()).canais[0].avisos, naBia.avisos)
    assert.equal(toques.at(-1)!.canal, (await ana.servidor()).canais[0].avisos)
  })

  it('no canal, a pessoa vale mais que o cargo, e o cargo mais que todos', async () => {
    const mudos = await criarCargo('Mudos', 0)
    const { id: deTodos } = await todos()
    const envia = async () => (await bia.dizer(geral, 'oi')).status
    await noCanal(geral, { cargo: deTodos, nega: p('enviar') })
    assert.equal(await envia(), 400)
    await dar(idBia, [mudos])
    await noCanal(geral, { cargo: mudos, permite: p('enviar') })
    assert.equal(await envia(), 200)
    await noCanal(geral, { pessoa: idBia, nega: p('enviar') })
    assert.equal((await bia.dizer(geral, 'oi')).corpo.erro, 'Você não tem permissão para enviar mensagens nesse canal.')
    await noCanal(geral, { pessoa: idBia })
    assert.equal(await envia(), 200)
    // Um administrador passa por cima do canal.
    await dar(idCaio, [await criarCargo('Adm', p('administrador'))])
    assert.equal((await caio.dizer(geral, 'oi')).status, 200)
    assert.equal((await ana.pedir('GET', `/canais/${geral}/permissoes`)).corpo.permissoes.length, 2)
    assert.equal((await bia.pedir('GET', `/canais/${geral}/permissoes`)).status, 403)
    for (const corpo of [{ cargo: mudos, permite: 1 }, { cargo: mudos, permite: p('enviar'), nega: p('enviar') }, {}, { cargo: mudos, pessoa: idBia }]) {
      assert.equal((await noCanal(geral, corpo)).status, 400)
    }
  })

  it('cada permissão do canal segura o que promete', async () => {
    const { id: deTodos } = await todos()
    const { corpo } = await ana.dizer(geral, 'antes')
    const negar = (nome: string, canal = geral) => noCanal(canal, { cargo: deTodos, nega: p(nome) })
    await negar('reagir')
    const reagir = (quem: Pessoa) => quem.pedir('PUT', `/canais/${geral}/mensagens/${corpo.id}/reacao`, { emoji: '👍', por: true })
    assert.deepEqual([(await reagir(bia)).status, (await reagir(ana)).status], [400, 200])
    await negar('anexar')
    const gif = { texto: '', chave: randomUUID(), gif: { url: 'https://static.klipy.com/a.webp', largura: 10, altura: 10 } }
    assert.equal((await bia.pedir('POST', `/canais/${geral}/mensagens`, gif)).status, 400)
    await negar('historico')
    await sql(`update public.membros set desde = ${corpo.id} where pessoa = '${idBia}'`)
    await ana.dizer(geral, 'agora')
    assert.deepEqual(await bia.textos(geral), ['agora'])
    await negar('conectar', sala)
    assert.equal((await bia.pedir('POST', '/voz/entrar', { canal: sala })).corpo.erro, 'Você não tem permissão para entrar nessa sala.')
    await negar('criar_eventos')
    const partida = { nome: 'x', jogo: { nome: 'Jogo' }, quando: new Date(Date.now() + 3600_000).toISOString(), vagas: 4, canal: geral }
    assert.equal((await bia.pedir('POST', '/partidas', partida)).status, 400)
    // Uma partida de um canal privado não aparece para quem não o vê.
    await ana.pedir('POST', '/partidas', partida)
    assert.equal((await bia.pedir('GET', '/partidas')).corpo.partidas.length, 1)
    await negar('ver_canais')
    assert.equal((await bia.pedir('GET', '/partidas')).corpo.partidas.length, 0)
  })

  it('perder o acesso à sala tira a pessoa da chamada', async () => {
    await bia.pedir('POST', '/voz/entrar', { canal: sala })
    await noCanal(sala, { cargo: (await todos()).id, nega: p('ver_canais') })
    assert.deepEqual((await ana.servidor()).canais[1].pessoas, [])
    assert.ok(toques.some((t) => (t.dados as any).tipo === 'voz' && (t.dados as any).pessoas.length === 0))
  })

  it('o modo lento segura quem não pode passar por ele', async () => {
    assert.equal((await ana.pedir('PUT', `/canais/${geral}`, { nome: 'geral', topico: 'Regras', lento: 60 })).status, 200)
    assert.deepEqual([(await bia.servidor()).canais[0].topico, (await bia.servidor()).canais[0].lento], ['Regras', 60])
    assert.equal((await bia.dizer(geral, 'um')).status, 200)
    assert.match((await bia.dizer(geral, 'dois')).corpo.erro, /modo lento/)
    for (const texto of ['um', 'dois']) assert.equal((await ana.dizer(geral, texto)).status, 200)
    // Um aplicativo antigo só manda o nome, e o resto fica.
    await ana.pedir('PUT', `/canais/${geral}`, { nome: 'papo' })
    assert.equal((await bia.servidor()).canais[0].lento, 60)
    assert.equal((await ana.pedir('PUT', `/canais/${geral}`, { nome: 'papo', lento: 99999 })).status, 400)
  })

  it('o castigo deixa só ler, e acaba', async () => {
    await dar(idBia, [await criarCargo('Guarda', p('castigar', 'gerenciar_cargos', 'expulsar'))])
    const castigar = (quem: Pessoa, pessoa: string, minutos: number) => quem.pedir('PUT', `/servidores/${id}/membros/${pessoa}/castigo`, { minutos, motivo: 'spam' })
    assert.equal((await castigar(caio, idBia, 5)).status, 403)
    assert.equal((await castigar(bia, idAna, 5)).status, 403)
    assert.equal((await castigar(bia, idBia, 5)).status, 403)
    assert.equal((await castigar(bia, idCaio, 50_000)).status, 400)
    assert.equal((await castigar(bia, idCaio, 5)).status, 200)
    assert.ok((await caio.servidor()).castigoAte)
    assert.match((await caio.dizer(geral, 'oi')).corpo.erro, /castigo/)
    assert.deepEqual(await caio.textos(geral), [])
    assert.equal((await caio.pedir('POST', '/voz/entrar', { canal: sala })).status, 400)
    // Um cargo não serve para quem está de castigo.
    await castigar(ana, idBia, 5)
    assert.equal((await bia.pedir('DELETE', `/servidores/${id}/membros/${idCaio}`)).status, 400)
    await castigar(ana, idCaio, 0)
    assert.equal((await caio.dizer(geral, 'oi')).status, 200)
  })

  it('quem é banido sai, não volta com convite nenhum e leva as mensagens recentes', async () => {
    await caio.dizer(geral, 'spam')
    await sql(`update public.mensagens_de_canal set enviada_em = now() - interval '2 hours'`)
    await caio.dizer(geral, 'spam novo')
    const banir = (quem: Pessoa, pessoa: string) => quem.pedir('PUT', `/servidores/${id}/banidos/${pessoa}`, { motivo: 'spam', horas: 1 })
    assert.equal((await banir(bia, idCaio)).status, 403)
    assert.equal((await banir(ana, idCaio)).status, 200)
    assert.deepEqual(await ana.textos(geral), ['spam'])
    assert.equal((await caio.pedir('POST', '/convites', { convite })).corpo.erro, 'Você foi banido desse servidor.')
    assert.deepEqual((await ana.pedir('GET', `/servidores/${id}/banidos`)).corpo.banidos.map((b: any) => [b.nome, b.motivo, b.por]), [['Pessoa 3', 'spam', 'Pessoa 1']])
    assert.equal((await bia.pedir('GET', `/servidores/${id}/banidos`)).status, 403)
    assert.equal((await bia.pedir('DELETE', `/servidores/${id}/banidos/${idCaio}`)).status, 403)
    await ana.pedir('DELETE', `/servidores/${id}/banidos/${idCaio}`)
    assert.equal((await caio.pedir('POST', '/convites', { convite })).status, 200)
  })

  it('expulsar pelo aplicativo novo mantém os convites', async () => {
    await ana.pedir('DELETE', `/servidores/${id}/membros/${idCaio}?convites=manter&motivo=tchau`)
    assert.equal((await caio.pedir('POST', '/convites', { convite })).status, 200)
    assert.equal((await registro())[0].motivo, 'tchau')
    await ana.pedir('DELETE', `/servidores/${id}/membros/${idCaio}`)
    assert.equal((await caio.pedir('POST', '/convites', { convite })).status, 400)
  })

  it('o apelido troca o nome só no servidor, e esconde o selo', async () => {
    await sql(`update public.pessoas set verificacao = 'criador', nome_verificado = nome where id = '${idBia}'`)
    await bia.dizer(geral, 'oi')
    const autor = async () => (await ana.pedir('GET', `/canais/${geral}/mensagens`)).corpo.mensagens[0].autor
    assert.equal((await autor()).verificacao, 'criador')
    assert.equal((await bia.pedir('PUT', `/servidores/${id}/membros/eu/apelido`, { apelido: ' Ana ' })).status, 200)
    assert.deepEqual([(await autor()).nome, (await autor()).verificacao], ['Ana', null])
    const membro = (await ana.pedir('GET', `/servidores/${id}/membros`)).corpo.membros.find((m: any) => m.id === idBia)
    assert.deepEqual([membro.nome, membro.conta, membro.apelido], ['Ana', 'Pessoa 2', 'Ana'])
    assert.equal((await caio.pedir('PUT', `/servidores/${id}/membros/${idBia}/apelido`, { apelido: 'x' })).status, 403)
    await ana.pedir('PUT', `/servidores/${id}/membros/${idBia}/apelido`, { apelido: '' })
    assert.equal((await autor()).nome, 'Pessoa 2')
  })

  it('o registro conta quem fez o quê, só para quem pode ver, por 45 dias', async () => {
    const { corpo } = await bia.dizer(geral, 'texto secreto')
    await ana.pedir('DELETE', `/canais/${geral}/mensagens/${corpo.id}`)
    const cargo = await criarCargo('Vê', p('ver_registro'))
    await dar(idBia, [cargo])
    assert.deepEqual((await registro(bia)).slice(0, 4).map((r) => [r.acao, r.quem.nome, r.pessoa?.nome ?? null]), [
      ['cargos_do_membro', 'Pessoa 1', 'Pessoa 2'], ['cargo_mudou', 'Pessoa 1', null], ['cargo_criado', 'Pessoa 1', null],
      ['mensagem_apagada', 'Pessoa 1', 'Pessoa 2']
    ])
    assert.ok(!JSON.stringify(await registro()).includes('secreto'))
    assert.deepEqual((await registro(ana, '?acao=cargo_mudou'))[0].dados.mudou, { permissoes: [0, p('ver_registro')] })
    assert.deepEqual(await registro(ana, `?quem=${idBia}`), [])
    assert.equal((await caio.pedir('GET', `/servidores/${id}/registro`)).status, 403)
    await sql(`update public.registro set em = now() - interval '46 days'`)
    assert.deepEqual(await registro(), [])
    await ana.pedir('PUT', `/canais/${geral}`, { nome: 'papo' })
    const { rows } = await pg.query('select acao from public.registro')
    assert.deepEqual(rows, [{ acao: 'canal_mudou' }])
  })

  it('um aplicativo antigo continua dando e tirando o papel de moderador', async () => {
    const papel = (qual: string) => ana.pedir('PUT', `/servidores/${id}/membros/${idBia}`, { papel: qual })
    assert.equal((await papel('moderador')).status, 200)
    assert.equal((await bia.servidor()).papel, 'moderador')
    assert.deepEqual((await cargos()).map((c) => c.nome), ['Moderador', 'todos'])
    const antes = (await ana.servidor()).avisos
    toques = []
    assert.equal((await papel('membro')).status, 200)
    assert.equal(toques[0]!.canal, antes)
    assert.equal((await bia.servidor()).papel, 'membro')
  })

  it('o ícone e o banner aparecem para todos, e só muda quem gerencia o servidor', async () => {
    const jpeg = (bytes: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(bytes - 3)]).toString('base64')
    const trocar = (quem: Pessoa, qual: string, imagem: unknown) => quem.pedir('PUT', `/servidores/${id}/${qual}`, { imagem })
    assert.equal((await trocar(bia, 'icone', jpeg(500))).status, 403)
    for (const ruim of [undefined, '', 'aGk=', jpeg(81 * 1024)]) assert.equal((await trocar(ana, 'icone', ruim)).status, 400)
    assert.equal((await trocar(ana, 'icone', jpeg(500))).status, 200)
    assert.equal((await trocar(ana, 'banner', jpeg(200 * 1024))).status, 200)
    const { icone, banner } = await bia.servidor()
    for (const [endereco, bytes] of [[icone, 500], [banner, 200 * 1024]] as const) {
      const resposta = await app.request(endereco.replace('https://kymera.exemplo/api', '/kymera'))
      assert.equal(resposta.headers.get('content-type'), 'image/jpeg')
      assert.equal((await resposta.arrayBuffer()).byteLength, bytes)
    }
    assert.equal((await caio.pedir('GET', `/convites/${convite}`)).corpo.convite.icone, icone)
    await bia.pedir('POST', '/denuncias', { tipo: 'servidor', alvo: id, motivo: 'assedio', texto: '' })
    const { rows } = await pg.query<{ d: any }>('select public.admin_denuncia(id) as d from public.denuncias')
    assert.deepEqual([rows[0]!.d.foto.length > 0, rows[0]!.d.banner.length > 0, rows[0]!.d.copia.banner], [true, true, undefined])
    await trocar(ana, 'icone', null)
    assert.equal((await bia.servidor()).icone, null)
  })

  it('o dono que apaga a conta deixa o servidor para quem tem o cargo mais alto', async () => {
    await dar(idCaio, [await criarCargo('Alto', 0)])
    await banco('apagar_pessoa', { p_eu: idAna })
    assert.equal((await caio.servidor()).papel, 'dono')
  })
})

it('quem já era moderador vira o cargo, e os membros continuam sem convidar', async () => {
  const { PGlite } = await import('@electric-sql/pglite')
  const { readdirSync, readFileSync } = await import('node:fs')
  const antigo = new PGlite()
  await antigo.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema storage;
    create table storage.buckets (id text primary key, name text not null, public boolean, file_size_limit bigint, allowed_mime_types text[]);`)
  const pasta = new URL('../supabase/migrations/', import.meta.url)
  const [ana, bia, caio, s] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()]
  for (const arquivo of readdirSync(pasta).sort()) {
    if (arquivo.endsWith('_cargos_e_permissoes.sql')) {
      await antigo.exec(`insert into public.pessoas (id, nome, codigo) values ('${ana}', 'Ana', 'AAAA2222'), ('${bia}', 'Bia', 'BBBB2222'), ('${caio}', 'Caio', 'CCCC2222');
        insert into public.servidores (id, nome, simbolo, cor) values ('${s}', 'Galera', 'gato', 'roxo');
        insert into public.membros (servidor, pessoa, papel) values ('${s}', '${ana}', 'dono'), ('${s}', '${bia}', 'moderador'), ('${s}', '${caio}', 'membro');`)
    }
    await antigo.exec(readFileSync(new URL(arquivo, pasta), 'utf8'))
  }
  const pode = async (pessoa: string, qual: string) =>
    (await antigo.query<{ r: boolean }>('select public.pode_no_servidor($1, $2, $3) as r', [pessoa, s, qual])).rows[0]!.r
  assert.deepEqual([await pode(ana, 'administrador'), await pode(bia, 'expulsar'), await pode(bia, 'gerenciar_canais')], [true, true, false])
  assert.deepEqual([await pode(caio, 'enviar'), await pode(caio, 'criar_convite'), await pode(bia, 'criar_convite')], [true, false, true])
  await antigo.close()
})
