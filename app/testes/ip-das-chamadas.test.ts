import { beforeEach, expect, it, vi } from 'vitest'
import { ocultarIpDe, type OcultarIp } from '../src/renderer/src/voz/ip'

const ligadas: Record<string, boolean> = {}
vi.mock('../src/renderer/src/voz/ligacao', () => ({
  Ligacao: class {
    quer = { tela: null, camera: null }
    ligada = false
    constructor(
      readonly entrou: number,
      _chama: boolean,
      opcoes: { oculto: boolean; sinalizar(sinal: unknown): unknown }
    ) {
      opcoes.sinalizar(opcoes.oculto)
    }
    emudecer() {}
    ver() {}
    enviar() {}
    ajustarVolume() {}
    fechar() {}
  }
}))
vi.mock('../src/renderer/src/voz/aparelhos', () => ({
  abrirMicrofone: async () => ({ getAudioTracks: () => [{ enabled: true, stop() {} }], getTracks: () => [] }),
  criarMedidor: () => ({ medir: () => 0, fechar() {} }),
  explicarFalha: String
}))
vi.mock('../src/renderer/src/voz/efeitos', () => ({ acharEfeito: () => null, tocarEfeito() {} }))

const guardado = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (chave: string) => guardado.get(chave) ?? null, setItem: guardado.set.bind(guardado) })
beforeEach(() => {
  guardado.clear()
  for (const id in ligadas) delete ligadas[id]
})

const { Chamada } = await import('../src/renderer/src/voz/chamada')

/** Entra na sala com estas pessoas e conta de quem o IP ficou escondido. */
async function entrar(ocultar: OcultarIp, onde: { canal: number } | { amigo: string }, outras: string[], amigos: string[]) {
  const pessoa = (id: string, entrou: number) => ({ id, nome: id, avatar: null, mudo: false, surdo: false, tela: false, camera: false, entrou, eu: id === 'ana' })
  let pedido: { oculto: boolean } | null = null
  const chamada = new Chamada({
    api: {
      entrar: async (_: unknown, situacao: { oculto: boolean }) => {
        pedido = situacao
        return { ok: true, bilhete: 'b', rele: null, pessoas: [...outras.map((id) => pessoa(id, 1)), pessoa('ana', 2)], quando: 2 }
      },
      sinalizar: async (_: string, quem: string, _entrou: number, oculto: unknown) => void (ligadas[quem] = oculto as boolean),
      sair: async () => {}
    } as never,
    ocultarIp: () => ocultar,
    ehAmigo: (id) => amigos.includes(id),
    aoFalhar: (erro) => expect.fail(erro)
  })
  await chamada.entrar({ onde, nome: 'Sala' })
  await chamada.sair()
  return { exigeServidor: pedido!.oculto, escondido: { ...ligadas } }
}

it('em uma sala, liga direto só com os amigos', async () => {
  const sala = { canal: 1 }
  expect(await entrar('desconhecidos', sala, ['bia', 'duda'], ['bia'])).toEqual({ exigeServidor: true, escondido: { bia: false, duda: true } })
  expect(await entrar('todos', sala, ['bia', 'duda'], ['bia'])).toEqual({ exigeServidor: true, escondido: { bia: true, duda: true } })
  expect(await entrar('ninguem', sala, ['bia', 'duda'], ['bia'])).toEqual({ exigeServidor: false, escondido: { bia: false, duda: false } })
})

it('ligando para um amigo, vai direto mesmo antes de a lista de amigos chegar', async () => {
  expect(await entrar('desconhecidos', { amigo: 'bia' }, ['bia'], [])).toEqual({ exigeServidor: false, escondido: { bia: false } })
  expect(await entrar('todos', { amigo: 'bia' }, ['bia'], ['bia'])).toEqual({ exigeServidor: true, escondido: { bia: true } })
})

it('mantém a escolha de quem já mostrava o IP', () => {
  expect(ocultarIpDe()).toBe('desconhecidos')
  guardado.set('ocultar-ip', 'nao')
  expect(ocultarIpDe()).toBe('ninguem')
  guardado.set('ocultar-ip', 'todos')
  expect(ocultarIpDe()).toBe('todos')
})
