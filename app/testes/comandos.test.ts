import { expect, it, vi } from 'vitest'
import type { AmigosNaTela, ConversaNaTela, JogoNaTela, ServidorNaTela } from '../src/compartilhado/api'
import { acharDestinos, juntarDestinos, vizinho } from '../src/renderer/src/buscaRapida'
import { acharComandos, COMANDO_DE_LIMPAR, COMANDO_DO_GIF, COMANDOS_DE_TEXTO, lerComando, separarPessoa } from '../src/renderer/src/comandos'

const comandos = [COMANDO_DO_GIF, COMANDO_DE_LIMPAR, ...COMANDOS_DE_TEXTO]
const mensagem = (texto: string) => {
  const lido = lerComando(texto, comandos)
  return lido?.comando.mensagem?.(lido.escrito)
}

it('os comandos de texto mudam a mensagem', () => {
  expect(mensagem('/shrug sei lá')).toBe('sei lá ¯\\_(ツ)_/¯')
  expect(mensagem('/tableflip')).toBe('(╯°□°)╯︵ ┻━┻')
  expect(mensagem('/me dança')).toBe('_dança_')
  expect(mensagem('/EU dança')).toBe('_dança_')
  expect(mensagem('/spoiler ele\nmorre')).toBe('||ele\nmorre||')
})

it('o que não é um comando vai como texto', () => {
  for (const texto of ['oi /gif', '/', '/nada', '/ gif', '//gif', '/home/user']) expect(lerComando(texto, comandos), texto).toBeNull()
})

it('acha pelo nome em português e pelo do Discord', () => {
  expect(acharComandos(comandos, 'pur').map((c) => c.nome)).toEqual(['limpar'])
  expect(acharComandos(comandos, '')).toHaveLength(comandos.length)
  const conversa = { abrirGifs: vi.fn(), abrirEnquete: vi.fn(), limpar: vi.fn() }
  for (const texto of ['/limpar 10', '/purge', '/limpar tudo']) {
    const { comando, escrito } = lerComando(texto, comandos)!
    void comando.fazer!(escrito, conversa)
  }
  expect(conversa.limpar.mock.calls).toEqual([[10], [null], [null]])
})

it('separa a pessoa do motivo', () => {
  expect(separarPessoa('<@a-1> fez spam')).toEqual({ id: 'a-1', resto: 'fez spam' })
  expect(separarPessoa('Ana')).toBeNull()
})

const canal = (id: number, nome: string, mais = {}) => ({ id, nome, tipo: 'texto', novas: 0, ...mais })
const servidores = [
  { id: 's1', nome: 'Farol', canais: [canal(1, 'geral', { novas: 3 }), canal(2, 'avisos', { mencoes: 1, novas: 1 }), canal(3, 'sala', { tipo: 'voz' }), canal(4, 'quieto', { novas: 9, silenciado: true })] },
  { id: 's2', nome: 'Geração', canais: [] }
] as unknown as ServidorNaTela[]
const amigos = [{ id: 'bia', nome: 'Bia' }, { id: 'caio', nome: 'Caio Gê' }] as AmigosNaTela['amigos']
const conversas = [{ amigo: 'caio', novas: 0 }] as ConversaNaTela[]
const destinos = juntarDestinos({ servidores, amigos, conversas, jogos: [{ id: 'j', nome: 'Gerador' }] as JogoNaTela[] })
const nomes = (busca: string) => acharDestinos(destinos, busca, conversas).map((d) => d.nome)

it('a busca-rápida mostra primeiro quem chamou a pessoa', () => {
  expect(nomes('')).toEqual(['avisos', 'geral', 'Caio Gê', 'Farol', 'Geração'])
  expect(nomes('ge')).toEqual(['geral', 'Geração', 'Gerador', 'Caio Gê'])
  expect(nomes('geracao')).toEqual(['Geração'])
})

it('a primeira letra escolhe o que procurar', () => {
  expect(nomes('#')).toEqual(['avisos', 'geral', 'quieto'])
  expect(nomes('!')).toEqual(['sala'])
  expect(nomes('*ge')).toEqual(['Geração'])
  expect(nomes('@')).toEqual(['Bia', 'Caio Gê'])
})

it('o vizinho dá a volta na lista', () => {
  expect([vizinho([1, 2, 3], 2, 1), vizinho([1, 2, 3], 0, -1), vizinho([1, 2, 3], -1, 1), vizinho([1, 2, 3], -1, -1), vizinho([], -1, 1)]).toEqual([1, 3, 1, 3, undefined])
  expect(vizinho([1, 2, 3], 0, 1, (n) => n === 3)).toBe(3)
  expect(vizinho([1, 2, 3], 0, 1, (n) => n === 9)).toBeUndefined()
})
