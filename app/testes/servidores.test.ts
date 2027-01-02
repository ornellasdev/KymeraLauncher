import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Servidores } from '../src/main/servidores'
import { mudarReacao, separar } from '../src/renderer/src/mensagens'

const galera = (novas = 0, ultima = 10, avisos = 'galera-1') => ({
  id: 'galera',
  nome: 'Galera',
  simbolo: 'gato',
  cor: 'roxo',
  papel: 'membro',
  canais: [{ id: 1, tipo: 'texto', nome: 'geral', novas, ultima }],
  avisos
})

describe('servidores', () => {
  let lista: unknown[]
  const pedir = vi.fn(async (metodo: string, caminho: string, _corpo?: unknown): Promise<any> => {
    if (metodo === 'GET' && caminho === '/servidores') return { ok: true, dados: { eu: 'ana', servidores: lista } }
    if (caminho.endsWith('/membros')) {
      return { ok: true, dados: { membros: [{ id: 'ana', nome: 'Ana', avatar: null, papel: 'membro' }, { id: 'bia', nome: 'Bia', avatar: 'https://foto', papel: 'dono' }] } }
    }
    return { ok: true, dados: { id: 11, mensagens: [] } }
  })
  const aoMudar = vi.fn()
  const aoMudarCanal = vi.fn()
  const seguir = vi.fn()
  const buscas = () => pedir.mock.calls.filter(([metodo, caminho]) => metodo === 'GET' && caminho === '/servidores').length
  const novas = () => aoMudar.mock.lastCall?.[0][0].canais[0].novas
  const esperar = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
  const criar = async () => {
    const servidores = new Servidores({ pedir, aoMudar, aoMudarCanal, seguir, foto: (id) => `capa://${id}`, capa: (jogo) => `capa://jogo/${jogo}` })
    servidores.ligar(true)
    await esperar()
    return servidores
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    lista = [galera()]
  })
  afterEach(() => vi.useRealTimers())

  it('conta as mensagens dos outros sem buscar nada', async () => {
    const servidores = await criar()
    expect(seguir).toHaveBeenLastCalledWith(['galera-1'])
    servidores.ouvir({ tipo: 'mensagem', canal: 1, id: 11, de: 'bia' })
    // O mesmo aviso duas vezes conta uma.
    servidores.ouvir({ tipo: 'mensagem', canal: 1, id: 11, de: 'bia' })
    servidores.ouvir({ tipo: 'mensagem', canal: 1, id: 12, de: 'ana' })
    expect(novas()).toBe(1)
    expect(aoMudarCanal).toHaveBeenCalledTimes(2)
    expect(buscas()).toBe(1)
    // A interface não recebe o canal de avisos.
    expect(aoMudar.mock.lastCall?.[0][0]).not.toHaveProperty('avisos')
  })

  it('conta e avisa as menções, menos em um canal silenciado', async () => {
    const mencao = { id: 11, canal: 1, nomeDoCanal: 'geral', servidor: 'galera', nomeDoServidor: 'Galera', nome: 'Bia', texto: '@Ana' }
    const aoMencionar = vi.fn()
    const buscar: typeof pedir = vi.fn(async (metodo, caminho, corpo) => (caminho === '/mencoes' ? { ok: true, dados: { mencoes: [mencao] } } : pedir(metodo, caminho, corpo)))
    const servidores = new Servidores({ pedir: buscar, aoMudar, aoMudarCanal, aoMencionar, seguir, foto: (id) => id, capa: (jogo) => jogo })
    servidores.ligar(true)
    await esperar()
    servidores.ouvir({ tipo: 'mensagem', canal: 1, id: 11, de: 'bia', mencoes: ['ana', 'caio'] })
    servidores.ouvir({ tipo: 'mensagem', canal: 1, id: 12, de: 'bia', mencoes: ['caio'] })
    await esperar()
    expect(aoMudar.mock.lastCall?.[0][0].canais[0]).toMatchObject({ novas: 2, mencoes: 1 })
    expect(aoMencionar.mock.calls).toEqual([[mencao]])
    await servidores.marcarCanalLido(1, 12)
    expect(aoMudar.mock.lastCall?.[0][0].canais[0]).toMatchObject({ novas: 0, mencoes: 0 })
    lista = [{ ...galera(), canais: [{ id: 1, tipo: 'texto', nome: 'geral', novas: 0, ultima: 12, silenciado: true }] }]
    servidores.ouvir({ tipo: 'servidor' })
    await esperar()
    servidores.ouvir({ tipo: 'mensagem', canal: 1, id: 13, de: 'bia', mencoes: ['ana'] })
    await esperar()
    expect(aoMencionar).toHaveBeenCalledTimes(1)
  })

  it('zera a contagem ao ler até o fim, aqui ou em outro aparelho', async () => {
    lista = [galera(3)]
    const servidores = await criar()
    await servidores.marcarCanalLido(1, 10)
    expect(novas()).toBe(0)
    servidores.ouvir({ tipo: 'mensagem', canal: 1, id: 11, de: 'bia' })
    servidores.ouvir({ tipo: 'lida', canal: 1, ate: 11 })
    expect(novas()).toBe(0)
    expect(buscas()).toBe(1)
    // Lida só em parte, quem sabe a conta é o servidor.
    servidores.ouvir({ tipo: 'lida', canal: 1, ate: 5 })
    await esperar()
    expect(buscas()).toBe(2)
  })

  it('busca de novo quando um aviso chega no meio da busca', async () => {
    const servidores = await criar()
    servidores.ouvir({ tipo: 'servidor' })
    servidores.ouvir({ tipo: 'mensagem', canal: 1, id: 11, de: 'bia' })
    lista = [galera(1, 11, 'galera-2')]
    await esperar()
    expect(buscas()).toBe(3)
    expect(novas()).toBe(1)
    expect(seguir).toHaveBeenLastCalledWith(['galera-2'])
  })

  it('espera a lista nova antes de abrir o servidor criado', async () => {
    lista = []
    const servidores = await criar()
    lista = [galera()]
    expect(await servidores.criar({ nome: 'Galera', simbolo: 'gato', cor: 'roxo' })).toEqual({ ok: true, id: 11 })
    expect(aoMudar.mock.lastCall?.[0]).toHaveLength(1)
  })

  it('diz quem é a própria pessoa e troca o endereço das fotos', async () => {
    const servidores = await criar()
    const resultado = await servidores.verMembros('galera')
    expect(resultado).toMatchObject({ membros: [{ eu: true, avatar: null }, { eu: false, avatar: 'capa://bia' }] })
  })

  it('dá a cada membro os cargos dele, com a cor do mais alto que tem uma', async () => {
    const servidores = await criar()
    const cargo = (id: number, posicao: number, cor: string | null) => ({ id, nome: `c${id}`, cor, posicao, permissoes: 0, separado: false, todos: posicao === 0 })
    const cargos = [cargo(3, 2, null), cargo(2, 1, '#aabbcc'), cargo(1, 0, null)]
    pedir.mockResolvedValueOnce({ ok: true, dados: { cargos, membros: [{ id: 'bia', nome: 'Bia', avatar: null, papel: 'membro', cargos: [2, 3] }] } })
    expect(await servidores.verMembros('galera')).toMatchObject({ cargos, membros: [{ cargos: [{ id: 3 }, { id: 2 }], cor: '#aabbcc' }] })
  })

  it('segue também os avisos dos canais privados, sem contá-los à interface', async () => {
    lista = [{ ...galera(), icone: 'https://x/foto/1', canais: [{ id: 1, tipo: 'texto', nome: 'geral', novas: 0, ultima: 1, privado: true, avisos: 'so-dele' }] }]
    await criar()
    expect(seguir).toHaveBeenLastCalledWith(['galera-1', 'so-dele'])
    const [naTela] = aoMudar.mock.lastCall![0]
    expect(naTela.canais[0]).not.toHaveProperty('avisos')
    expect(naTela.icone).toBe('capa://galera-icone')
  })

  it('lê o canal de novo quando alguém reage, fixa ou apaga', async () => {
    const servidores = await criar()
    servidores.ouvir({ tipo: 'mudou', canal: 1 })
    expect(aoMudarCanal).toHaveBeenLastCalledWith(1)
    expect(novas()).toBe(0)
    await servidores.reagirNoCanal(1, 10, '🔥', true)
    expect(pedir).toHaveBeenLastCalledWith('PUT', '/canais/1/mensagens/10/reacao', { emoji: '🔥', por: true })
    expect(aoMudarCanal).toHaveBeenCalledTimes(2)
    await servidores.buscarNoCanal(1, 'às 21h?')
    expect(pedir).toHaveBeenLastCalledWith('GET', '/canais/1/busca?texto=%C3%A0s%2021h%3F')
  })

  it('esquece tudo ao sair da conta, mesmo com uma resposta atrasada', async () => {
    const servidores = await criar()
    servidores.ouvir({ tipo: 'servidor' })
    servidores.ligar(false)
    await esperar()
    expect(await servidores.ver()).toEqual([])
    expect(seguir).toHaveBeenLastCalledWith([])
    await esperar(60 * 60_000)
    expect(buscas()).toBe(2)
  })
})

describe('mensagens de um canal', () => {
  it('começa um bloco quando outra pessoa escreve', () => {
    const de = (id: string) => ({ id: 1, minha: false, texto: 'Oi', em: '2026-02-01T12:00:00.000Z', autor: { id, nome: id, avatar: null } })
    expect(separar(de('bia'), de('bia')).novoBloco).toBe(false)
    expect(separar(de('bia'), de('caio')).novoBloco).toBe(true)
  })

  it('põe e tira a própria reação antes de o servidor responder', () => {
    const fogo = { emoji: '🔥', quantas: 2, minha: false, nomes: ['Bia', 'Caio'] }
    const comigo = mudarReacao([fogo], '🔥', true, 'Ana')
    expect(comigo).toMatchObject([{ quantas: 3, minha: true }])
    expect(mudarReacao(comigo, '🔥', false, 'Ana')).toEqual([fogo])
    expect(mudarReacao([], '👏', true, 'Ana')).toEqual([{ emoji: '👏', quantas: 1, minha: true, nomes: ['Ana'] }])
    expect(mudarReacao([{ emoji: '👏', quantas: 1, minha: true, nomes: ['Ana'] }], '👏', false, 'Ana')).toEqual([])
  })
})
