/** Código que vale agora, no e-mail e no aplicativo autenticador. */
export const CODIGO = '654321'
export const RESERVA = 'ABCD-EFGH-JK23'
const RESERVAS = [RESERVA, ...['2345', '6789', 'BCDF', 'GHJK', 'LMNP', 'QRST', 'VWXY'].map((r) => `WXYZ-${r}-MNPQ`)]
const CHAVE = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

/** Imita a verificação em duas etapas, que começa desligada. */
export function criarEtapas() {
  const estado = { meio: null, para: null, reservas: 0, dono: true, email: true }
  const errado = { erro: 'Código errado ou vencido. Confira ou peça outro.' }
  const ligar = (mudancas) => {
    Object.assign(estado, mudancas, { reservas: RESERVAS.length })
    return { reservas: RESERVAS }
  }
  return {
    estado,
    /** O que falta para entrar, ou `null`. */
    pedir: () => estado.meio && { erro: 'Esta conta tem a verificação em duas etapas. Atualize o Kymera para entrar.', etapa: { bilhete: 'bilhete', meio: estado.meio, para: estado.para, aviso: null } },
    /** `/sessao/etapa`. */
    passar: ({ bilhete, codigo }) => (bilhete === 'bilhete' && [CODIGO, RESERVA].includes(codigo) ? { token: 'sessao-certa' } : errado),
    /** As rotas de `/eu`. `null` se o caminho não for daqui. */
    responder(metodo, caminho, corpo) {
      if (!caminho.startsWith('/duas-etapas')) return null
      if (metodo === 'GET') return estado
      const acao = caminho.slice('/duas-etapas'.length)
      if (acao === '/codigo') return { ok: true }
      if (acao === '/confirmar') return [CODIGO, RESERVA].includes(corpo.codigo) ? { prova: 'prova' } : errado
      if (estado.meio && corpo.prova !== 'prova') return { erro: 'Confirme a verificação atual antes de mudar.' }
      if (acao === '/email') return { ok: true }
      if (acao === '/app') return { chave: CHAVE, endereco: `otpauth://totp/Kymera%3AAna?secret=${CHAVE}&issuer=Kymera`, pedido: 'pedido' }
      if (acao === '/reservas') return ligar({})
      if (acao === '/desligar') {
        Object.assign(estado, { meio: null, para: null, reservas: 0 })
        return { ok: true }
      }
      if (corpo.codigo !== CODIGO) return errado
      return ligar(acao === '/app/ligar' ? { meio: 'app', para: null } : { meio: 'email', para: `${corpo.email[0]}•••@${corpo.email.split('@')[1]}` })
    }
  }
}
