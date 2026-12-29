import { useGuardado } from '../useGuardado'
import { t } from '../../../compartilhado/idioma'

const CHAVE = 'ocultar-ip'

/** De quem o IP fica escondido nas chamadas. */
export type OcultarIp = 'desconhecidos' | 'todos' | 'ninguem'

/** Até a 0.49.1 só existiam `nao` e nada guardado, que era esconder de todos. */
const GUARDADAS: Record<string, OcultarIp> = { nao: 'ninguem', todos: 'todos' }
const ler = (guardada: string | null): OcultarIp => GUARDADAS[guardada ?? ''] ?? 'desconhecidos'

/** A escolha deste aparelho. Sem nenhuma, só os amigos se ligam direto. */
export const ocultarIpDe = () => ler(localStorage.getItem(CHAVE))

export const OPCOES_DO_IP: Record<OcultarIp, string> = {
  desconhecidos: t('De quem não é meu amigo'),
  todos: t('De todos'),
  ninguem: t('De ninguém')
}

export const EXPLICACAO_DO_IP: Record<OcultarIp, string> = {
  desconhecidos: t('Com amigos, a chamada vai direto e demora menos, mas eles podem descobrir o seu IP. Com outras pessoas, ela passa por um servidor no meio, que o esconde. Vale a partir da próxima.'),
  todos: t('A chamada sempre passa por um servidor no meio, então demora mais. Se ele falhar, ela não conecta. Vale a partir da próxima.'),
  ninguem: t('A chamada vai direto e demora menos, mas quem estiver nela pode descobrir o seu IP. Vale a partir da próxima.')
}

export function useOcultarIp(): [OcultarIp, (de: OcultarIp) => void] {
  const [guardada, guardar] = useGuardado(CHAVE)
  return [ler(guardada), (de) => guardar(de === 'desconhecidos' ? null : de === 'ninguem' ? 'nao' : de)]
}
