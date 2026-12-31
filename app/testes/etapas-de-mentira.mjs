/** Código que vale agora, no e-mail e no aplicativo autenticador. */
export const CODIGO = '654321'
export const RESERVA = 'ABCD-EFGH-JK23'
const RESERVAS = [RESERVA, ...['2345', '6789', 'BCDF', 'GHJK', 'LMNP', 'QRST', 'VWXY'].map((r) => `WXYZ-${r}-MNPQ`)]
const CHAVE = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'

/** Imita a verificação em duas etapas, que começa desligada. */
export function criarEtapas() {
  const estado = { meio: null, para: null, reservas: 0, dono: true, email: true, guard: null }
  /** O número que a tela do login mostra, e o que o celular respondeu. */
  const NUMERO = 47
  let resposta = 'esperando'
  const pedidos = []
  const errado = { erro: 'Código errado ou vencido. Confira ou peça outro.' }
  const ligar = (mudancas) => {
    Object.assign(estado, mudancas, { reservas: RESERVAS.length })
    return { reservas: RESERVAS }
  }
  return {
    estado,
    /** O que falta para entrar, ou `null`. */
    pedir: () => estado.meio && { erro: 'Esta conta tem a verificação em duas etapas. Atualize o Kymera para entrar.', etapa: { bilhete: 'bilhete', meio: estado.meio, para: estado.para, aviso: null, ...(estado.guard && { guard: { id: estado.guard.id, numero: NUMERO } }) } },
    /** O celular aprova ou recusa o login. */
    responderPeloCelular: (nova) => (resposta = nova),
    /** Outro aparelho tenta entrar. */
    tentarEntrar: (id = 'p1') => pedidos.push({ id, opcoes: [83, NUMERO, 12], de: 'computador', em: new Date().toISOString() }),
    /** `/sessao/etapa/guard`. */
    conferirGuard: () => (resposta === 'aprovado' ? { token: 'sessao-certa' } : { situacao: resposta }),
    /** `/sessao/etapa`. */
    passar: ({ bilhete, codigo }) => (bilhete === 'bilhete' && [CODIGO, RESERVA].includes(codigo) ? { token: 'sessao-certa' } : errado),
    /** As rotas de `/eu`. `null` se o caminho não for daqui. */
    responder(metodo, caminho, corpo) {
      if (!caminho.startsWith('/duas-etapas')) return null
      if (caminho === '/duas-etapas/pedidos') return { guard: estado.guard?.id ?? null, pedidos, hora: Date.now() }
      if (metodo === 'GET') return estado
      const acao = caminho.slice('/duas-etapas'.length)
      if (acao.startsWith('/pedidos/')) {
        pedidos.splice(0)
        return { situacao: corpo.numero === NUMERO ? 'aprovado' : 'recusado' }
      }
      if (acao === '/codigo') return { ok: true }
      if (acao === '/confirmar') return estado.guard || [CODIGO, RESERVA].includes(corpo.codigo) ? { prova: 'prova' } : errado
      if (estado.meio && corpo.prova !== 'prova') return { erro: 'Confirme a verificação atual antes de mudar.' }
      if (acao === '/email') return { ok: true }
      if (acao === '/app') return { chave: CHAVE, endereco: `otpauth://totp/Kymera%3AAna?secret=${CHAVE}&issuer=Kymera`, pedido: 'pedido', guard: 'guard-1', hora: Date.now() }
      if (acao === '/reservas') return ligar({})
      if (acao === '/desligar') {
        Object.assign(estado, { meio: null, para: null, reservas: 0, guard: null })
        return { ok: true }
      }
      if (corpo.aparelho) return /^\d{6}$/.test(corpo.codigo) ? ligar({ meio: 'app', para: null, guard: { id: 'guard-1', aparelho: corpo.aparelho } }) : errado
      if (corpo.codigo !== CODIGO) return errado
      return ligar(acao === '/app/ligar' ? { meio: 'app', para: null, guard: null } : { guard: null, meio: 'email', para: `${corpo.email[0]}•••@${corpo.email.split('@')[1]}` })
    }
  }
}
