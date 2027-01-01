import { KeyRound, Mail, ShieldAlert, ShieldCheck, Smartphone, X } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { encode } from 'uqr'
import type { ApiDoGuard, DuasEtapasNaTela, EtapaNaTela, Resultado } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { traduzirMensagem } from '../../../compartilhado/mensagens'
import { useGuardado } from '../useGuardado'
import { Dialogo } from './Dialogo'
import { BotaoDosCodigos, useGuard, useRespostaDoGuard } from './Guard'

/** O que a pessoa quer mudar. */
type Mudanca = 'guard' | 'email' | 'app' | 'reservas' | 'desligar'

const TITULOS: Record<Mudanca, string> = {
  guard: t('Kymera Guard'),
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
  const numero = etapa.guard?.numero ?? null
  const resposta = useRespostaDoGuard(numero !== null)
  const cancelar = () => void window.kymera.cancelarEtapa()
  if (resposta === 'recusado') {
    return (
      <Dialogo key="recusado" titulo={t('Login recusado')} confirmar={t('Voltar')} cancelar={null} aoConfirmar={async () => ({ ok: true })} aoFechar={cancelar}>
        <p role="alert">{t('O celular recusou este login. Se era você, entre de novo e toque no mesmo número que aparecer aqui.')}</p>
      </Dialogo>
    )
  }
  if (etapa.guard) {
    return (
      <Dialogo key="guard" titulo={t('Kymera Guard')} confirmar={t('Entrar')} fecharAoConfirmar={false} aoConfirmar={() => window.kymera.confirmarEtapa(codigo)} aoFechar={cancelar}>
        {numero !== null && resposta !== 'venceu' ? (
          <>
            <p>{t('Abra o Kymera no seu celular e toque neste número:')}</p>
            <p className="numero-do-guard">{numero}</p>
            <p className="nota">{t('Sem internet no celular? Digite o código que o Kymera Guard mostra nele.')}</p>
          </>
        ) : (
          <p>{t('Abra o Kymera no seu celular, veja o código do Kymera Guard e digite aqui.')}</p>
        )}
        <CampoDoCodigo valor={codigo} aoMudar={setCodigo} comReserva />
        <p className="nota">{t('Sem acesso a ele? Digite um dos seus códigos reserva.')}</p>
      </Dialogo>
    )
  }
  return (
    <Dialogo
      titulo={t('Verificação em duas etapas')}
      confirmar={t('Entrar')}
      fecharAoConfirmar={false}
      aoConfirmar={() => window.kymera.confirmarEtapa(codigo)}
      aoFechar={cancelar}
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
  /** Só no celular. */
  guard: ApiDoGuard | null
  aoMudar: () => void
  aoFechar: () => void
}

/** Os passos de uma mudança: confirmar a verificação atual, se houver uma, mudar e guardar os códigos reserva. */
function DialogoDeMudanca({ mudanca, etapas, celular, guard, aoMudar, aoFechar }: PropsDoDialogo) {
  const [prova, setProva] = useState<string | null>(null)
  const [codigo, setCodigo] = useState('')
  const [email, setEmail] = useState('')
  const [enviado, setEnviado] = useState(false)
  const [autenticador, setAutenticador] = useState<{ chave: string; endereco: string; pedido: string } | null>(null)
  const [reservas, setReservas] = useState<string[] | null>(null)
  const acoes = window.kymera.etapas
  const titulo = TITULOS[mudanca]
  const contas = useGuard(guard)?.contas
  /** A chave está neste celular, que confirma sem a pessoa digitar nada. */
  const daqui = etapas.guard && contas?.some((c) => c.id === etapas.guard!.id) ? etapas.guard.id : null

  /** A mudança que não precisa de mais nada da pessoa, ou o começo da que precisa. */
  const seguir = async (comProva: string | null): Promise<Resultado> => {
    if (mudanca === 'guard') {
      const resultado = await guard!.ligar(comProva)
      if (resultado.ok) setReservas(resultado.reservas)
      return resultado
    }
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
    const resultado = await (daqui ? guard!.confirmar(daqui) : acoes.confirmar(codigo))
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
        {mudanca === 'guard' && <p>{t('Este celular passa a guardar a chave, e o autenticador que você usa agora deixa de valer.')}</p>}
        <p>
          {daqui
            ? t('Este celular confirma a mudança para você.')
            : etapas.guard
              ? t('Primeiro, digite o código que o Kymera Guard mostra no celular {aparelho}, ou um código reserva.', { aparelho: etapas.guard.aparelho })
              : etapas.meio === 'app'
                ? t('Primeiro, digite o código que o seu aplicativo autenticador mostra agora, ou um código reserva.')
                : t('Primeiro, digite o código que enviarmos para {email}, ou um código reserva.', { email: etapas.para ?? '' })}
        </p>
        {etapas.meio === 'email' && <EnviarCodigo texto={t('Enviar código')} enviar={() => acoes.pedirCodigo()} />}
        {!daqui && <CampoDoCodigo valor={codigo} aoMudar={setCodigo} comReserva />}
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
  if (mudanca === 'guard') {
    return (
      <Dialogo key="guard" titulo={titulo} confirmar={t('Ativar')} fecharAoConfirmar={false} aoConfirmar={() => seguir(prova)} aoFechar={aoFechar}>
        <p>{t('Este celular passa a proteger a sua conta. Quando alguém entrar nela em outro aparelho, você aprova aqui com um toque.')}</p>
        <p>{t('Ele também mostra um código, que funciona sem internet.')}</p>
        <p className="nota">{t('Se você desinstalar o Kymera ou trocar de celular, vai precisar de um código reserva. Eles aparecem no próximo passo.')}</p>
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

interface PropsDasEtapas {
  celular?: boolean
  guard?: ApiDoGuard | null
  /** A tela do Kymera Guard já mostra o código, e o convite para ligá-lo fica em destaque. */
  naTelaDoGuard?: boolean
}

/** A parte das Configurações em que a pessoa liga, troca e desliga a verificação. */
export function DuasEtapas({ celular = false, guard = null, naTelaDoGuard = false }: PropsDasEtapas) {
  const { etapas, erro, buscar } = useEtapas()
  const [mudanca, setMudanca] = useState<Mudanca | null>(null)
  const contas = useGuard(guard)?.contas
  if (erro) {
    return (
      <div className={naTelaDoGuard ? 'duas-etapas opcao grupo' : 'duas-etapas'}>
        <p role="alert">{erro}</p>
        <button type="button" className="secundario" onClick={() => void buscar()}>
          {t('Tentar de novo')}
        </button>
      </div>
    )
  }
  if (!etapas) return <p className="nota">{t('Carregando…')}</p>
  const { meio, para, reservas, dono, email } = etapas
  const noGuard = etapas.guard
  const daqui = noGuard !== null && contas?.some((c) => c.id === noGuard.id)
  const autenticador = meio === 'app' && !noGuard
  const ligarOGuard = () => setMudanca('guard')
  const opcoes = (
    <div className="duas-etapas">
      <p className="nota">{t('Além do login, o Kymera pede um código. Assim, quem descobrir a sua senha da Steam ou do Google não entra na sua conta.')}</p>
      <ul>
        {!naTelaDoGuard && (
          <li>
            <ShieldCheck aria-hidden size={20} />
            <span>
              <strong>{t('Kymera Guard')}</strong>
              <small>
                {daqui
                  ? t('Ligado neste celular')
                  : noGuard
                    ? t('Ligado no celular {aparelho}', { aparelho: noGuard.aparelho })
                    : guard
                      ? t('Proteção alta. Você aprova cada login com um toque neste celular.')
                      : t('Proteção alta. Você aprova cada login com um toque no celular. Para ligar, abra o Kymera no celular, na aba Guard.')}
              </small>
            </span>
            {guard && daqui && <BotaoDosCodigos guard={guard} id={noGuard.id} />}
            {guard && !daqui && (
              <button type="button" className="secundario" aria-label={noGuard ? t('Passar o Kymera Guard para este celular') : t('Usar o Kymera Guard')} onClick={ligarOGuard}>
                {noGuard ? t('Trazer para cá') : t('Usar')}
              </button>
            )}
          </li>
        )}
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
              {autenticador
                ? t('Ligado')
                : noGuard
                  ? t('Proteção alta, com o Google Authenticator.')
                  : dono
                  ? t('Proteção alta, com o Google Authenticator. Recomendado para você, que é dono de um servidor.')
                  : t('Proteção alta, com o Google Authenticator. Recomendado para donos de servidores.')}
            </small>
          </span>
          <button type="button" className="secundario" aria-label={autenticador ? t('Trocar o aplicativo autenticador') : t('Usar o aplicativo autenticador')} onClick={() => setMudanca('app')}>
            {autenticador ? t('Trocar') : t('Usar')}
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
    </div>
  )
  return (
    <>
      {naTelaDoGuard && !daqui && (
        <section className="opcao grupo ligar-o-guard" aria-label={t('Ligar o Kymera Guard')}>
          <ShieldCheck aria-hidden size={56} strokeWidth={1.5} />
          <h2>{noGuard ? t('Ligado no celular {aparelho}', { aparelho: noGuard.aparelho }) : t('Proteja a sua conta com este celular')}</h2>
          <p>{t('Quando alguém entrar na sua conta em outro aparelho, você aprova aqui com um toque. Este celular também mostra um código, que funciona sem internet.')}</p>
          <button type="button" className="principal" onClick={ligarOGuard}>
            {noGuard ? t('Trazer para este celular') : t('Ligar o Kymera Guard')}
          </button>
        </section>
      )}
      {naTelaDoGuard ? (
        <section className="opcao grupo" aria-label={t('Verificação em duas etapas')}>
          <h2>{t('Verificação em duas etapas')}</h2>
          {opcoes}
        </section>
      ) : (
        opcoes
      )}
      {mudanca && <DialogoDeMudanca mudanca={mudanca} etapas={etapas} celular={celular} guard={guard} aoMudar={() => void buscar()} aoFechar={() => setMudanca(null)} />}
    </>
  )
}

/** Lembra o dono de um servidor de proteger a conta com o aplicativo autenticador, até ele fechar o aviso. */
export function ProtejaOServidor({ dono, celular = false, guard = null }: { dono: boolean; celular?: boolean; guard?: ApiDoGuard | null }) {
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
        <p>{guard ? t('Quem entra na sua conta controla o servidor. Ligue o Kymera Guard.') : t('Quem entra na sua conta controla o servidor. Ligue o Google Authenticator.')}</p>
        <button type="button" className="secundario" onClick={() => setLigando(true)}>
          <ShieldCheck aria-hidden size={18} />
          {t('Proteger')}
        </button>
      </div>
      <button type="button" className="icone" aria-label={t('Dispensar o aviso')} onClick={() => setFechado('sim')}>
        <X aria-hidden size={18} />
      </button>
      {ligando && <DialogoDeMudanca mudanca={guard ? 'guard' : 'app'} etapas={etapas} celular={celular} guard={guard} aoMudar={() => void buscar()} aoFechar={() => setLigando(false)} />}
    </aside>
  )
}
