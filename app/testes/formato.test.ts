import { expect, it } from 'vitest'
import { formatarDesde, formatarTempo, formatarUltimaVez, iniciais, normalizar } from '../src/renderer/src/formato'

it('formata o tempo jogado', () => {
  expect(formatarTempo(59)).toBe('Menos de 1 min')
  expect(formatarTempo(3599)).toBe('59 min')
  expect(formatarTempo(7300)).toBe('2 h')
})

it('formata a última vez pelo dia do calendário', () => {
  const agora = new Date(2026, 5, 10, 0, 30)
  expect(formatarUltimaVez(null, agora)).toBe('Nunca jogado')
  expect(formatarUltimaVez(new Date(2026, 5, 10, 0, 5).toISOString(), agora)).toBe('Jogado hoje')
  expect(formatarUltimaVez(new Date(2026, 5, 9, 23, 50).toISOString(), agora)).toBe('Jogado ontem')
  expect(formatarUltimaVez(new Date(2026, 5, 7).toISOString(), agora)).toBe('Jogado há 3 dias')
  expect(formatarUltimaVez(new Date(2026, 0, 2).toISOString(), agora)).toBe('Jogado em 02/01/2026')
})

it('busca sem acentos e gera iniciais', () => {
  expect(normalizar('Ação Épica')).toBe('acao epica')
  expect(iniciais('Hollow Knight: Silksong')).toBe('HK')
  expect(iniciais('– Órbita')).toBe('Ó')
})

it('diz há quanto tempo o jogo está aberto', () => {
  const ha = (minutos: number) => formatarDesde(0, minutos * 60_000)
  // O relógio pode ter sido atrasado com o jogo aberto.
  expect([-5, 0.9, 1, 35, 60, 80, 1500].map(ha)).toEqual(['Começou agora', 'Começou agora', 'há 1 min', 'há 35 min', 'há 1 h', 'há 1 h 20 min', 'há 25 h'])
})
