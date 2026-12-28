import { expect, it, vi } from 'vitest'
import { acompanhar, soOUltimo } from '../src/renderer/src/acompanhar'

it('não troca um aviso novo pela leitura que chegou atrasada', async () => {
  let responder = (_: string) => {}
  let avisar = (_: string) => {}
  const receber = vi.fn()
  const comecar = () =>
    acompanhar<string>(
      () => new Promise((pronto) => (responder = pronto)),
      (ouvinte) => {
        avisar = ouvinte
        return () => {}
      },
      receber
    )

  comecar()
  avisar('novo')
  responder('antigo')
  await Promise.resolve()
  expect(receber.mock.calls).toEqual([['novo']])

  receber.mockClear()
  comecar()
  responder('primeiro')
  await Promise.resolve()
  avisar('segundo')
  expect(receber.mock.calls).toEqual([['primeiro'], ['segundo']])

  receber.mockClear()
  comecar()()
  responder('depois de fechar')
  await Promise.resolve()
  expect(receber).not.toHaveBeenCalled()
})

it('só vale a resposta do último pedido', async () => {
  const respostas: ((valor: string) => void)[] = []
  const receber = vi.fn()
  const { buscar, parar } = soOUltimo<string>(() => new Promise((pronto) => respostas.push(pronto)), receber)
  buscar()
  buscar()
  respostas[1]!('novo')
  respostas[0]!('antigo')
  await Promise.resolve()
  expect(receber.mock.calls).toEqual([['novo']])
  buscar()
  parar()
  respostas[2]!('depois de fechar')
  await Promise.resolve()
  expect(receber).toHaveBeenCalledOnce()
})
