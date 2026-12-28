import { useEffect, useState } from 'react'
import type { AtualizacaoNaTela } from '../../compartilhado/api'
import { acompanhar } from './acompanhar'

/** Atualização sempre em dia. É `null` até a primeira leitura terminar. */
export function useAtualizacao(): AtualizacaoNaTela | null {
  const [atualizacao, setAtualizacao] = useState<AtualizacaoNaTela | null>(null)

  useEffect(() => {
    return acompanhar(
      () => window.kymera.verAtualizacao(),
      (avisar) => window.kymera.aoMudarAtualizacao(avisar),
      setAtualizacao
    )
  }, [])

  return atualizacao
}
