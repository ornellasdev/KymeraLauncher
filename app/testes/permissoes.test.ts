import { readdirSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { AcaoRegistrada, CargoNaTela, MembroNaTela, ServidorNaTela } from '../src/compartilhado/api'
import { GRUPOS_DO_CARGO, PERMISSOES, pode, podeSobre, somar, tem, TODAS, trocar } from '../src/compartilhado/permissoes'
import { descreverAcao, detalharAcao, NOMES_DAS_ACOES } from '../src/renderer/src/registro'

const MIGRACOES = '../servidor/supabase/migrations'
const banco = readdirSync(MIGRACOES).toSorted().map((nome) => readFileSync(`${MIGRACOES}/${nome}`, 'utf8')).join('\n')
const servidor = (mais: Partial<ServidorNaTela>) => ({ papel: 'membro', ...mais }) as ServidorNaTela
const membro = (mais: Partial<MembroNaTela>) => ({ papel: 'membro', eu: false, ...mais }) as MembroNaTela
const cargo = (posicao: number) => ({ posicao }) as CargoNaTela

it('cada permissão tem o mesmo número no servidor do Kymera', () => {
  // Vale a última versão da função.
  const lista = [...banco.matchAll(/create (?:or replace )?function public\.permissoes\([\s\S]*?array\[([^\]]+)\]/g)].at(-1)![1]!
  expect([...lista.matchAll(/'(\w+)'/g)].map((m) => m[1])).toEqual([...PERMISSOES])
  // Toda permissão aparece uma vez na tela do cargo.
  expect(GRUPOS_DO_CARGO.flatMap((g) => g.quais).toSorted()).toEqual(PERMISSOES.toSorted())
})

it('liga e desliga uma permissão sem mexer nas outras', () => {
  const duas = somar('enviar', 'banir')
  expect([tem(duas, 'banir'), tem(duas, 'expulsar')]).toEqual([true, false])
  expect(trocar(duas, 'banir', false)).toBe(somar('enviar'))
  expect(trocar(duas, 'banir', true)).toBe(duas)
  // Uma permissão que esta versão não conhece continua ligada.
  const futura = 2 ** 40 + duas
  expect(trocar(futura, 'banir', false)).toBe(2 ** 40 + somar('enviar'))
})

it('o canal vale mais que o servidor, e o papel só vale antes dos cargos', () => {
  expect(pode(servidor({ permissoes: TODAS }), 'enviar', { permissoes: 0 })).toBe(false)
  expect(pode(servidor({ permissoes: 0 }), 'enviar')).toBe(false)
  expect([pode(servidor({ papel: 'dono' }), 'banir'), pode(servidor({ papel: 'moderador' }), 'expulsar'), pode(servidor({}), 'criar_convite')]).toEqual([true, true, false])
})

it('só dá para agir sobre quem está abaixo', () => {
  const meu = servidor({ permissoes: somar('banir'), altura: 2 })
  const sobre = (m: Partial<MembroNaTela>, qual: 'banir' | 'expulsar' = 'banir') => podeSobre(meu, membro(m), qual)
  expect([sobre({ cargos: [cargo(1)] }), sobre({ cargos: [cargo(2), cargo(1)] }), sobre({ cargos: [], papel: 'dono' }), sobre({ cargos: [], eu: true }), sobre({ cargos: [] }, 'expulsar')])
    .toEqual([true, false, false, false, false])
})

it('conta o que mudou em cada linha do registro', () => {
  // Toda ação que o servidor grava tem um nome no filtro.
  const gravadas = [...banco.matchAll(/registrar\([^;]*?;/g)].flatMap((m) => [...m[0].matchAll(/'([a-z]+(?:_[a-z]+)+|apelido|castigo)'/g)].map((a) => a[1]!))
  expect(Object.keys(NOMES_DAS_ACOES).filter((acao) => !gravadas.includes(acao))).toEqual([])
  const linha = (acao: string, dados: AcaoRegistrada['dados'], mais = {}) => ({ id: 1, acao, em: '', motivo: '', quem: null, pessoa: { id: 'b', nome: 'Bia', avatar: null }, dados, ...mais })
  const mudou = linha('cargo_mudou', { cargo: 'Guarda', mudou: { nome: ['Novo', 'Guarda'], permissoes: [somar('enviar'), somar('banir')] } })
  expect(descreverAcao(mudou)).toBe('mudou o cargo Guarda')
  expect(detalharAcao(mudou)).toEqual(['Nome: de Novo para Guarda', 'Ligou: Banir membros', 'Desligou: Enviar mensagens'])
  expect(detalharAcao(linha('permissoes_do_canal', { canal: 'geral', permite: [somar('enviar'), 0], nega: [0, somar('reagir')] }))).toEqual(['Negou: Reagir', 'Voltou a seguir o servidor: Enviar mensagens'])
  expect(detalharAcao(linha('castigo', { minutos: 60 }, { motivo: 'Gritou' }))).toEqual(['Por 1 hora', 'Motivo: Gritou'])
  expect(detalharAcao(linha('convite_criado', { horas: 24 }))).toEqual(['Vale por 1 dia'])
  expect(descreverAcao(linha('acao_do_futuro', {}))).toBe('mexeu no servidor')
})
