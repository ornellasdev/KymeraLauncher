import { createContext, useContext, useEffect, useState } from 'react'
import type { JogoNaTela, PartidaNaTela } from '../../compartilhado/api'
import { soOUltimo } from './acompanhar'

/** O que já vem preenchido em uma partida nova. */
export interface Rascunho {
  /** Nome do jogo. */
  jogo?: string
  /** Ids de amigos. */
  amigos?: string[]
  /** Canal de texto que recebe o convite. */
  canal?: number
}

/** Partidas da pessoa e as dos servidores dela, enquanto uma lista estiver na tela. É `null` até chegarem. */
export function useListaDePartidas(): PartidaNaTela[] | null {
  const [partidas, setPartidas] = useState<PartidaNaTela[] | null>(null)
  useEffect(() => {
    const { buscar, parar } = soOUltimo(() => window.kymera.partidas.listar(), setPartidas)
    buscar()
    const cancelar = [
      window.kymera.aoMudarPartidas((lista) => {
        // Uma busca que ainda não voltou é de antes desta lista.
        parar()
        setPartidas(lista)
      }),
      window.kymera.aoMudarPartida(buscar)
    ]
    return () => {
      parar()
      for (const cancelarAviso of cancelar) cancelarAviso()
    }
  }, [])
  return partidas
}

/** As partidas podem ser criadas e abertas de qualquer tela. */
export const ContextoDasPartidas = createContext<{
  jogos: JogoNaTela[]
  /** Abre a tela de criar. */
  criar: (rascunho?: Rascunho) => void
}>({ jogos: [], criar: () => {} })
export const usePartidas = () => useContext(ContextoDasPartidas)
