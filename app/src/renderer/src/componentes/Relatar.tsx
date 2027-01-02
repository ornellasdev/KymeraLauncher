import { Bug } from 'lucide-react'
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { LETRAS_NO_RELATO, TELAS_DO_RELATO, type Resultado, type TelaDoRelato } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { Dialogo } from './Dialogo'

export const NOMES_DAS_TELAS: Record<TelaDoRelato, string> = {
  inicio: t('Início'),
  biblioteca: t('Biblioteca'),
  jogo: t('Página de um jogo'),
  social: t('Social e amigos'),
  conversa: t('Conversa'),
  partidas: t('Partidas e jogos em comum'),
  servidores: t('Servidores'),
  chamada: t('Chamada ou transmissão de tela'),
  conquistas: t('Conquistas'),
  saves: 'Saves',
  perfil: t('Perfil'),
  backlog: t('Backlog'),
  guard: 'Kymera Guard',
  configuracoes: t('Configurações'),
  ajuda: t('Ajuda'),
  administracao: t('Administração'),
  overlay: 'Overlay',
  outra: t('Outro lugar')
}

/** Abre o relato já na tela em que a pessoa está. */
const ContextoDoRelato = createContext<(() => void) | null>(null)

interface Props {
  /** Sem conta, o relato vai para a página pública. */
  entrou: boolean
  /** O que está aberto agora. */
  tela: TelaDoRelato
  aoFalhar: (erro: string) => void
  children: ReactNode
}

export function ProvedorDeRelato({ entrou, tela, aoFalhar, children }: Props) {
  const [onde, setOnde] = useState<TelaDoRelato | null>(null)
  const abrir = useMemo(() => () => (entrou ? setOnde(tela) : void abrirPublico(aoFalhar)), [entrou, tela, aoFalhar])
  return (
    <ContextoDoRelato value={abrir}>
      {children}
      {onde && <DialogoRelatar tela={onde} aoFechar={() => setOnde(null)} />}
    </ContextoDoRelato>
  )
}

const abrirPublico = async (aoFalhar: (erro: string) => void) => {
  const r = await window.kymera.relatos.abrirPublico()
  if (!r.ok) aoFalhar(r.erro)
}

/** O botão que fica no alto de todas as telas. */
export function BotaoRelatar({ noPasseio }: { noPasseio?: string }) {
  const abrir = useContext(ContextoDoRelato)
  return (
    abrir && (
      <button type="button" className="icone" aria-label={t('Relatar bug')} title={t('Relatar bug')} data-passeio={noPasseio} onClick={abrir}>
        <Bug aria-hidden size={22} />
      </button>
    )
  )
}

/** O mesmo, dentro do menu das telas em que o alto não tem espaço. */
export function OpcaoRelatar() {
  const abrir = useContext(ContextoDoRelato)
  return (
    abrir && (
      <button type="button" onClick={abrir}>
        {t('Relatar bug')}
      </button>
    )
  )
}

/** Na tela de login ainda não há uma conta para mandar o relato. */
export function RelatarNaEntrada({ aoFalhar }: { aoFalhar: (erro: string) => void }) {
  return (
    <button type="button" className="relatar-na-entrada" onClick={() => void abrirPublico(aoFalhar)}>
      <Bug aria-hidden size={18} />
      {t('Relatar bug')}
    </button>
  )
}

function DialogoRelatar({ tela, aoFechar }: { tela: TelaDoRelato; aoFechar: () => void }) {
  const [onde, setOnde] = useState(tela)
  const [texto, setTexto] = useState('')
  const [enviado, setEnviado] = useState(false)
  const enviar = async (): Promise<Resultado> => {
    if (!texto.trim()) return { ok: false, erro: t('Conte o que aconteceu.') }
    const r = await window.kymera.relatos.enviar(onde, texto.trim())
    if (r.ok) setEnviado(true)
    return r
  }
  if (enviado) {
    return (
      <Dialogo key="enviado" titulo={t('Relato enviado')} confirmar={t('Fechar')} cancelar={null} aoConfirmar={async () => ({ ok: true })} aoFechar={aoFechar}>
        <p>{t('Obrigado por avisar! Quanto mais gente relata o mesmo problema, mais rápido ele sobe na fila.')}</p>
      </Dialogo>
    )
  }
  return (
    <Dialogo titulo={t('Relatar bug')} confirmar={t('Enviar relato')} fecharAoConfirmar={false} aoConfirmar={enviar} aoFechar={aoFechar}>
      <label className="campo">
        {t('Onde aconteceu?')}
        <select value={onde} onChange={(e) => setOnde(e.target.value as TelaDoRelato)}>
          {TELAS_DO_RELATO.filter((nome) => nome !== 'administracao' || tela === nome).map((nome) => (
            <option key={nome} value={nome}>
              {NOMES_DAS_TELAS[nome]}
            </option>
          ))}
        </select>
      </label>
      <label className="campo">
        {t('O que aconteceu?')}
        <textarea
          autoFocus
          rows={5}
          maxLength={LETRAS_NO_RELATO}
          placeholder={t('O que você fez, o que esperava e o que apareceu.')}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
      </label>
      <p className="dica">
        {t('A administração recebe o texto, o seu nome, a versão do Kymera e o seu sistema. Uma IA lê só o texto e a tela, para juntar os relatos iguais. Não escreva senhas.')}
      </p>
    </Dialogo>
  )
}
