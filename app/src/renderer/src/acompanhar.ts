/**
 * Lê o valor de agora e recebe os próximos. O Electron pode entregar a resposta da leitura depois de um aviso mais
 * novo, e ela não pode valer por cima dele. Devolve como parar.
 */
export function acompanhar<T>(
  ver: () => Promise<T>,
  ouvir: (avisar: (valor: T) => void) => () => void,
  receber: (valor: T) => void
): () => void {
  let avisado = false
  const cancelar = ouvir((valor) => {
    avisado = true
    receber(valor)
  })
  void ver().then((valor) => {
    if (!avisado) receber(valor)
  })
  return () => {
    avisado = true
    cancelar()
  }
}

/** Busca quantas vezes for preciso, e só a resposta do último pedido vale. Uma mais velha pode chegar depois. */
export function soOUltimo<T>(ver: () => Promise<T>, receber: (valor: T) => void): { buscar(): void; parar(): void } {
  let vez = 0
  return {
    buscar: () => {
      const esta = ++vez
      void ver().then((valor) => {
        if (esta === vez) receber(valor)
      })
    },
    parar: () => void vez++
  }
}
