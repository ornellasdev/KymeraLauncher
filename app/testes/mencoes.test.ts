import { expect, it } from 'vitest'
import type { Citados } from '../src/compartilhado/api'
import { codificar, decodificar, partirTexto, textoCorrido } from '../src/compartilhado/mencoes'
import { acharMencoes, citadosEm, type OpcaoDeMencao } from '../src/renderer/src/mensagens'

const ANA = '11111111-1111-4111-8111-111111111111'
const CLARA = '22222222-2222-4222-8222-222222222222'
const ana = { nome: 'Ana', codigo: `<@${ANA}>` }
const clara = { nome: 'Ana Clara', codigo: `<@${CLARA}>` }
const guias = { nome: 'Guias (RJ)', codigo: '<@&7>' }
const citados: Citados = { pessoas: { [ANA]: 'Ana', [CLARA]: 'Ana Clara' }, cargos: { 7: { nome: 'Guias (RJ)', cor: '#e67e22' } } }

it('troca cada nome pelo código, com o mais comprido primeiro', () => {
  expect(codificar('@Ana Clara e @Ana, chamem @Guias (RJ)!', [ana, clara, guias])).toBe(`<@${CLARA}> e <@${ANA}>, chamem <@&7>!`)
})

it('não confunde um e-mail nem o começo de outra palavra com uma menção', () => {
  for (const texto of ['oi@Ana.com', '@Anabela', 'Ana', '@Bia']) expect(codificar(texto, [ana, clara])).toBe(texto)
})

it('com dois nomes iguais, vale o primeiro da lista', () => {
  expect(codificar('@Ana', [{ nome: 'Ana', codigo: '<@outra>' }, ana])).toBe('<@outra>')
})

it('editar mostra os nomes, e salvar sem mudar devolve o mesmo texto', () => {
  const guardado = `<@${ANA}>, chame os <@&7> e <@&99>. @everyone`
  const { texto, citaveis } = decodificar(guardado, citados)
  expect(texto).toBe('@Ana, chame os @Guias (RJ) e <@&99>. @everyone')
  expect(codificar(texto, citaveis)).toBe(guardado)
})

it('separa as menções do texto, e @everyone só vale se chamou mesmo', () => {
  const texto = `<@${ANA}> @here, fulano@everyone <@&99>`
  expect(partirTexto(texto, citados, true)).toEqual([
    { tipo: 'pessoa', texto: '@Ana', id: ANA },
    { tipo: 'texto', texto: ' ' },
    { tipo: 'todos', texto: '@here' },
    { tipo: 'texto', texto: ', fulano@everyone ' },
    { tipo: 'cargo', texto: '@cargo apagado', cor: null }
  ])
  expect(partirTexto('@here!')).toEqual([{ tipo: 'texto', texto: '@here!' }])
  expect(textoCorrido(texto, citados)).toBe('@Ana @here, fulano@everyone @cargo apagado')
})

it('a lista acha pelo começo do nome, sem acentos, e depois pelas outras palavras', () => {
  const opcoes: OpcaoDeMencao[] = [
    { tipo: 'pessoa', ...clara },
    { tipo: 'pessoa', nome: 'Capitão', codigo: '<@c>', detalhe: 'Cláudio' },
    { tipo: 'cargo', ...guias, cor: '#e67e22', detalhe: 'Avisa quem tem este cargo' }
  ]
  const nomes = (busca: string) => acharMencoes(opcoes, busca).map((o) => o.nome)
  expect(nomes('cla')).toEqual(['Capitão', 'Ana Clara'])
  expect(nomes('avisa')).toEqual([])
  expect(nomes('')).toHaveLength(3)
  expect(citadosEm(opcoes).cargos).toEqual(citados.cargos)
})
