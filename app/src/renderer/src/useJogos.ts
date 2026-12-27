import { useEffect, useState } from 'react'
import type { JogoNaTela } from '../../compartilhado/api'
import { acompanhar } from './acompanhar'

/** Biblioteca sempre atualizada. É `null` até a primeira leitura terminar. */
export function useJogos(): JogoNaTela[] | null {
  const [jogos, setJogos] = useState<JogoNaTela[] | null>(null)

  useEffect(() => {
    return acompanhar(() => window.kymera.listarJogos(), (avisar) => window.kymera.aoMudarJogos(avisar), setJogos)
  }, [])

  return jogos
}
