import { useEffect, useState } from 'react'
import type { RetroNaTela } from '../../compartilhado/api'
import { acompanhar } from './acompanhar'

/** RetroAchievements sempre atualizado. É `null` até a primeira leitura terminar. */
export function useRetro(): RetroNaTela | null {
  const [retro, setRetro] = useState<RetroNaTela | null>(null)

  useEffect(() => {
    return acompanhar(() => window.kymera.retro.ver(), (avisar) => window.kymera.aoMudarRetro(avisar), setRetro)
  }, [])

  return retro
}
