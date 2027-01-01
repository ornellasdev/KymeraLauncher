import { ShieldAlert, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ApiDoGuard, GuardNaTela, RespostaDoGuard, ResultadoCom } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { Dialogo } from './Dialogo'

const ESPERA_MS = 3_000
/** Enquanto um pedido está na tela, para ele sumir se a pessoa entrar de outro jeito. */
const REVER_MS = 10_000

/** `null` no computador e até o celular ler o que guarda. */
export function useGuard(guard: ApiDoGuard | null): GuardNaTela | null {
  const [lido, setLido] = useState<GuardNaTela | null>(null)
  useEffect(() => {
    if (!guard) return
    void guard.ver().then(setLido, (erro) => console.error('Kymera Guard:', erro))
    return guard.aoMudar(setLido)
  }, [guard])
  return lido
}

/** Pergunta ao servidor, até ele dizer, se o celular já respondeu. */
export function useRespostaDoGuard(ligado: boolean): RespostaDoGuard {
  const [resposta, setResposta] = useState<RespostaDoGuard>('esperando')
  useEffect(() => {
    if (!ligado) return
    let espera: ReturnType<typeof setTimeout>
    let saiu = false
    const conferir = async () => {
      const nova = await window.kymera.conferirGuard()
      if (saiu) return
      if (nova === 'esperando') espera = setTimeout(conferir, ESPERA_MS)
      else setResposta(nova)
    }
    espera = setTimeout(conferir, ESPERA_MS)
    return () => {
      saiu = true
      clearTimeout(espera)
    }
  }, [ligado])
  return resposta
}

function Codigo({ guard, id, nome }: { guard: ApiDoGuard; id: string; nome: string }) {
  const [agora, setAgora] = useState<{ codigo: string; faltam: number } | null>(null)
  useEffect(() => {
    let saiu = false
    const ver = () => void guard.verCodigo(id).then((novo) => !saiu && setAgora(novo))
    ver()
    const relogio = setInterval(ver, 1000)
    return () => {
      saiu = true
      clearInterval(relogio)
    }
  }, [guard, id])
  if (!agora) return null
  return (
    <li>
      <span>{nome}</span>
      <strong>{`${agora.codigo.slice(0, 3)} ${agora.codigo.slice(3)}`}</strong>
      <progress max={30} value={agora.faltam} aria-label={t('Tempo até o próximo código')} />
      <small>{agora.faltam === 1 ? t('Muda em 1 segundo') : t('Muda em {n} segundos', { n: agora.faltam })}</small>
    </li>
  )
}

/** Os códigos deste celular, que funcionam sem internet. */
export function CodigosDoGuard({ guard, contas }: { guard: ApiDoGuard; contas: GuardNaTela['contas'] }) {
  return (
    <>
      <p>{t('Digite este código onde você está entrando. Nunca o passe a ninguém, nem a quem disser que é do Kymera.')}</p>
      <ul className="codigos-do-guard">
        {contas.map(({ id, nome }) => (
          <Codigo key={id} guard={guard} id={id} nome={nome} />
        ))}
      </ul>
    </>
  )
}

function DialogoDosCodigos({ guard, contas, aoFechar }: { guard: ApiDoGuard; contas: GuardNaTela['contas']; aoFechar: () => void }) {
  return (
    <Dialogo titulo={t('Kymera Guard')} confirmar={t('Fechar')} cancelar={null} aoConfirmar={async () => ({ ok: true })} aoFechar={aoFechar}>
      <CodigosDoGuard guard={guard} contas={contas} />
    </Dialogo>
  )
}

/** Abre os códigos. Com `id`, só os de uma conta. Some em um celular que não protege nenhuma. */
export function BotaoDosCodigos({ guard, id }: { guard: ApiDoGuard; id?: string }) {
  const [aberto, setAberto] = useState(false)
  const contas = useGuard(guard)?.contas.filter((c) => !id || c.id === id) ?? []
  if (contas.length === 0) return null
  return (
    <>
      <button type="button" className="secundario codigo-do-guard" onClick={() => setAberto(true)}>
        {!id && <ShieldCheck aria-hidden size={18} />}
        {id ? t('Ver código') : t('Código do Kymera Guard')}
      </button>
      {aberto && <DialogoDosCodigos guard={guard} contas={contas} aoFechar={() => setAberto(false)} />}
    </>
  )
}

interface PropsDosPedidos {
  guard: ApiDoGuard
  /** Os que a pessoa fechou sem responder. Continuam na tela do Kymera Guard. */
  deixados: string[]
  aoDeixar: (pedido: string) => void
}

/** Os logins que esperam a resposta deste celular, um de cada vez, por cima de qualquer tela. */
export function PedidosDoGuard({ guard, deixados, aoDeixar }: PropsDosPedidos) {
  const [resposta, setResposta] = useState<ResultadoCom<{ situacao: 'aprovado' | 'recusado' }> | null>(null)
  const [enviando, setEnviando] = useState(false)
  const pedidos = useGuard(guard)?.pedidos ?? []
  const pedido = pedidos.find((p) => !deixados.includes(p.id))
  const esperando = pedidos.length > 0
  useEffect(() => {
    if (!esperando) return
    const relogio = setInterval(() => void guard.buscar(), REVER_MS)
    return () => clearInterval(relogio)
  }, [guard, esperando])

  if (resposta) {
    const texto = !resposta.ok
      ? resposta.erro
      : resposta.situacao === 'aprovado'
        ? t('Pronto. A sua conta está abrindo no outro aparelho.')
        : t('Ninguém entrou. Se não era você, alguém sabe a sua senha da Steam, do Google ou do e-mail. Troque-a agora.')
    return (
      <Dialogo
        key="resposta"
        titulo={!resposta.ok ? t('Não deu certo') : resposta.situacao === 'aprovado' ? t('Login aprovado') : t('Login recusado')}
        confirmar={t('Fechar')}
        cancelar={null}
        aoConfirmar={async () => ({ ok: true })}
        aoFechar={() => setResposta(null)}
      >
        <p role="status">{texto}</p>
      </Dialogo>
    )
  }
  if (!pedido) return null
  const responder = async (numero: number | null) => {
    setEnviando(true)
    try {
      setResposta(await guard.responder(pedido.id, numero))
    } finally {
      setEnviando(false)
    }
  }
  return (
    <Dialogo key={pedido.id} titulo={t('É você entrando?')} confirmar={null} comX aoFechar={() => aoDeixar(pedido.id)}>
      <p>
        {pedido.de === 'computador'
          ? t('Um computador quer entrar na sua conta. Toque no número que aparece na tela dele.')
          : pedido.de === 'celular'
            ? t('Outro celular quer entrar na sua conta. Toque no número que aparece na tela dele.')
            : t('Alguém quer entrar na sua conta. Toque no número que aparece na tela do login.')}
      </p>
      <div className="numeros-do-guard">
        {pedido.opcoes.map((numero) => (
          <button key={numero} type="button" className="secundario" disabled={enviando} onClick={() => void responder(numero)}>
            {numero}
          </button>
        ))}
      </div>
      <button type="button" className="perigo" disabled={enviando} onClick={() => void responder(null)}>
        <ShieldAlert aria-hidden size={18} />
        {t('Não sou eu')}
      </button>
    </Dialogo>
  )
}
