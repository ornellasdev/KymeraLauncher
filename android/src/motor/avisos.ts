/** Quem quer saber quando algo muda. */
export class Avisos<T> {
  private readonly ouvintes = new Set<(valor: T) => void>()
  readonly ouvir = (avisar: (valor: T) => void) => {
    this.ouvintes.add(avisar)
    return () => void this.ouvintes.delete(avisar)
  }
  get alguemOuve(): boolean {
    return this.ouvintes.size > 0
  }
  enviar(valor: T): void {
    for (const avisar of this.ouvintes) avisar(valor)
  }
}
