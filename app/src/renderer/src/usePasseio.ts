import { useCallback, useEffect, useState } from 'react'
import type { ContaNaTela } from '../../compartilhado/api'
import { daConta } from './useGuardado'

/** Diz que a pessoa passou pela tela de login. Fica guardado porque o Android pode fechar o Kymera durante o login. */
const NA_ENTRADA = 'passeio-na-entrada'

export interface Passeio {
  aberto: boolean
  passo: number
  irPara: (passo: number) => void
  abrir: () => void
  fechar: () => void
}

/**
 * O tutorial guiado abre no primeiro login de cada conta neste aparelho e volta até a pessoa terminar ou pular. Quem já
 * estava na conta ao atualizar o Kymera não o vê.
 */
export function usePasseio(conta: ContaNaTela | null): Passeio {
  const fora = conta !== null && conta.nome === null
  const chave = conta && !fora ? daConta('passeio', conta.id) : null
  const [aberto, setAberto] = useState(false)
  const [passo, setPasso] = useState(0)

  useEffect(() => {
    setPasso(0)
    if (fora) localStorage.setItem(NA_ENTRADA, 'sim')
    if (chave && localStorage.getItem(NA_ENTRADA) !== null) {
      localStorage.removeItem(NA_ENTRADA)
      if (localStorage.getItem(chave) === null) localStorage.setItem(chave, 'falta')
    }
    setAberto(chave !== null && localStorage.getItem(chave) === 'falta')
  }, [fora, chave])

  return {
    aberto,
    passo,
    irPara: setPasso,
    abrir: useCallback(() => {
      setPasso(0)
      setAberto(true)
    }, []),
    fechar: useCallback(() => {
      if (chave) localStorage.setItem(chave, 'visto')
      setAberto(false)
    }, [chave])
  }
}
