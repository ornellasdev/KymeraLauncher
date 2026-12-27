import { useEffect, useState } from 'react'
import type { Carregamento } from '../../compartilhado/api'
import { acompanhar } from './acompanhar'

/** Andamento das conquistas que estão chegando, ou `null` quando não falta nada. */
export function useCarregamento(): Carregamento | null {
  const [carregamento, setCarregamento] = useState<Carregamento | null>(null)

  useEffect(() => {
    return acompanhar(
      () => window.kymera.verCarregamento(),
      (avisar) => window.kymera.aoMudarCarregamento(avisar),
      setCarregamento
    )
  }, [])

  return carregamento
}
