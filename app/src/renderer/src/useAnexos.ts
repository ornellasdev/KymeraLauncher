import { useEffect, useState } from 'react'
import type { AnexosNaTela } from '../../compartilhado/api'
import { acompanhar } from './acompanhar'

/** O que o servidor deixa enviar além do texto. */
export function useAnexos(): AnexosNaTela {
  const [anexos, setAnexos] = useState<AnexosNaTela>({ imagens: false, gifs: false })

  useEffect(() => {
    return acompanhar(() => window.kymera.anexos.ver(), (avisar) => window.kymera.aoMudarAnexos(avisar), setAnexos)
  }, [])

  return anexos
}
