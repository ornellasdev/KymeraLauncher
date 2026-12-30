import { KeyRound, Mail, ShieldAlert, ShieldCheck, Smartphone, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { encode } from 'uqr'
import type { DuasEtapasNaTela, EtapaNaTela, Resultado } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { traduzirMensagem } from '../../../compartilhado/mensagens'
import { useGuardado } from '../useGuardado'
import { Dialogo } from './Dialogo'

/** O que a pessoa quer mudar. */
type Mudanca = 'email' | 'app' | 'reservas' | 'desligar'

const TITULOS: Record<Mudanca, string> = {
  email: t('Código por e-mail'),
  app: t('Aplicativo autenticador'),
  reservas: t('Trocar os códigos reserva?'),
  desligar: t('Desligar a verificação em duas etapas?')
}

interface PropsDoCodigo {
  valor: string
  aoMudar: (valor: string) => void
  /** Também aceita um código reserva, que tem letras. */
  comReserva?: boolean
}

function CampoDoCodigo({ valor, aoMudar, comReserva = false }: PropsDoCodigo) {
  return (
    <label className="campo">
      {t('Código')}
      <input
        className="numero"
        value={valor}
        required
        autoFocus
        inputMode={comReserva ? 'text' : 'numeric'}
        autoCapitalize="characters"
        autoComplete="one-time-code"
        spellCheck={false}
        maxLength={comReserva ? 16 : 7}
        onChange={(e) => aoMudar(e.target.value)}
      />
    </label>
  )
}

/** Um botão que envia o código por e-mail e diz se deu certo. */
function EnviarCodigo({ texto, enviar }: { texto: string; enviar: () => Promise<Resultado> }) {
  const [situacao, setSituacao] = useState<Resultado | 'enviando' | null>(null)
  return (
    <div className="enviar-codigo">
      <button
        type="button"
        className="mais"
        disabled={situacao === 'enviando'}
        onClick={async () => {
          setSituacao('enviando')
          setSituacao(await enviar())
        }}
      >
        {texto}
      </button>
      <p role="status">
        {situacao !== null && situacao !== 'enviando' && (situacao.ok ? t('Código enviado. Se não chegar, veja a caixa de spam.') : situacao.erro)}
      </p>
    </div>
  )
}

/** A segunda etapa do login, por cima da tela de entrada. */
export function DialogoDaEtapa({ etapa }: { etapa: EtapaNaTela }) {
  const [codigo, setCodigo] = useState('')
  return (
    <Dialogo
      titulo={t('Verificação em duas etapas')}
      confirmar={t('Entrar')}
      fecharAoConfirmar={false}
      aoConfirmar={() => window.kymera.confirmarEtapa(codigo)}
      aoFechar={() => void window.kymera.cancelarEtapa()}
    >
      {etapa.meio === 'app' ? (
        <p>{t('Abra o seu aplicativo autenticador, como o Google Authenticator, e digite o código do Kymera.')}</p>
      ) : etapa.aviso ? (
        <p role="alert">{traduzirMensagem(etapa.aviso)}</p>
      ) : (
        <p>{t('Enviamos 6 números para {email}. Eles valem por 10 minutos.', { email: etapa.para ?? '' })}</p>
      )}
      <CampoDoCodigo valor={codigo} aoMudar={setCodigo} comReserva />
      <p className="nota">{t('Sem acesso a ele? Digite um dos seus códigos reserva.')}</p>
      {etapa.meio === 'email' && <EnviarCodigo texto={t('Enviar outro código')} enviar={() => window.kymera.pedirCodigoDaEtapa()} />}
    </Dialogo>
  )
}

/** O QR Code, com a margem branca que as câmeras precisam. */
function QrCode({ texto }: { texto: string }) {
  const { data, size } = encode(texto, { border: 3 })
  const desenho = data.flatMap((linha, y) => linha.flatMap((escuro, x) => (escuro ? [`M${x} ${y}h1v1h-1z`] : []))).join('')
  return (
    <svg className="qr-code" role="img" aria-label={t('QR Code para o aplicativo autenticador')} viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={desenho} fill="#000" />
    </svg>
  )
}

function BotaoCopiar({ texto, rotulo }: { texto: string; rotulo: string }) {
  const [copiado, setCopiado] = useState(false)
  return (
    <button type="button" className="secundario" onClick={() => void window.kymera.copiarTexto(texto).then(() => setCopiado(true))}>
      {copiado ? t('Copiado') : rotulo}
    </button>
  )
}

interface PropsDoDialogo {
  mudanca: Mudanca
  etapas: DuasEtapasNaTela
  /** O autenticador costuma estar neste mesmo aparelho, que não lê o próprio QR Code. */
  celular: boolean
  aoMudar: () => void
  aoFechar: () => void
}

/** Os passos de uma mudança: confirmar a verificação atual, se houver uma, mudar e guardar os códigos reserva. */
function DialogoDeMudanca({ mudanca, etapas, celular, aoMudar, aoFechar }: PropsDoDialogo) {
  const [prova, setProva] = useState<string | null>(null)
  const [codigo, setCodigo] = useState('')
  const [email, setEmail] = useState('')
  const [enviado, setEnviado] = useState(false)
  const [autenticador, setAutenticador] = useState<{ chave: string; endereco: string; pedido: string } | null>(null)
  const [reservas, setReservas] = useState<string[] | null>(null)
  const acoes = window.kymera.etapas
  const titulo = TITULOS[mudanca]

  /** A mudança que não precisa de mais nada da pessoa, ou o começo da que precisa. */
  const seguir = async (comProva: string | null): Promise<Resultado> => {
    if (mudanca === 'app') {
      const resultado = await acoes.comecarApp(comProva)
      if (resultado.ok) setAutenticador(resultado)
      return resultado
    }
    if (mudanca === 'reservas') {
      const resultado = await acoes.trocarReservas(comProva!)
      if (resultado.ok) setReservas(resultado.reservas)
      return resultado
    }
    if (mudanca === 'desligar') {
      const resultado = await acoes.desligar(comProva!)
      if (resultado.ok) {
        aoMudar()
        aoFechar()
      }
      return resultado
    }
    return { ok: true }
  }
  const confirmar = async (): Promise<Resultado> => {
    const resultado = await acoes.confirmar(codigo)
    if (!resultado.ok) return resultado
    setProva(resultado.prova)
    setCodigo('')
    return seguir(resultado.prova)
  }
  const ligar = async (): Promise<Resultado> => {
    const resultado = await (autenticador ? acoes.ligarApp(autenticador.pedido, codigo, prova) : acoes.ligarEmail(email, codigo, prova))
    if (resultado.ok) setReservas(resultado.reservas)
    return resultado
  }

  if (reservas) {
    const terminar = () => {
      aoMudar()
      aoFechar()
    }
    return (
      <Dialogo key="reservas" titulo={t('Guarde os seus códigos reserva')} confirmar={t('Já guardei')} cancelar={null} aoConfirmar={async () => ({ ok: true })} aoFechar={terminar}>
        <p>{t('Se você perder o celular ou o e-mail, só estes códigos abrem a sua conta. Cada um vale uma vez, e o Kymera não mostra de novo.')}</p>
        <ul className="codigos-reserva">
          {reservas.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <BotaoCopiar texto={reservas.join('\n')} rotulo={t('Copiar os códigos')} />
      </Dialogo>
    )
  }
  if (etapas.meio && !prova) {
    return (
      <Dialogo key="confirmar" titulo={titulo} confirmar={t('Continuar')} perigo={mudanca === 'desligar'} fecharAoConfirmar={false} aoConfirmar={confirmar} aoFechar={aoFechar}>
        {mudanca === 'desligar' && <p>{t('Quem conseguir entrar na sua Steam, no seu Google ou no seu e-mail passa a entrar também no Kymera.')}</p>}
        {mudanca === 'reservas' && <p>{t('Os códigos antigos deixam de valer.')}</p>}
        <p>
          {etapas.meio === 'app'
            ? t('Primeiro, digite o código que o seu aplicativo autenticador mostra agora, ou um código reserva.')
            : t('Primeiro, digite o código que enviarmos para {email}, ou um código reserva.', { email: etapas.para ?? '' })}
        </p>
        {etapas.meio === 'email' && <EnviarCodigo texto={t('Enviar código')} enviar={() => acoes.pedirCodigo()} />}
        <CampoDoCodigo valor={codigo} aoMudar={setCodigo} comReserva />
      </Dialogo>
    )
  }
  if (mudanca === 'email') {
    return enviado ? (
      <Dialogo key="codigo" titulo={t('Digite o código')} confirmar={t('Ativar')} fecharAoConfirmar={false} aoVoltar={() => setEnviado(false)} aoConfirmar={ligar} aoFechar={aoFechar}>
        <p>{t('Enviamos 6 números para {email}. Eles valem por 10 minutos.', { email })}</p>
        <CampoDoCodigo valor={codigo} aoMudar={setCodigo} />
      </Dialogo>
    ) : (
      <Dialogo
        key="email"
        titulo={titulo}
        confirmar={t('Enviar código')}
        fecharAoConfirmar={false}
        aoConfirmar={async () => {
          const resultado = await acoes.pedirEmail(email, prova)
          if (resultado.ok) setEnviado(true)
          return resultado
        }}
        aoFechar={aoFechar}
      >
        <p>{t('Ao entrar pela Steam, pelo Google ou pela Epic Games, você também digita um código que chega neste e-mail.')}</p>
        <label className="campo">
          {t('E-mail')}
          <input type="email" value={email} required autoFocus autoComplete="email" maxLength={254} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <p className="nota">{t('Quem entra no Kymera por este mesmo e-mail não recebe um segundo código, porque ele não protegeria mais. Nesse caso, prefira o aplicativo autenticador.')}</p>
      </Dialogo>
    )
  }
  if (autenticador) {
    return (
      <Dialogo key="app" titulo={titulo} confirmar={t('Ativar')} fecharAoConfirmar={false} aoConfirmar={ligar} aoFechar={aoFechar}>
        {celular ? (
          <>
            <p>{t('Adicione o Kymera ao seu aplicativo autenticador. Depois, volte aqui e digite o código de 6 números que ele mostra.')}</p>
            <a className="secundario abrir-autenticador" href={autenticador.endereco}>
              {t('Abrir o autenticador')}
            </a>
            <p className="nota">{t('Se nada abrir, copie a chave e cole no autenticador, em “Inserir chave de configuração”.')}</p>
          </>
        ) : (
          <>
            <p>{t('No celular, abra o Google Authenticator ou outro aplicativo autenticador e leia este QR Code. Depois, digite o código de 6 números que ele mostra.')}</p>
            <QrCode texto={autenticador.endereco} />
            <p className="nota">{t('Não consegue ler? Digite esta chave no aplicativo:')}</p>
          </>
        )}
        <p className="chave-do-autenticador">{autenticador.chave.match(/.{1,4}/g)!.join(' ')}</p>
        <BotaoCopiar texto={autenticador.chave} rotulo={t('Copiar a chave')} />
        <CampoDoCodigo valor={codigo} aoMudar={setCodigo} />
      </Dialogo>
    )
  }
  // Só o aplicativo autenticador chega aqui, em quem ainda não tem a verificação ligada.
  return (
    <Dialogo key="comeco" titulo={titulo} confirmar={t('Continuar')} fecharAoConfirmar={false} aoConfirmar={() => seguir(prova)} aoFechar={aoFechar}>
      <p>{t('A cada login, você digita um código que só o seu celular mostra. Funciona sem internet, com o Google Authenticator, o Microsoft Authenticator, o Aegis e outros.')}</p>
    </Dialogo>
  )
}

/** `null` até o servidor responder. */
function useEtapas(ligado = true) {
  const [lidas, setLidas] = useState<{ etapas: DuasEtapasNaTela } | { erro: string } | null>(null)
  const buscar = useCallback(async () => {
    const resultado = await window.kymera.etapas.ver()
    setLidas(resultado)
  }, [])
  useEffect(() => {
    if (ligado) void buscar()
  }, [ligado, buscar])
  return { etapas: lidas && 'etapas' in lidas ? lidas.etapas : null, erro: lidas && 'erro' in lidas ? lidas.erro : null, buscar }
}

/** A parte das Configurações em que a pessoa liga, troca e desliga a verificação. */
export function DuasEtapas({ celular = false }: { celular?: boolean }) {
  const { etapas, erro, buscar } = useEtapas()
  const [mudanca, setMudanca] = useState<Mudanca | null>(null)
  if (erro) {
    return (
      <div className="duas-etapas">
        <p role="alert">{erro}</p>
        <button type="button" className="secundario" onClick={() => void buscar()}>
          {t('Tentar de novo')}
        </button>
      </div>
    )
  }
  if (!etapas) return <p className="nota">{t('Carregando…')}</p>
  const { meio, para, reservas, dono, email } = etapas
  return (
    <div className="duas-etapas">
      <p className="nota">{t('Além do login, o Kymera pede um código. Assim, quem descobrir a sua senha da Steam ou do Google não entra na sua conta.')}</p>
      <ul>
        {(email || meio === 'email') && (
          <li>
            <Mail aria-hidden size={20} />
            <span>
              <strong>{t('Código por e-mail')}</strong>
              <small>{meio === 'email' ? t('Ligado para {email}', { email: para ?? '' }) : t('Proteção básica. O código chega no e-mail que você escolher.')}</small>
            </span>
            {email && (
              <button type="button" className="secundario" aria-label={meio === 'email' ? t('Trocar o e-mail dos códigos') : t('Usar o código por e-mail')} onClick={() => setMudanca('email')}>
                {meio === 'email' ? t('Trocar') : t('Usar')}
              </button>
            )}
          </li>
        )}
        <li>
          <Smartphone aria-hidden size={20} />
          <span>
            <strong>{t('Aplicativo autenticador')}</strong>
            <small>
              {meio === 'app'
                ? t('Ligado')
                : dono
                  ? t('Proteção alta, com o Google Authenticator. Recomendado para você, que é dono de um servidor.')
                  : t('Proteção alta, com o Google Authenticator. Recomendado para donos de servidores.')}
            </small>
          </span>
          <button type="button" className="secundario" aria-label={meio === 'app' ? t('Trocar o aplicativo autenticador') : t('Usar o aplicativo autenticador')} onClick={() => setMudanca('app')}>
            {meio === 'app' ? t('Trocar') : t('Usar')}
          </button>
        </li>
        {meio && (
          <li>
            <KeyRound aria-hidden size={20} />
            <span>
              <strong>{t('Códigos reserva')}</strong>
              <small>{reservas === 1 ? t('Resta 1 código.') : t('Restam {n} códigos.', { n: reservas })}</small>
            </span>
            <button type="button" className="secundario" aria-label={t('Trocar os códigos reserva')} onClick={() => setMudanca('reservas')}>
              {t('Trocar')}
            </button>
          </li>
        )}
      </ul>
      {meio && (
        <button type="button" className="mais" onClick={() => setMudanca('desligar')}>
          {t('Desligar a verificação em duas etapas')}
        </button>
      )}
      {mudanca && <DialogoDeMudanca mudanca={mudanca} etapas={etapas} celular={celular} aoMudar={() => void buscar()} aoFechar={() => setMudanca(null)} />}
    </div>
  )
}

/** Lembra o dono de um servidor de proteger a conta com o aplicativo autenticador, até ele fechar o aviso. */
export function ProtejaOServidor({ dono, celular = false }: { dono: boolean; celular?: boolean }) {
  const [fechado, setFechado] = useGuardado('proteja-o-servidor')
  const { etapas, buscar } = useEtapas(dono && fechado === null)
  const [ligando, setLigando] = useState(false)
  if (!dono || fechado !== null || !etapas) return null
  if (etapas.meio === 'app') return null
  return (
    <aside className="proteja-o-servidor" aria-label={t('Proteja o seu servidor')}>
      <ShieldAlert aria-hidden size={20} />
      <div>
        <strong>{t('Proteja o seu servidor')}</strong>
        <p>{t('Quem entra na sua conta controla o servidor. Ligue o Google Authenticator.')}</p>
        <button type="button" className="secundario" onClick={() => setLigando(true)}>
          <ShieldCheck aria-hidden size={18} />
          {t('Proteger')}
        </button>
      </div>
      <button type="button" className="icone" aria-label={t('Dispensar o aviso')} onClick={() => setFechado('sim')}>
        <X aria-hidden size={18} />
      </button>
      {ligando && <DialogoDeMudanca mudanca="app" etapas={etapas} celular={celular} aoMudar={() => void buscar()} aoFechar={() => setLigando(false)} />}
    </aside>
  )
}
