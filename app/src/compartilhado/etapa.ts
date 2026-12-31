import type { EtapaNaTela } from './api'

/** O login de uma conta com a verificação em duas etapas, que espera o código. */
export interface EtapaPendente extends Omit<EtapaNaTela, 'guard'> {
  bilhete: string
  /** O `id` diz ao celular se é ele que guarda a chave. */
  guard?: { id: string; numero: number | null }
}

export const etapaNaTela = ({ meio, para, aviso, guard }: EtapaPendente): EtapaNaTela => ({
  meio, para, aviso, guard: guard ? { numero: guard.numero } : null
})
