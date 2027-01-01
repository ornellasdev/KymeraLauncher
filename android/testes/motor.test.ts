import { createHash, createHmac } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Celular } from '../src/motor/celular'
import type { Guarda } from '../src/motor/guarda'
import { criarMotorDeAtualizacao, maisNova } from '../src/motor/atualizacao'
import { Motor } from '../src/motor/motor'
import { acharPasso } from '../../servidor/supabase/functions/kymera/totp'
import { criarDrive } from '../../app/testes/drive-de-mentira.mjs'
import { CHAVE, criarRetro } from '../../app/testes/retro-de-mentira.mjs'

const SERVIDOR = 'https://servidor.exemplo/api'
const RETORNO = 'br.com.ornsoft.kymera:/entrar'

/** O Kymera Guard no servidor, com a conta de verdade do código e cada código valendo uma vez. */
function criarServidorDoGuard() {
  const guard = {
    id: null as string | null,
    aparelho: '',
    chave: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ',
    passo: 0,
    /** Quanto o relógio do servidor está à frente do relógio do celular. */
    adiantado: 0,
    /** A internet cai depois de o servidor ligar, antes da resposta. */
    cair: false,
    sorteados: 0,
    situacao: 'esperando',
    pedidos: [] as object[],
    respostas: [] as { pedido: string; numero: number | null; assinatura: string }[],
    responder(caminho: string, corpo: any): unknown {
      const hora = Date.now() + guard.adiantado
      const passa = () => {
        const passo = acharPasso(guard.chave, corpo.codigo, hora)
        if (passo === null || passo <= guard.passo) return false
        guard.passo = passo
        return true
      }
      if (caminho === '/eu/duas-etapas/app') return { chave: guard.chave, pedido: 'p', guard: `guard-${++guard.sorteados}`, hora }
      if (caminho === '/eu/duas-etapas/app/ligar') {
        if (!passa()) return null
        guard.id = `guard-${guard.sorteados}`
        guard.aparelho = corpo.aparelho
        if (guard.cair) throw new TypeError('sem rede')
        return { reservas: ['R'] }
      }
      if (caminho === '/eu/duas-etapas/confirmar') return passa() ? { prova: 'prova' } : null
      if (caminho === '/eu/duas-etapas/pedidos') return { guard: guard.id, pedidos: guard.pedidos, hora }
      if (caminho.startsWith('/eu/duas-etapas/pedidos/')) {
        guard.respostas.push({ pedido: caminho.split('/').at(-1)!, ...corpo })
        return { situacao: corpo.numero === 47 ? 'aprovado' : 'recusado' }
      }
      if (caminho === '/sessao/etapa' && corpo.bilhete === 'g') return passa() ? { token: 'sessao-certa' } : null
      if (caminho === '/sessao/etapa/guard') {
        if (guard.situacao !== 'aprovado') return { situacao: guard.situacao }
        guard.situacao = 'venceu'
        return { token: 'sessao-certa' }
      }
      return undefined
    }
  }
  return guard
}

/** Um celular, com o que fica guardado nele e o servidor que ele alcança. */
function criarCelular() {
  const disco = new Map<string, unknown>()
  const guarda: Guarda = {
    ler: async (chave) => (structuredClone(disco.get(chave)) ?? null) as never,
    gravar: async (chave, valor) => void disco.set(chave, structuredClone(valor)),
    apagar: async (chave) => void disco.delete(chave)
  }
  const cofre = { sessao: null as string | null, guard: null as string | null }
  const celular = {
    mudarIdioma: async () => {},
    lerSessao: async () => ({ sessao: cofre.sessao }),
    gravarSessao: async ({ sessao }) => void (cofre.sessao = sessao),
    apagarSessao: async () => void (cofre.sessao = null),
    lerGuard: async () => ({ guard: cofre.guard }),
    gravarGuard: async ({ guard }) => void (cofre.guard = guard),
    verAparelho: async () => ({ nome: 'Galaxy S24' }),
    abrirFora: vi.fn(async () => {}),
    listarJogos: async () => ({ jogos: [] }),
    abrirJogo: async () => {},
    verJogoAberto: async () => ({ ligado: false, permitido: true, invisivel: false }),
    ligarJogoAberto: vi.fn(async () => {}),
    desligarJogoAberto: vi.fn(async () => {}),
    pedirAcessoAoUso: async () => {},
    verMusica: async () => ({ ligado: false, ouviu: false, invisivel: false, tocando: null }),
    ligarMusica: vi.fn(async () => {}),
    desligarMusica: vi.fn(async () => {}),
    ligarAvisos: vi.fn(async () => {}),
    verAvisos: async () => ({ permitidos: true }),
    pedirAvisos: vi.fn(async () => ({ permitidos: true })),
    configurarAvisos: async () => {},
    marcarLembretes: vi.fn(async () => {}),
    baixarVersao: vi.fn(async () => {}),
    addListener: async () => ({ remove: async () => {} }),
    podeInstalar: vi.fn(async () => ({ pode: true })),
    pedirParaInstalar: vi.fn(async () => {}),
    comecarChamada: vi.fn(async () => {}),
    terminarChamada: vi.fn(async () => {}),
    verSilencioso: async () => ({ silencioso: false }),
    capturarTela: vi.fn(async () => ({ aceitou: false })),
    mudarTela: async () => {},
    pararTela: vi.fn(async () => {}),
    abrirJanelinha: async () => {},
    instalarVersao: vi.fn(async () => {})
  } satisfies Celular
  const soquetes: { close: () => void }[] = []
  const paginas: URL[] = []
  const falhas: string[] = []
  const pedidos: string[] = []
  const estado = {
    retro: null as { usuario: string; chave: string } | null, visivel: true, vencida: false, semInternet: false, steamId: '1', deOutraConta: false, versao: '0.17.0', semRaridade: false, steamFora: false, sessao: 'sessao-certa', juntar: 0, driveVencido: false, duasEtapas: false, guard: criarServidorDoGuard(), drive: '', perfil: {}, partidas: [] as unknown[], recebidos: [] as unknown[] }

  const siteDoRetro = criarRetro()
  const responder = (url: URL, opcoes?: RequestInit): unknown => {
    if (url.hostname === 'api.steampowered.com') {
      if (url.pathname.includes('GetGameAchievements')) {
        if (estado.semRaridade) return Response.json({}, { status: 503 })
        return { response: { achievements: [{ localized_name: 'Luz', player_percent_unlocked: '4.2' }] } }
      }
      const { ids } = JSON.parse(url.searchParams.get('input_json')!)
      return {
        response: {
          store_items: ids.map(({ appid }: { appid: number }) => ({
            appid,
            success: appid === 10 ? 1 : 2,
            assets: { asset_url_format: `apps/${appid}/\${FILENAME}`, library_capsule: 'c.jpg', library_hero: 'h.jpg', community_icon: 'ab'.repeat(20) }
          }))
        }
      }
    }
    if (url.hostname === 'open.spotify.com') return { thumbnail_url: 'https://i.scdn.co/image/ab67' }
    if (url.hostname === 'retroachievements.org') {
      const { status, corpo } = siteDoRetro.responder(url.href)
      return Response.json(corpo, { status })
    }
    const caminho = url.href.slice(SERVIDOR.length)
    const doGuard = estado.guard.responder(caminho, opcoes?.body ? JSON.parse(String(opcoes.body)) : null)
    if (doGuard && typeof doGuard === 'object' && 'token' in doGuard) estado.sessao = 'sessao-certa'
    if (doGuard !== undefined) return doGuard
    if (caminho === '/sessao') {
      const { codigo, verificador } = JSON.parse(String(opcoes?.body))
      const desafio = createHash('sha256').update(verificador).digest('base64url')
      const certo = codigo === 'certo' && desafio === paginas.at(-1)?.searchParams.get('desafio')
      if (certo && estado.guard.id) return Response.json({ erro: 'Atualize.', etapa: { bilhete: 'g', meio: 'app', para: null, aviso: null, guard: { id: estado.guard.id, numero: 47 } } }, { status: 403 })
      if (certo && estado.duasEtapas) return Response.json({ erro: 'Atualize.', etapa: { bilhete: 'b', meio: 'email', para: 'a•••@x.com', aviso: null } }, { status: 403 })
      return certo ? { token: (estado.sessao = 'sessao-certa') } : null
    }
    if (caminho === '/sessao/etapa/codigo') return { ok: true }
    if (caminho === '/sessao/etapa') {
      const { bilhete, codigo } = JSON.parse(String(opcoes?.body))
      return bilhete === 'b' && codigo === '654321' ? { token: (estado.sessao = 'sessao-certa') } : null
    }
    if (caminho === '/eu/logins') {
      const { codigo, juntar } = JSON.parse(String(opcoes?.body))
      if (codigo !== 'certo') return null
      if (estado.deOutraConta && !juntar) return Response.json({ erro: 'É de outra conta.', juntar: true }, { status: 409 })
      return { token: (estado.sessao = 'sessao-nova') }
    }
    if (caminho === '/eu/drive') {
      const { codigo } = JSON.parse(String(opcoes?.body))
      return codigo === 'certo' ? { acesso: 'acesso-certo', segundos: 3600, renovacao: 'renovacao-certa' } : null
    }
    if (caminho === '/eu/drive/renovar') {
      if (estado.driveVencido) return Response.json({ erro: 'Ligue o Google Drive de novo.' }, { status: 409 })
      return { acesso: 'acesso-certo', segundos: 3600 }
    }
    if (caminho === '/eu/sessao/encerrar') return { ok: Boolean((estado.sessao = 'nenhuma')) }
    if (caminho === '/eu/sessoes/encerrar') return { ok: true }
    if (caminho === '/eu/logins/google') return { token: (estado.sessao = 'sessao-sem-google') }
    if (caminho === '/entrar/opcoes') return { provedores: ['steam', 'email', 'outro'], drive: true, humano: 'https://k.exemplo/verificar?em=app' }
    if (caminho === '/email') return JSON.parse(String(opcoes?.body)).humano === 'email-1' ? { ok: true } : null
    if (caminho === '/email/conferir') {
      const { email, numero, desafio } = JSON.parse(String(opcoes?.body))
      if (email !== 'ana@exemplo.com' || numero !== '123456') return null
      paginas.push(new URL(`https://x.exemplo?desafio=${desafio}`))
      return { codigo: 'certo' }
    }
    if (caminho.startsWith('/eu/amigos')) {
      if (opcoes?.method === 'POST') return null
      const bia = { id: 'b', nome: 'Bia', avatar: null }
      return { codigo: 'ABCD2345', amigos: [{ ...bia, estado: 'online', jogo: { nome: 'Farol', appId: '10', segundos: 600 }, musica: { nome: 'Maré', artista: 'Ana', faixa: 'a1B2c3D4e5F6g7H8i9J0k1' } }], recebidos: estado.recebidos, enviados: [] }
    }
    if (caminho === '/eu/musica') return { invisivel: false }
    if (caminho === '/eu/celular') return { invisivel: false }
    if (caminho === '/eu/canal') return { canal: { endereco: 'wss://avisos', chave: 'x', nome: 'ana' }, firebase: { projeto: 'p', remetente: '1', app: 'a', chave: 'c' } }
    if (caminho === '/eu/partidas') return { partidas: estado.partidas }
    if (caminho === '/eu/retro') return { ligacao: estado.retro }
    if (caminho === '/eu/partilha') return { com: null, ocultos: [] }
    if (caminho === '/eu/conversas') {
      return { conversas: [{ amigo: 'b', nome: 'Bia', novas: 1, ultima: { id: 1, minha: false, texto: 'Oi', em: '2026-12-01T00:00:00.000Z' } }] }
    }
    if (caminho === '/eu/servidores') {
      const canais = [{ id: 1, tipo: 'texto', nome: 'geral', novas: 2, ultima: 5 }]
      return { eu: 'a', servidores: [{ id: 's', nome: 'Galera', simbolo: 'gato', cor: 'roxo', papel: 'membro', canais, avisos: 'galera' }] }
    }
    if (caminho === '/eu/perfil' && opcoes?.method === 'PUT') {
      Object.assign(estado.perfil, JSON.parse(String(opcoes.body)))
      return { ok: true }
    }
    if (caminho === '/eu/perfil') {
      if (estado.guard.cair) throw new TypeError('sem rede')
      return { id: `conta-${estado.steamId}`, steamId: estado.steamId, nome: 'Ana', avatar: null, ...estado.perfil }
    }
    if (caminho === '/eu/jogos') {
      if (estado.steamFora) return Response.json({ erro: 'A Steam não respondeu.' }, { status: 502 })
      return {
        jogos: [
          { appId: '10', nome: 'Farol', minutosJogados: 120, ultimaVez: '2026-12-01T00:00:00.000Z' },
          { appId: '20', nome: 'Maré', minutosJogados: 0, ultimaVez: null }
        ]
      }
    }
    if (caminho === '/eu/conquistas?jogos=10') return { conquistas: { 10: { feitas: 1, total: 2 } } }
    if (caminho === '/eu/conquistas/10') {
      const base = { descricao: null, icone: null }
      return {
        conquistas: [
          { ...base, nome: 'Luz', icone: 'https://antigo.exemplo/apps/10/luz.jpg', feita: true, feitaEm: '2026-12-01T00:00:00.000Z' },
          { ...base, nome: null, feita: false, feitaEm: null }
        ]
      }
    }
    throw new Error(`Pedido inesperado: ${url}`)
  }

  const abrir = () =>
    new Motor({
      servidor: SERVIDOR,
      guarda,
      celular,
      abrirPagina: async (endereco) => void paginas.push(new URL(endereco)),
      mudarIdioma: async () => {},
      aoFalhar: (erro) => falhas.push(erro),
      versao: estado.versao,
      novidades: ['Agora no celular.'],
      anteriores: [{ versao: '0.1.0', itens: ['A primeira.'] }],
      atualizador: criarMotorDeAtualizacao({
        versao: estado.versao,
        celular,
        buscar: async () =>
          Response.json({
            tag_name: 'v0.18.0',
            body: '- Uma novidade.',
            assets: [
              { name: 'latest.yml', browser_download_url: 'https://github.com/x/latest.yml' },
              { name: 'Kymera-Launcher-0.18.0.apk', browser_download_url: 'https://github.com/x/k.apk' }
            ]
          })
      }),
      aoPrecisarJuntar: () => void estado.juntar++,
      visivel: () => estado.visivel,
      abrirSoquete: () => {
        const soquete = { close: vi.fn(), send: () => {} }
        soquetes.push(soquete)
        return soquete as unknown as WebSocket
      },
      buscar: async (endereco, opcoes) => {
        if (estado.semInternet) throw new TypeError('sem rede')
        const url = new URL(endereco)
        if (url.hostname === 'www.googleapis.com' || endereco.startsWith(estado.drive || 'x')) {
          return fetch(estado.drive + url.pathname + url.search, opcoes)
        }
        pedidos.push(url.pathname + (url.hostname === 'api.steampowered.com' ? '' : url.search))
        const protegido = url.pathname.startsWith('/api/eu/')
        const headers = opcoes?.headers as Record<string, string> | undefined
        if (protegido && (estado.vencida || headers?.Authorization !== `Bearer ${estado.sessao}`)) {
          return Response.json({ erro: 'Entre de novo com a Steam.' }, { status: 401 })
        }
        const corpo = responder(url, opcoes)
        if (corpo instanceof Response) return corpo
        return corpo ? Response.json(corpo) : Response.json({ erro: 'O login venceu.' }, { status: 400 })
      }
    })
  return { abrir, disco, cofre, celular, paginas, soquetes, falhas, pedidos, estado }
}

let aparelho: ReturnType<typeof criarCelular>
beforeEach(() => {
  aparelho = criarCelular()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

async function entrar(motor: Motor) {
  await motor.entrar('steam')
  await motor.receberRetorno(`${RETORNO}?codigo=certo`)
  await vi.waitFor(() => expect(aparelho.disco.has('colecao')).toBe(true))
}

describe('login', () => {
  it('pede o retorno do Android e guarda a sessão no cofre, fora dos outros dados', async () => {
    const motor = aparelho.abrir()
    expect((await motor.verConta()).nome).toBeNull()
    await motor.entrar('steam')
    expect(aparelho.paginas[0]!.searchParams.get('app')).toBe('android')
    expect(aparelho.paginas[0]!.searchParams.get('desafio')).toMatch(/^[\w-]{43}$/)
    expect((await motor.verConta()).entrando).toBe(true)
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    expect(await motor.verConta()).toMatchObject({ nome: 'Ana', entrando: false })
    expect(aparelho.cofre.sessao).toBe('sessao-certa')
    expect(JSON.stringify([...aparelho.disco])).not.toContain('sessao-certa')
  })

  it('termina mesmo que o Android feche o aplicativo durante o login', async () => {
    await aparelho.abrir().entrar('steam')
    const outro = aparelho.abrir()
    await outro.receberRetorno(`${RETORNO}?codigo=certo`)
    expect((await outro.verConta()).nome).toBe('Ana')
  })

  it('ignora um retorno repetido ou que ninguém pediu', async () => {
    const motor = aparelho.abrir()
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    expect(aparelho.pedidos).toEqual([])
    await motor.entrar('steam')
    await Promise.all([1, 2].map(() => motor.receberRetorno(`${RETORNO}?codigo=certo`)))
    expect(aparelho.falhas).toEqual([])
    expect(aparelho.pedidos.filter((p) => p === '/api/sessao')).toHaveLength(1)
  })

  it('avisa quando o código não vale e não avisa quando a pessoa cancela', async () => {
    const motor = aparelho.abrir()
    await motor.entrar('steam')
    await motor.receberRetorno(`${RETORNO}?erro=cancelado`)
    expect(aparelho.falhas).toEqual([])
    await motor.entrar('steam')
    await motor.receberRetorno(`${RETORNO}?codigo=errado`)
    expect(aparelho.falhas).toEqual(['O login venceu.'])
    expect(await motor.verConta()).toMatchObject({ nome: null, entrando: false })
  })
})

describe('Kymera Guard', () => {
  const ligar = async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    expect(await motor.guard.ligar(null)).toEqual({ ok: true, reservas: ['R'] })
    return motor
  }

  it('guarda a chave só no cofre e, ao entrar de novo, dá o código sozinho', async () => {
    const motor = await ligar()
    expect(aparelho.estado.guard.aparelho).toBe('Galaxy S24')
    expect(JSON.stringify([...aparelho.disco])).not.toContain(aparelho.estado.guard.chave)
    await motor.sair()
    // Fora da conta, o código continua à mão para entrar no computador.
    const outro = aparelho.abrir()
    expect((await outro.guard.ver()).contas).toEqual([{ id: 'guard-1', nome: 'Ana' }])
    const visto = await outro.guard.verCodigo('guard-1')
    expect(acharPasso(aparelho.estado.guard.chave, visto!.codigo)).not.toBeNull()
    expect(visto!.faltam).toBeGreaterThan(0)
    // Logo depois de ligar, o código de agora já foi usado, e vale o próximo.
    await entrar(motor)
    expect(await motor.verConta()).toMatchObject({ nome: 'Ana', etapa: null })
  })

  it('acerta o código mesmo com a hora do celular errada', async () => {
    aparelho.estado.guard.adiantado = 7 * 60_000
    const motor = await ligar()
    expect(await motor.guard.confirmar('guard-1')).toEqual({ ok: true, prova: 'prova' })
  })

  it('assina a resposta com a chave e tira o pedido da tela', async () => {
    const motor = await ligar()
    const { guard } = aparelho.estado
    guard.pedidos = [{ id: 'x', opcoes: [12, 47, 83], de: 'computador', em: '2026-01-01T00:00:00Z' }]
    await motor.guard.buscar()
    expect((await motor.guard.ver()).pedidos).toEqual(guard.pedidos)
    expect(await motor.guard.responder('x', 47)).toEqual({ ok: true, situacao: 'aprovado' })
    expect(await motor.guard.responder('x', null)).toEqual({ ok: true, situacao: 'recusado' })
    const assinar = (texto: string) => createHmac('sha256', guard.chave).update(texto).digest('base64url')
    expect(guard.respostas).toEqual([
      { pedido: 'x', numero: 47, assinatura: assinar('guard.x.47') },
      { pedido: 'x', numero: null, assinatura: assinar('guard.x.recusar') }
    ])
    expect((await motor.guard.ver()).pedidos).toEqual([])
  })

  it('não perde a chave se a internet cair ao ligar, e a esquece quando outro celular assume', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    aparelho.estado.guard.cair = true
    expect((await motor.guard.ligar(null)).ok).toBe(false)
    await motor.guard.buscar()
    expect((await motor.guard.ver()).contas).toHaveLength(1)
    aparelho.estado.guard.id = 'de-outro-celular'
    await motor.guard.buscar()
    expect((await motor.guard.ver()).contas).toEqual([])
    expect(await motor.guard.responder('x', 47)).toMatchObject({ ok: false })
  })

  it('sem a chave neste celular, espera o outro aprovar', async () => {
    aparelho.estado.guard.id = 'de-outro-celular'
    const motor = aparelho.abrir()
    await motor.entrar('steam')
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    expect((await motor.verConta()).etapa).toEqual({ meio: 'app', para: null, aviso: null, guard: { numero: 47 } })
    expect(await motor.conferirGuard()).toBe('esperando')
    aparelho.estado.semInternet = true
    expect(await motor.conferirGuard()).toBe('esperando')
    aparelho.estado.semInternet = false
    aparelho.estado.guard.situacao = 'aprovado'
    expect(await motor.conferirGuard()).toBe('aprovado')
    expect(await motor.verConta()).toMatchObject({ nome: 'Ana', etapa: null })
  })

  it('não perde a aprovação única se a internet falhar ao buscar o perfil', async () => {
    aparelho.estado.guard.id = 'de-outro-celular'
    const motor = aparelho.abrir()
    await motor.entrar('steam')
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    aparelho.estado.guard.situacao = 'aprovado'
    aparelho.estado.guard.cair = true
    expect(await motor.conferirGuard()).toBe('esperando')
    expect(aparelho.estado.guard.situacao).toBe('venceu')
    expect((await motor.verConta()).etapa).not.toBeNull()
    aparelho.estado.guard.cair = false
    expect(await motor.conferirGuard()).toBe('aprovado')
    expect(await motor.verConta()).toMatchObject({ nome: 'Ana', etapa: null })
  })

  it('reserva passos diferentes em chamadas juntas, usa a chave mais nova e trata nome de aparelho vazio', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      aparelho.celular.verAparelho = async () => ({ nome: '  \n ' })
      const motor = aparelho.abrir()
      await entrar(motor)

      // Se o cofre falhar ao gravar, a memória não fica com uma chave fantasma.
      const gravarOriginal = aparelho.celular.gravarGuard
      aparelho.celular.gravarGuard = async () => {
        throw new Error('cofre indisponível')
      }
      vi.spyOn(console, 'error').mockImplementation(() => {})
      expect((await motor.guard.ligar(null)).ok).toBe(false)
      expect((await motor.guard.ver()).contas).toEqual([])
      aparelho.celular.gravarGuard = gravarOriginal

      // Primeira tentativa cai na volta; segunda liga com chave nova e nome padrão 'Android'.
      aparelho.estado.guard.cair = true
      expect((await motor.guard.ligar(null)).ok).toBe(false)
      aparelho.estado.guard.cair = false
      aparelho.estado.guard.chave = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
      const ligacao = motor.guard.ligar('prova')
      await vi.advanceTimersByTimeAsync(60_000)
      expect(await ligacao).toEqual({ ok: true, reservas: ['R'] })
      expect(aparelho.estado.guard.aparelho).toBe('Android')

      // Duas chamadas juntas de usarCodigo reservam passos diferentes.
      const juntos = Promise.all([motor.guard.usarCodigo('guard-3'), motor.guard.usarCodigo('guard-3')])
      await vi.advanceTimersByTimeAsync(60_000)
      const [c1, c2] = await juntos
      expect(c1).not.toBeNull()
      expect(c2).not.toBeNull()
      expect(c1).not.toBe(c2)

      // Mesmo se duas chaves da mesma conta ficarem salvas temporariamente, responder assina com a mais nova.
      await gravarOriginal({
        guard: JSON.stringify({
          chaves: [
            { id: 'antiga', chave: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', conta: 'conta-1', nome: 'Ana' },
            { id: 'guard-3', chave: aparelho.estado.guard.chave, conta: 'conta-1', nome: 'Ana' }
          ],
          desvio: 0
        })
      })
      const reaberto = aparelho.abrir()
      await reaberto.verConta()
      await reaberto.guard.responder('p1', 47)
      const esperada = createHmac('sha256', aparelho.estado.guard.chave).update('guard.p1.47').digest('base64url')
      expect(aparelho.estado.guard.respostas.at(-1)?.assinatura).toBe(esperada)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('verificação em duas etapas', () => {
  it('espera o código, mesmo que o Android feche o Kymera no meio', async () => {
    aparelho.estado.duasEtapas = true
    const motor = aparelho.abrir()
    await motor.entrar('steam')
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    expect(aparelho.falhas).toEqual([])
    const etapa = { meio: 'email', para: 'a•••@x.com', aviso: null, guard: null }
    expect(await motor.verConta()).toMatchObject({ nome: null, entrando: false, abrindo: false, etapa })

    const outro = aparelho.abrir()
    expect((await outro.verConta()).etapa).toEqual(etapa)
    expect((await outro.confirmarEtapa('000000')).ok).toBe(false)
    expect(await outro.pedirCodigoDaEtapa()).toEqual({ ok: true })
    expect(await outro.confirmarEtapa('654321')).toEqual({ ok: true })
    expect(await outro.verConta()).toMatchObject({ nome: 'Ana', etapa: null })
    expect(aparelho.disco.has('etapa')).toBe(false)
  })

  it('esquece a etapa cancelada ou velha', async () => {
    aparelho.estado.duasEtapas = true
    const motor = aparelho.abrir()
    await motor.entrar('steam')
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    aparelho.disco.set('etapa', { ...(aparelho.disco.get('etapa') as object), quando: Date.now() - 11 * 60_000 })
    expect((await aparelho.abrir().verConta()).etapa).toBeNull()
    await motor.cancelarEtapa()
    expect((await motor.verConta()).etapa).toBeNull()
    expect(aparelho.disco.has('etapa')).toBe(false)
  })
})

describe('login por e-mail', () => {
  it('não deixa a tela Saves esperando provedores quando o servidor cai', async () => {
    const motor = aparelho.abrir()
    aparelho.estado.semInternet = true
    await motor.buscarProvedores()
    expect((await motor.saves.ver()).drive).toBe('indisponivel')
  })

  it('entra com o código recebido', async () => {
    const motor = aparelho.abrir()
    await motor.buscarProvedores()
    expect((await motor.verConta()).provedores).toEqual(['steam', 'email'])
    expect((await motor.verConta()).humano).toBe('https://k.exemplo/verificar?em=app')
    expect((await motor.pedirCodigoEmail('ana@exemplo.com', null)).ok).toBe(false)
    expect(await motor.pedirCodigoEmail('ana@exemplo.com', 'email-1')).toEqual({ ok: true })
    expect((await motor.entrarComEmail('000000')).ok).toBe(false)
    expect(await motor.entrarComEmail('123456')).toEqual({ ok: true })
    expect((await motor.verConta()).nome).toBe('Ana')
  })
})

describe('perfil', () => {
  it('muda na conta e mostra o que ficou guardado', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    // As contas salvas por versões antigas não têm estes campos.
    expect(await motor.verConta()).toMatchObject({ avatar: null, fotoEscolhida: false, descricao: '', fundo: null })
    expect(await motor.editarPerfil({ nome: 'Aninha', descricao: 'Oi', fundo: 'steam:10' })).toEqual({ ok: true })
    expect(await motor.verConta()).toMatchObject({ nome: 'Aninha', descricao: 'Oi', fundo: 'steam:10' })
    aparelho.estado.semInternet = true
    expect((await motor.editarPerfil({ nome: 'Outra' })).ok).toBe(false)
    expect((await motor.verConta()).nome).toBe('Aninha')
  })
})

describe('amigos', () => {
  it('um pedido de amizade aparece na hora, e o que chegou em segundo plano fica com o Android', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    const nomes: string[] = []
    motor.aoReceberPedido((nome) => nomes.push(nome))
    const soquete = await vi.waitFor(() => {
      const ultimo = aparelho.soquetes.at(-1) as any
      expect(ultimo?.onmessage).toBeTypeOf('function')
      return ultimo
    })
    const receber = (event: string, payload: unknown) => soquete.onmessage({ data: JSON.stringify({ topic: 'realtime:ana', event, payload }) })
    const buscas = () => aparelho.pedidos.filter((p) => p === '/api/eu/amigos').length
    soquete.onopen()
    receber('phx_reply', { status: 'ok' })
    await vi.waitFor(async () => expect((await motor.verAmigos()).situacao).toBe('pronta'))

    aparelho.estado.recebidos = [{ id: 'e', nome: 'Eva', avatar: null }]
    receber('broadcast', { payload: { tipo: 'amigos' } })
    await vi.waitFor(() => expect(nomes).toEqual(['Eva']))
    expect((await motor.verAmigos()).recebidos).toMatchObject([{ nome: 'Eva' }])

    aparelho.estado.visivel = false
    motor.aoEsconder()
    aparelho.estado.recebidos.push({ id: 'f', nome: 'Fabi', avatar: null })
    const antes = buscas()
    await new Promise((pronto) => setTimeout(pronto, 20))
    aparelho.estado.visivel = true
    await motor.aoVoltar()
    await motor.verAmigos()
    await vi.waitFor(async () => expect((await motor.verAmigos()).recebidos).toHaveLength(2))
    expect(buscas()).toBeGreaterThan(antes)
    expect(nomes).toEqual(['Eva'])
  })

  it('lê a lista sem dizer aos amigos que a pessoa está online', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    const parar = motor.aoMudarAmigos(() => {})
    await motor.verAmigos()
    await vi.waitFor(async () => expect((await motor.verAmigos()).situacao).toBe('pronta'))
    expect((await motor.verAmigos()).amigos).toMatchObject([{ nome: 'Bia', estado: 'online', jogo: { nome: 'Farol' } }])
    // O ícone e a capa chegam depois da lista.
    await vi.waitFor(async () => {
      const [bia] = (await motor.verAmigos()).amigos
      expect(bia!.jogo!.icone).toMatch(/\/apps\/10\/(ab){20}\.jpg$/)
      expect(bia!.musica!.capa).toBe('https://i.scdn.co/image/ab67')
      expect(Date.now() - bia!.jogo!.desde!).toBeLessThan(660_000)
      expect(Date.now() - bia!.jogo!.desde!).toBeGreaterThanOrEqual(600_000)
    })
    expect((await motor.adicionarAmigo('ZZZZ2222')).ok).toBe(false)
    expect(aparelho.pedidos.some((p) => p.includes('presenca'))).toBe(false)
    aparelho.estado.semInternet = true
    await motor.desfazerAmigo('b')
    expect(await motor.verAmigos()).toMatchObject({ situacao: 'sem-conexao', amigos: [{ estado: 'offline', jogo: null }] })
    parar()
  })
})

describe('biblioteca', () => {
  it('completa capas, contagens e conquistas', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    const [farol, mare] = await motor.listarJogos()
    expect(farol).toMatchObject({ id: 'steam:10', segundosJogados: 7200, conquistas: { feitas: 1, total: 2 } })
    expect(farol!.capa).toBe('https://shared.akamai.steamstatic.com/store_item_assets/apps/10/c.jpg')
    // Fora da loja, vale o endereço fixo.
    expect(mare!.capa).toBe('https://cdn.cloudflare.steamstatic.com/steam/apps/20/library_600x900.jpg')
    const icone = 'https://shared.akamai.steamstatic.com/community_assets/images/apps/10/luz.jpg'
    expect(await motor.verColecao()).toMatchObject([{ jogo: 'steam:10', nome: 'Luz', icone, raridade: 4.2 }])
  })

  it('mostra que está abrindo a conta e só libera o nível com todas as conquistas contadas', async () => {
    const motor = aparelho.abrir()
    const passos: string[] = []
    motor.aoMudarConta(({ nome, abrindo, nivelPronto }) => {
      const passo = [nome, abrindo && 'abrindo', nivelPronto && 'nível'].filter(Boolean).join(' ')
      if (passo !== passos.at(-1)) passos.push(passo)
    })
    // As capas também avisam, em qualquer ordem.
    motor.aoMudarJogos(([farol]) => farol?.conquistas && !passos.includes('contagens') && passos.push('contagens'))
    motor.aoMudarCarregamento((c) => passos.push(c ? `${c.etapa} ${c.feitos}/${c.total}` : 'fim'))
    await entrar(motor)
    await vi.waitFor(() => expect(passos.at(-1)).toBe('fim'))
    expect(passos).toEqual([
      'nível', 'abrindo nível', 'fim', 'Ana abrindo', 'Ana', 'contagem 0/1', 'contagem 1/1',
      'contagens', 'Ana nível', 'detalhes 0/1', 'detalhes 1/1', 'fim'
    ])
    // Na próxima vez, o nível aparece logo, mesmo sem internet.
    aparelho.estado.semInternet = true
    expect((await aparelho.abrir().verConta()).nivelPronto).toBe(true)
  })

  it('em segundo plano, a contagem espera a pessoa voltar', async () => {
    const motor = aparelho.abrir()
    await motor.entrar('steam')
    aparelho.estado.visivel = false
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    await new Promise((pronto) => setTimeout(pronto, 20))
    expect(await motor.verConta()).toMatchObject({ nome: 'Ana', nivelPronto: false })
    expect(await motor.verCarregamento()).toBeNull()
    aparelho.estado.visivel = true
    await motor.aoVoltar()
    expect((await motor.verConta()).nivelPronto).toBe(true)
  })

  it('mostra as conquistas sem a raridade e tenta de novo depois', async () => {
    aparelho.estado.semRaridade = true
    const motor = aparelho.abrir()
    await entrar(motor)
    expect(await motor.verColecao()).toMatchObject([{ nome: 'Luz', raridade: null }])
    aparelho.estado.semRaridade = false
    const outro = aparelho.abrir()
    await outro.atualizar()
    await vi.waitFor(async () => expect(await outro.verColecao()).toMatchObject([{ nome: 'Luz', raridade: 4.2 }]))
  })

  it('abre sem internet com o que já tinha e não busca de novo o que não mudou', async () => {
    const primeiro = aparelho.abrir()
    await entrar(primeiro)
    await primeiro.favoritarJogo('steam:10', true)
    aparelho.estado.semInternet = true
    const outro = aparelho.abrir()
    expect((await outro.listarJogos())[0]).toMatchObject({ nome: 'Farol', favorito: true })
    expect(await outro.verColecao()).toHaveLength(1)
    expect((await outro.atualizar()).ok).toBe(false)
    expect((await outro.verConta()).nome).toBe('Ana')

    aparelho.estado.semInternet = false
    aparelho.pedidos.length = 0
    await outro.aoVoltar()
    await new Promise((pronto) => setTimeout(pronto, 50))
    expect(aparelho.pedidos.sort()).toEqual(['/api/eu/canal', '/api/eu/conversas', '/api/eu/jogos', '/api/eu/partidas', '/api/eu/perfil', '/api/eu/retro', '/api/eu/servidores'])
    // Logo depois, voltar ao aplicativo não gasta nenhum pedido.
    await outro.aoVoltar()
    expect(aparelho.pedidos).toHaveLength(7)
  })

  it('continua ouvindo os avisos em segundo plano durante uma chamada', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    await vi.waitFor(() => expect(aparelho.soquetes).toHaveLength(1))
    const [soquete] = aparelho.soquetes
    await motor.mudarSala('Sala da galera')
    aparelho.estado.visivel = false
    motor.aoEsconder()
    expect(soquete!.close).not.toHaveBeenCalled()
    await motor.mudarSala(null)
    expect(soquete!.close).toHaveBeenCalled()
    expect(aparelho.celular.terminarChamada).toHaveBeenCalled()
  })

  it('mostra os servidores e os esquece ao sair', async () => {
    const motor = aparelho.abrir()
    const ouvinte = vi.fn()
    motor.aoMudarServidores(ouvinte)
    await entrar(motor)
    await vi.waitFor(() => expect(ouvinte).toHaveBeenCalled())
    expect(await motor.servidores.ver()).toMatchObject([{ nome: 'Galera', canais: [{ novas: 2 }] }])
    motor.aoEsconder()
    expect(await motor.servidores.ver()).toHaveLength(1)
    await motor.sair()
    expect(await motor.servidores.ver()).toEqual([])
  })

  it('ouve as conversas só com o aplicativo na frente', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    await vi.waitFor(() => expect(aparelho.soquetes).toHaveLength(1))
    expect(await motor.verConversas()).toMatchObject([{ amigo: 'b', novas: 1 }])
    // O registro no Firebase vem junto, e a pergunta do Android aparece uma vez só.
    expect(aparelho.celular.ligarAvisos).toHaveBeenCalledExactlyOnceWith({
      servidor: SERVIDOR,
      firebase: { projeto: 'p', remetente: '1', app: 'a', chave: 'c' }
    })
    await motor.pedirAvisos()
    await motor.pedirAvisos()
    expect(aparelho.celular.pedirAvisos).toHaveBeenCalledTimes(1)
    aparelho.estado.visivel = false
    motor.aoEsconder()
    expect(aparelho.soquetes[0]!.close).toHaveBeenCalled()
    expect(await motor.verConversas()).toHaveLength(1)
    aparelho.estado.visivel = true
    await motor.aoVoltar()
    await vi.waitFor(() => expect(aparelho.soquetes).toHaveLength(2))
    await motor.sair()
    expect(aparelho.soquetes[1]!.close).toHaveBeenCalled()
    expect(await motor.verConversas()).toEqual([])
  })

  it('entra mesmo sem a Steam entregar os jogos, e os busca quando a pessoa volta', async () => {
    aparelho.estado.steamFora = true
    const motor = aparelho.abrir()
    await motor.entrar('steam')
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    expect(aparelho.falhas).toEqual([])
    expect(await motor.verConta()).toMatchObject({ nome: 'Ana', jogosPrivados: false })
    expect(await motor.listarJogos()).toEqual([])
    aparelho.estado.steamFora = false
    await motor.aoVoltar()
    expect(await motor.listarJogos()).toHaveLength(2)
  })

  it('para de buscar em segundo plano e continua quando a pessoa volta', async () => {
    aparelho.estado.visivel = false
    const motor = aparelho.abrir()
    await motor.entrar('steam')
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    await new Promise((pronto) => setTimeout(pronto, 50))
    expect(aparelho.pedidos).toEqual(['/api/sessao', '/api/eu/perfil', '/api/eu/jogos', '/api/eu/retro'])
    aparelho.estado.visivel = true
    await motor.aoVoltar()
    expect(await motor.verColecao()).toHaveLength(1)
  })

  it('já abre com o RetroAchievements que a pessoa ligou no computador', async () => {
    aparelho.estado.retro = { usuario: '00ANA', chave: CHAVE }
    const motor = aparelho.abrir()
    await entrar(motor)
    await vi.waitFor(async () => expect((await motor.retro.ver()).conta?.nome).toBe('ana'))
    await vi.waitFor(async () => expect((await motor.verColecao()).filter((c) => c.fonte === 'retro')).toHaveLength(2))
  })

  it('abre a página do jogo na Steam', async () => {
    await aparelho.abrir().abrirJogo('steam:10')
    expect(aparelho.celular.abrirFora).toHaveBeenCalledWith({ endereco: 'https://store.steampowered.com/app/10' })
  })
})

describe('saída', () => {
  it('encerra a sessão no servidor ao sair, e não quando ela já venceu', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    expect(await motor.sairDosOutros()).toEqual({ ok: true })
    expect(aparelho.cofre.sessao).toBe('sessao-certa')
    await motor.sair()
    expect(aparelho.cofre.sessao).toBeNull()
    await vi.waitFor(() => expect(aparelho.estado.sessao).toBe('nenhuma'))

    await entrar(motor)
    aparelho.pedidos.length = 0
    aparelho.estado.vencida = true
    expect((await motor.atualizar()).ok).toBe(false)
    expect(aparelho.cofre.sessao).toBeNull()
    expect(aparelho.pedidos).not.toContain('/api/eu/sessao/encerrar')
  })

  it('liga outro login à conta aberta, junta as contas quando a pessoa confirma e desliga', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    aparelho.estado.deOutraConta = true
    await motor.entrar('google')
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
    expect(aparelho.estado.juntar).toBe(1)
    expect(aparelho.falhas).toEqual([])
    expect(aparelho.cofre.sessao).toBe('sessao-certa')

    expect(await motor.juntarContas()).toEqual({ ok: true })
    expect(aparelho.cofre.sessao).toBe('sessao-nova')
    expect((await motor.juntarContas()).ok).toBe(false)

    expect(await motor.desligarLogin('google')).toEqual({ ok: true })
    expect(aparelho.cofre.sessao).toBe('sessao-sem-google')
    expect((await motor.verConta()).nome).toBe('Ana')
    expect(await motor.listarJogos()).toHaveLength(2)
  })

  it('liga o serviço que mostra o jogo e, ao desligar, tira o jogo na hora', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    await motor.mostrarJogoAberto(true)
    expect(aparelho.celular.ligarJogoAberto).toHaveBeenCalledWith({ servidor: SERVIDOR })
    expect(aparelho.pedidos).not.toContain('/api/eu/celular')
    await motor.mostrarJogoAberto(false)
    expect(aparelho.celular.desligarJogoAberto).toHaveBeenCalled()
    expect(aparelho.pedidos).toContain('/api/eu/celular')
  })

  it('liga o serviço que mostra a música, apaga ao desligar e abre só o Spotify', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    expect(await motor.mostrarMusica(true)).toEqual({ ok: true })
    expect(aparelho.celular.ligarMusica).toHaveBeenCalledWith({ servidor: SERVIDOR })
    expect(aparelho.pedidos).not.toContain('/api/eu/musica')
    expect(await motor.mostrarMusica(false)).toEqual({ ok: true })
    expect(aparelho.celular.desligarMusica).toHaveBeenCalled()
    expect(aparelho.pedidos).toContain('/api/eu/musica')
    await motor.ouvirMusica({ nome: 'Maré', artista: 'Os Faróis', faixa: null })
    expect(aparelho.celular.abrirFora).toHaveBeenCalledWith({ endereco: 'https://open.spotify.com/search/Mar%C3%A9%20Os%20Far%C3%B3is' })
    expect(await motor.abrirRede('twitch', 'bia')).toEqual({ ok: true })
    expect(aparelho.celular.abrirFora).toHaveBeenLastCalledWith({ endereco: 'https://www.twitch.tv/bia' })
    expect((await motor.abrirRede('twitch', '../bia')).ok).toBe(false)
  })

  it('marca no Android os lembretes das partidas da pessoa, e os tira ao sair', async () => {
    const quando = '2030-01-01T20:30:00.000Z'
    const partida = { codigo: 'MARE2345', nome: 'Praia', jogo: { nome: 'Maré', appId: null }, quando, vagas: 4, lembrar: true, vai: true, pessoas: [] }
    aparelho.estado.partidas = [partida, { ...partida, codigo: 'NAOVOU22', vai: false }, { ...partida, codigo: 'SEMAVISO', lembrar: false }]
    const motor = aparelho.abrir()
    await entrar(motor)
    await vi.waitFor(() =>
      expect(aparelho.celular.marcarLembretes).toHaveBeenLastCalledWith({
        lembretes: [{ codigo: 'MARE2345', titulo: 'Praia', jogo: 'Maré', quando: Date.parse(quando) }]
      })
    )
    await motor.sair()
    expect(aparelho.celular.marcarLembretes).toHaveBeenLastCalledWith({ lembretes: [] })
  })

  it('apaga tudo do celular', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    await motor.sair()
    expect(aparelho.cofre.sessao).toBeNull()
    expect([...aparelho.disco.keys()]).toEqual(['favoritos-conta-1'])
    expect(await motor.listarJogos()).toEqual([])
  })

  it('acontece sozinha quando a sessão vence', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    aparelho.estado.vencida = true
    expect(await motor.atualizar()).toEqual({ ok: false, erro: 'Entre de novo com a Steam.' })
    expect((await motor.verConta()).nome).toBeNull()
  })

  it('não mistura os dados de duas contas, e devolve os favoritos a quem volta', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    await motor.favoritarJogo('steam:10', true)
    await motor.sair()
    aparelho.estado.steamId = '2'
    await entrar(motor)
    expect((await motor.listarJogos())[0]!.favorito).toBe(false)
    await motor.sair()
    aparelho.estado.steamId = '1'
    await entrar(motor)
    expect((await motor.listarJogos())[0]!.favorito).toBe(true)
  })
})

describe('versões', () => {
  it('compara as partes como números', () => {
    expect(maisNova('0.10.0', '0.9.9')).toBe(true)
    expect(maisNova('0.17.0', '0.17.0')).toBe(false)
    expect(maisNova('0.17.0', '1.0.0')).toBe(false)
  })

  it('acha a versão nova, baixa o APK e só instala com a permissão', async () => {
    const motor = aparelho.abrir()
    await motor.procurarAtualizacao()
    expect(await motor.verAtualizacao()).toMatchObject({ estado: 'disponivel', versao: '0.18.0', novidades: ['Uma novidade.'] })
    await motor.baixarAtualizacao()
    expect(aparelho.celular.baixarVersao).toHaveBeenCalledWith({ endereco: 'https://github.com/x/k.apk' })

    aparelho.celular.podeInstalar.mockResolvedValueOnce({ pode: false })
    expect((await motor.instalarAtualizacao()).ok).toBe(false)
    expect(aparelho.celular.pedirParaInstalar).toHaveBeenCalled()
    expect(aparelho.celular.instalarVersao).not.toHaveBeenCalled()
    expect(await motor.instalarAtualizacao()).toEqual({ ok: true })
  })

  it('mostra as novidades uma vez a quem atualizou, e não a quem acabou de instalar', async () => {
    expect((await aparelho.abrir().verNovidades()).mostrar).toBe(false)
    aparelho.estado.versao = '0.18.0'
    const motor = aparelho.abrir()
    expect(await motor.verNovidades()).toEqual({ versao: '0.18.0', itens: ['Agora no celular.'], anteriores: [{ versao: '0.1.0', itens: ['A primeira.'] }], mostrar: true })
    await motor.novidadesVistas()
    expect((await motor.verNovidades()).mostrar).toBe(false)
  })
})

describe('saves', () => {
  let drive: Awaited<ReturnType<typeof criarDrive>>
  beforeEach(async () => {
    drive = await criarDrive()
    aparelho.estado.drive = drive.endereco
    return () => drive.fechar()
  })
  /** Uma cópia feita por um computador. */
  const guardada = {
    id: '',
    name: 'Farol.zip',
    trashed: false,
    conteudo: Buffer.from('zip'),
    appProperties: { kymera: 'save', jogo: 'steam:10', nome: 'Farol', resumo: 'a', tamanho: '2048', arquivos: '1', tipo: 'automatica', raizes: 'winAppData' }
  }
  const ligar = async (motor: Motor) => {
    await motor.buscarProvedores()
    expect(await motor.saves.ligar()).toEqual({ ok: true })
    expect(aparelho.paginas.at(-1)!.pathname).toBe('/api/drive/ligar')
    expect((await motor.saves.ver()).drive).toBe('ligando')
    await motor.receberRetorno(`${RETORNO}?codigo=certo`)
  }

  it('mostra e apaga as cópias dos computadores, e continua ligado ao reabrir', async () => {
    drive.repetirEm('PC da sala', guardada)
    const motor = aparelho.abrir()
    await entrar(motor)
    await ligar(motor)
    const saves = await motor.saves.ver()
    expect(saves).toMatchObject({
      drive: 'ligado',
      email: 'ana@exemplo.com',
      jogos: [{ chave: 'steam:10', nome: 'Farol', copias: [{ computador: 'PC da sala', tamanho: 2048, serve: false }] }]
    })
    expect(aparelho.falhas).toEqual([])
    // A permissão do Drive não entra em uma conta nova nem vira um login.
    expect((await motor.verConta()).nome).toBe('Ana')

    const outra = aparelho.abrir()
    await outra.verConta()
    expect(await outra.saves.atualizar()).toEqual({ ok: true })
    const [copia] = (await outra.saves.ver()).jogos[0]!.copias
    expect(await outra.saves.apagar(copia!.id)).toEqual({ ok: true })
    expect((await outra.saves.ver()).jogos).toEqual([])
    expect(drive.copias()).toHaveLength(0)
  })

  it('mostra o progresso dos jogos do computador, e continua com ele sem internet', async () => {
    const registro = { chave: 'nome:vila', nome: 'Vila', origem: 'manual', dias: ['2026-01-01'], ultimaVez: '2026-01-01T20:00:00.000Z' }
    const guardar = (computador: string, jogo: object) =>
      drive.repetirEm(computador, {
        ...guardada,
        conteudo: Buffer.from(JSON.stringify({ computador, jogos: [{ ...registro, ...jogo }] })),
        appProperties: { kymera: 'progresso' }
      })
    guardar('PC da sala', { jogo: 'a', segundos: 7200, feitas: { 'horas-1': '2026-01-01T20:00:00.000Z' } })
    guardar('Notebook', { jogo: 'b', segundos: 3600, feitas: {} })
    const motor = aparelho.abrir()
    await entrar(motor)
    await ligar(motor)
    const vila = async (qual: Motor) => (await qual.listarJogos()).find((j) => j.id === 'nome:vila')
    expect(await vila(motor)).toMatchObject({ nome: 'Vila', origem: 'manual', segundosJogados: 10_800, conquistas: { feitas: 1, total: 10 } })
    expect(await motor.verColecao()).toContainEqual(expect.objectContaining({ jogo: 'nome:vila', nome: 'Primeiros passos' }))
    const lista = await motor.verConquistas('nome:vila')
    expect(lista.ok && lista.conquistas[1]).toMatchObject({ feita: false, falta: 'Faltam 2 h' })

    aparelho.estado.semInternet = true
    const outra = aparelho.abrir()
    await outra.verConta()
    expect(await vila(outra)).toBeDefined()
    await outra.saves.desligar()
    expect(await vila(outra)).toBeUndefined()
    expect([...aparelho.disco.keys()].filter((c) => c.startsWith('progresso-'))).toEqual([])
  })

  it('separa as contas, e apagar a conta esquece a permissão', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    await ligar(motor)
    await motor.sair()
    expect((await motor.saves.ver()).drive).toBe('desligado')
    expect((await motor.saves.ligar()).ok).toBe(false)
    await entrar(motor)
    expect((await motor.saves.ver()).drive).toBe('ligado')
    await motor.saves.desligar()
    expect([...aparelho.disco.keys()].filter((c) => c.startsWith('drive-'))).toEqual([])
  })

  it('avisa quando a permissão venceu ou quando a pessoa desiste', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    await motor.buscarProvedores()
    await motor.saves.ligar()
    motor.paginaFechada()
    expect((await motor.saves.ver()).drive).toBe('desligado')
    await ligar(motor)
    aparelho.estado.driveVencido = true
    const outra = aparelho.abrir()
    await outra.verConta()
    await outra.buscarProvedores()
    expect((await outra.saves.atualizar()).ok).toBe(false)
    expect(await outra.saves.ver()).toMatchObject({ drive: 'desligado', erro: 'Ligue o Google Drive de novo.' })
  })

  it('sai da conta quando recebe 401 em uma ação autenticada', async () => {
    const motor = aparelho.abrir()
    await entrar(motor)
    aparelho.estado.vencida = true
    expect((await motor.editarPerfil({ nome: 'Ana' })).ok).toBe(false)
    expect(aparelho.cofre.sessao).toBeNull()
  })
})
