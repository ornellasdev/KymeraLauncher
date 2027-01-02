import {
  BellOff,
  Bird,
  Cat,
  ChevronDown,
  CalendarDays,
  Crown,
  Dog,
  Ellipsis,
  Fish,
  Flame,
  Gamepad2,
  Ghost,
  Hash,
  Lock,
  Mountain,
  Plus,
  Rabbit,
  Search,
  Skull,
  Smartphone,
  Swords,
  UserPlus,
  Users,
  Volume2,
  Zap,
  type LucideIcon
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import {
  CORES,
  LETRAS_POR_NOME,
  SIMBOLOS,
  type CanalNaTela,
  type CargoNaTela,
  type CaraDoServidor,
  type Cor,
  type ImagensDoServidor,
  type MembroNaTela,
  type ServidorNaTela,
  type Simbolo
} from '../../../compartilhado/api'
import { pode } from '../../../compartilhado/permissoes'
import { contar, normalizar } from '../formato'
import { categoriasDoServidor, DialogoApagarServidor } from './ConfiguracoesDoServidor'
import { DialogoConvites } from './Convites'
import { Chave } from './CargosDoServidor'
import { Dialogo } from './Dialogo'
import { DialogoCriarCanal, DialogoMudarCanal } from './DialogoDoCanal'
import { CapaPequena, descreverAmigo, Foto, Novas } from './ListaAmigos'
import { descreverCastigo, MenuDoMembro } from './MenuDoMembro'
import { NomeDaPessoa, NomeDoServidor } from './Verificado'
import { useProtecao } from '../useProtecao'
import { useVoz } from '../voz/contexto'
import { Menu } from './Menu'
import { PessoasNaSala } from './Voz'
import { t } from '../../../compartilhado/idioma'

const DESENHOS: Record<Simbolo, { nome: string; icone: LucideIcon }> = {
  gato: { nome: t('Gato'), icone: Cat },
  cachorro: { nome: t('Cachorro'), icone: Dog },
  passaro: { nome: t('Pássaro'), icone: Bird },
  peixe: { nome: t('Peixe'), icone: Fish },
  coelho: { nome: t('Coelho'), icone: Rabbit },
  fantasma: { nome: t('Fantasma'), icone: Ghost },
  caveira: { nome: t('Caveira'), icone: Skull },
  montanha: { nome: t('Montanha'), icone: Mountain },
  chama: { nome: t('Chama'), icone: Flame },
  raio: { nome: t('Raio'), icone: Zap },
  espada: { nome: t('Espadas'), icone: Swords },
  controle: { nome: t('Controle'), icone: Gamepad2 }
}
const NOMES_DAS_CORES: Record<Cor, string> = {
  roxo: t('Roxo'),
  laranja: t('Laranja'),
  azul: t('Azul'),
  cinza: t('Cinza'),
  vermelho: t('Vermelho'),
  verde: t('Verde')
}

const acoes = () => window.kymera.servidores

/** O ícone enviado ou, sem ele, o símbolo. Um símbolo que esta versão ainda não conhece vira o controle. */
export function SimboloDoServidor({ servidor }: { servidor: Pick<CaraDoServidor, 'simbolo' | 'cor'> & ImagensDoServidor }) {
  const [falhou, setFalhou] = useState<string | null>(null)
  const Icone = DESENHOS[servidor.simbolo]?.icone ?? Gamepad2
  const { icone } = servidor
  if (icone && icone !== falhou) {
    return (
      <span className={`simbolo ${servidor.cor}`} aria-hidden>
        <img src={icone} alt="" draggable={false} onError={() => setFalhou(icone)} />
      </span>
    )
  }
  return (
    <span className={`simbolo ${servidor.cor}`} aria-hidden>
      <Icone size={24} />
    </span>
  )
}

/** O topo da lista de canais, com o banner ou o desenho e a cor do servidor. */
export function CapaDoServidor({ servidor, children }: { servidor: ServidorNaTela; children: ReactNode }) {
  const [falhou, setFalhou] = useState<string | null>(null)
  const Icone = DESENHOS[servidor.simbolo]?.icone ?? Gamepad2
  const banner = servidor.banner !== falhou && servidor.banner
  return (
    <header className={`capa-do-servidor ${servidor.cor}${banner ? ' com-banner' : ''}`}>
      {banner ? <img src={banner} alt="" draggable={false} onError={() => setFalhou(banner)} /> : <Icone aria-hidden size={150} strokeWidth={1.2} />}
      <h1>
        <NomeDoServidor servidor={servidor} size={22} />
      </h1>
      {children}
    </header>
  )
}

/** Um canal silenciado ainda conta as menções, como no Discord. */
export const mencoesDoServidor = ({ canais }: ServidorNaTela) => canais.reduce((soma, c) => soma + (c.mencoes ?? 0), 0)
/** Os canais silenciados não contam. */
export const novasDoServidor = ({ canais }: ServidorNaTela) => canais.reduce((soma, c) => soma + (c.silenciado ? 0 : c.novas), 0)

export const canaisDeTexto = ({ canais }: ServidorNaTela) => canais.filter((c) => c.tipo === 'texto')

/** A sala de um canal de voz, como a chamada a guarda. */
export const salaDoCanal = (servidor: ServidorNaTela, canal: CanalNaTela) => ({
  onde: { canal: canal.id },
  nome: canal.nome,
  detalhe: servidor.nome,
  servidor: servidor.id
})

export const SERVIDOR_NOVO: CaraDoServidor = { nome: '', simbolo: 'controle', cor: 'roxo' }

/** O nome, o símbolo e a cor, ao criar ou mudar um servidor. */
interface PropsDosCampos {
  cara: CaraDoServidor
  aoMudar: (cara: CaraDoServidor) => void
  /** Em uma tela com mais coisas, o foco no nome abriria o teclado do celular. */
  semFoco?: boolean
}

export function CamposDoServidor({ cara, aoMudar, semFoco }: PropsDosCampos) {
  const { nome, simbolo, cor } = cara
  return (
    <>
      <CampoNome nome={nome} semFoco={semFoco} aoMudar={(novo) => aoMudar({ ...cara, nome: novo })}>
        {t('Nome do servidor')}
      </CampoNome>
      <fieldset className="escolhas">
        <legend>{t('Símbolo')}</legend>
        {SIMBOLOS.map((s) => (
          <label key={s} title={DESENHOS[s].nome}>
            <input type="radio" name="simbolo" checked={s === simbolo} onChange={() => aoMudar({ ...cara, simbolo: s })} />
            <SimboloDoServidor servidor={{ simbolo: s, cor }} />
            <span className="so-leitor">{DESENHOS[s].nome}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="escolhas">
        <legend>{t('Cor')}</legend>
        {CORES.map((c) => (
          <label key={c} title={NOMES_DAS_CORES[c]}>
            <input type="radio" name="cor" checked={c === cor} onChange={() => aoMudar({ ...cara, cor: c })} />
            <span className={`simbolo ${c}`} aria-hidden />
            <span className="so-leitor">{NOMES_DAS_CORES[c]}</span>
          </label>
        ))}
      </fieldset>
    </>
  )
}

function CampoNome({ nome, semFoco = false, aoMudar, children }: { nome: string; semFoco?: boolean; aoMudar: (nome: string) => void; children: string }) {
  return (
    <label className="campo">
      {children}
      <input value={nome} maxLength={LETRAS_POR_NOME} required autoFocus={!semFoco} onChange={(e) => aoMudar(e.target.value)} />
    </label>
  )
}

/** Tudo o que a pessoa pode fazer com o servidor, conforme as permissões dela. */
export function OpcoesDoServidor({ servidor, aoAbrir }: { servidor: ServidorNaTela; aoAbrir: (lugar: LugarNoServidor) => void }) {
  const [aberto, setAberto] = useState<'convite' | 'canal' | 'notificacoes' | 'apagar' | 'sair' | null>(null)
  const protecao = useProtecao()
  const fechar = () => setAberto(null)
  const dono = servidor.papel === 'dono'
  return (
    <>
      <Menu nome={t('Opções de {nome}', { nome: servidor.nome })} icone={<ChevronDown aria-hidden size={22} />}>
        {pode(servidor, 'criar_convite') && (
          <button type="button" onClick={() => setAberto('convite')}>
            {t('Convidar pessoas')}
          </button>
        )}
        {pode(servidor, 'gerenciar_canais') && (
          <button type="button" onClick={() => setAberto('canal')}>
            {t('Criar canal')}
          </button>
        )}
        {categoriasDoServidor(servidor).length > 0 && (
          <button type="button" onClick={() => aoAbrir('configuracoes')}>
            {t('Configurações do servidor')}
          </button>
        )}
        {servidor.semTodos !== undefined && (
          <button type="button" onClick={() => setAberto('notificacoes')}>
            {t('Notificações do servidor')}
          </button>
        )}
        {dono && (
          <button type="button" onClick={() => setAberto('apagar')}>
            {t('Apagar servidor')}
          </button>
        )}
        {!dono && (
          <button type="button" onClick={() => setAberto('sair')}>
            {t('Sair do servidor')}
          </button>
        )}
        {!dono && protecao && (
          <button type="button" onClick={() => protecao.denunciar({ tipo: 'servidor', id: servidor.id, servidor: servidor.nome })}>
            {t('Denunciar servidor')}
          </button>
        )}
      </Menu>
      {aberto === 'convite' && <DialogoConvites servidor={servidor} aoFechar={fechar} />}
      {aberto === 'canal' && <DialogoCriarCanal servidor={servidor} aoCriar={aoAbrir} aoFechar={fechar} />}
      {aberto === 'notificacoes' && <DialogoDasNotificacoes servidor={servidor} aoFechar={fechar} />}
      {aberto === 'apagar' && <DialogoApagarServidor servidor={servidor} aoFechar={fechar} />}
      {aberto === 'sair' && (
        <Dialogo
          titulo={t('Sair de {nome}?', { nome: servidor.nome })}
          confirmar={t('Sair|servidor')}
          perigo
          aoConfirmar={() => acoes().sair(servidor.id)}
          aoFechar={fechar}
        >
          <p>{t('Suas mensagens ficam nos canais. Para voltar, você vai precisar de um convite.')}</p>
        </Dialogo>
      )}
    </>
  )
}

/** Quais menções chamam a própria pessoa neste servidor. */
function DialogoDasNotificacoes({ servidor, aoFechar }: { servidor: ServidorNaTela; aoFechar: () => void }) {
  const [semTodos, setSemTodos] = useState(servidor.semTodos === true)
  const [semCargos, setSemCargos] = useState(servidor.semCargos === true)
  return (
    <Dialogo
      titulo={t('Notificações do servidor')}
      subtitulo={servidor.nome}
      confirmar={t('Salvar')}
      aoConfirmar={() => acoes().silenciarMencoes(servidor.id, semTodos, semCargos)}
      aoFechar={aoFechar}
    >
      <Chave titulo={t('Silenciar @everyone e @here')} texto={t('Quem chamar todo mundo não avisa você.')} ligada={semTodos} aoMudar={setSemTodos} />
      <Chave titulo={t('Silenciar menções de cargos')} texto={t('Quem chamar um cargo que você tem não avisa você.')} ligada={semCargos} aoMudar={setSemCargos} />
      <p>{t('Quem escrever o seu nome ou responder a você continua avisando. Vale só para você, em todos os seus aparelhos.')}</p>
    </Dialogo>
  )
}

interface PropsDasOpcoes {
  servidor: ServidorNaTela
  canal: CanalNaTela
  /** O que mais dá para fazer no canal, para todos. */
  children?: ReactNode
}

/** Configurar e apagar o canal aberto, para quem gerencia os canais. */
export function OpcoesDoCanal({ servidor, canal, children }: PropsDasOpcoes) {
  const [aberto, setAberto] = useState<'mudar' | 'apagar' | null>(null)
  const fechar = () => setAberto(null)
  const mexe = pode(servidor, 'gerenciar_canais', canal)
  if (!mexe && !children) return null
  return (
    <>
      <Menu nome={t('Opções de {nome}', { nome: canal.nome })} icone={<Ellipsis aria-hidden size={20} />}>
        {children}
        {mexe && (
          <>
            <button type="button" onClick={() => setAberto('mudar')}>
              {t('Configurar canal')}
            </button>
            <button type="button" onClick={() => setAberto('apagar')}>
              {t('Apagar canal')}
            </button>
          </>
        )}
      </Menu>
      {aberto === 'mudar' && <DialogoMudarCanal servidor={servidor} canal={canal} aoFechar={fechar} />}
      {aberto === 'apagar' && (
        <Dialogo
          titulo={t('Apagar o canal {nome}?', { nome: canal.nome })}
          confirmar={t('Apagar')}
          perigo
          aoConfirmar={() => acoes().apagarCanal(canal.id)}
          aoFechar={fechar}
        >
          <p>
            {canal.tipo === 'voz'
              ? t('Quem estiver na sala sai da chamada, e as mensagens dela somem para todos.')
              : t('Todas as mensagens dele somem para todos, e não dá para desfazer.')}
          </p>
        </Dialogo>
      )}
    </>
  )
}

const PAGINAS = {
  eventos: { nome: t('Eventos'), icone: CalendarDays },
  jogos: { nome: t('Jogos em comum'), icone: Gamepad2 },
  membros: { nome: t('Membros'), icone: Users }
}
export type PaginaDoServidor = keyof typeof PAGINAS
/** O id do canal aberto, ou uma das páginas do servidor. */
export type LugarNoServidor = number | PaginaDoServidor | 'configuracoes'

interface PropsCanais {
  servidor: ServidorNaTela
  aberto?: LugarNoServidor
  aoAbrir: (lugar: LugarNoServidor) => void
}

/** As páginas do servidor e os canais, os de texto e depois os de voz, com quem está em cada sala. */
export function CanaisDoServidor({ servidor, paginas, aberto, aoAbrir }: PropsCanais & { paginas: PaginaDoServidor[] }) {
  const { disponivel } = useVoz()
  const comuns = { servidor, aberto, aoAbrir }
  return (
    <>
      <ul className="canais">
        {paginas.map((id) => {
          const { nome, icone: Icone } = PAGINAS[id]
          return (
            <li key={id}>
              <button type="button" aria-current={id === aberto ? 'true' : undefined} onClick={() => aoAbrir(id)}>
                <Icone aria-hidden size={20} />
                <span>{nome}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <GrupoDeCanais {...comuns} tipo="texto" titulo={t('Canais de texto')} />
      {/* As salas só aparecem quando dá para conversar nelas. */}
      {disponivel && <GrupoDeCanais {...comuns} tipo="voz" titulo={t('Canais de voz')} />}
    </>
  )
}

function GrupoDeCanais({ servidor, aberto, aoAbrir, tipo, titulo }: PropsCanais & { tipo: CanalNaTela['tipo']; titulo: string }) {
  const { chamada, estado } = useVoz()
  const [criando, setCriando] = useState(false)
  const canais = servidor.canais.filter((c) => c.tipo === tipo)
  const cria = pode(servidor, 'gerenciar_canais')
  if (canais.length === 0 && !cria) return null
  const Icone = tipo === 'voz' ? Volume2 : Hash
  const criar = tipo === 'voz' ? t('Criar canal de voz') : t('Criar canal de texto')
  return (
    <section className="grupo-de-canais" aria-label={titulo}>
      <header>
        <h2>{titulo}</h2>
        {cria && (
          <button type="button" className="icone" aria-label={criar} title={criar} onClick={() => setCriando(true)}>
            <Plus aria-hidden size={20} />
          </button>
        )}
      </header>
      <ul className="canais">
        {canais.map((canal) => (
          <li key={canal.id}>
            <button
              type="button"
              className={canal.silenciado ? 'silenciado' : undefined}
              aria-current={canal.id === aberto ? 'true' : undefined}
              onClick={() => aoAbrir(canal.id)}
            >
              <Icone aria-hidden size={20} />
              <span>{canal.nome}</span>
              {canal.privado && <Lock role="img" aria-label={t('Canal privado')} size={14} />}
              {canal.silenciado && <BellOff role="img" aria-label={t('Silenciado')} size={16} />}
              <Novas quantas={canal.silenciado ? 0 : canal.novas} mencoes={canal.mencoes} />
            </button>
            {tipo === 'voz' && (
              <PessoasNaSala
                pessoas={(chamada.estaEm({ canal: canal.id }) && estado.pessoas.length > 0 ? estado.pessoas : canal.pessoas) ?? []}
                aoVer={
                  chamada.estaEm({ canal: canal.id })
                    ? (pessoa) => {
                        chamada.verComo('destaque', pessoa)
                        aoAbrir(canal.id)
                      }
                    : undefined
                }
              />
            )}
          </li>
        ))}
      </ul>
      {criando && <DialogoCriarCanal servidor={servidor} tipoNovo={tipo} aoCriar={aoAbrir} aoFechar={() => setCriando(false)} />}
    </section>
  )
}

const BUSCAR_MEMBROS_MS = 120_000

export interface Membros {
  /** Nulo até o servidor responder. */
  membros: MembroNaTela[] | null
  /** Do mais alto para o mais baixo, com o de todos no fim. */
  cargos: CargoNaTela[]
  erro: string | null
}
const NINGUEM: Membros = { membros: null, cargos: [], erro: null }

/** Os membros do servidor, com o que cada um faz agora, e os cargos. */
export function useMembros(servidor: ServidorNaTela | null | undefined): Membros {
  const [lido, setLido] = useState<(Membros & { de: string }) | null>(null)
  const id = servidor?.id
  useEffect(() => {
    if (!id) return
    let atual = true
    const buscar = async () => {
      if (document.visibilityState !== 'visible') return
      const resultado = await acoes().verMembros(id)
      if (!atual) return
      setLido((antes) =>
        resultado.ok
          ? { de: id, membros: resultado.membros, cargos: resultado.cargos, erro: null }
          : { ...(antes?.de === id ? antes : NINGUEM), de: id, erro: resultado.erro }
      )
    }
    void buscar()
    const relogio = setInterval(() => void buscar(), BUSCAR_MEMBROS_MS)
    document.addEventListener('visibilitychange', buscar)
    return () => {
      atual = false
      clearInterval(relogio)
      document.removeEventListener('visibilitychange', buscar)
    }
  }, [id, servidor?.vez])
  return lido && lido.de === id ? lido : NINGUEM
}

interface PropsMembros extends Membros {
  servidor: ServidorNaTela
  aoFalhar: (erro: string) => void
}

/** Quem está no servidor, por cargo e situação, com o que a pessoa pode fazer com cada um. */
export function MembrosDoServidor({ servidor, membros, cargos, erro, aoFalhar }: PropsMembros) {
  const [busca, setBusca] = useState('')
  if (!membros) return <p role={erro ? 'alert' : 'status'}>{erro ?? t('Buscando os membros…')}</p>

  const termo = normalizar(busca.trim())
  const achados = membros.filter((m) => normalizar(`${m.nome} ${m.conta ?? ''}`).includes(termo))
  const offline = achados.filter((m) => m.estado === 'offline')
  const presentes = achados.filter((m) => m.estado !== 'offline')
  // Cada pessoa fica só no grupo do cargo mais alto dela que tem um.
  const grupoDe = (m: MembroNaTela) => m.cargos?.find((c) => c.separado)?.id
  const linha = (m: MembroNaTela) => (
    <li key={m.id} className={m.estado}>
      <Foto key={m.avatar} pessoa={m} estado={m.estado} />
      <div>
        <strong title={m.conta && m.conta !== m.nome ? `${m.nome} (${m.conta})` : m.nome} style={{ color: m.cor ?? undefined }}>
          <NomeDaPessoa pessoa={m} />
          {m.eu && t(' (você)')}
          {m.papel === 'dono' && <Crown role="img" aria-label={t('Dono do servidor')} size={16} />}
        </strong>
        {(m.castigoAte || m.estado) && (
          <p title={m.jogo?.nome}>
            {m.castigoAte ? (
              <span>{descreverCastigo(m.castigoAte)}</span>
            ) : (
              <>
                {m.jogo && (m.jogo.noCelular ? <Smartphone aria-hidden size={16} /> : <Gamepad2 aria-hidden size={16} />)}
                <span>{m.bloqueada ? t('Bloqueado por você') : (m.jogo?.nome ?? descreverAmigo({ estado: m.estado!, jogo: null }))}</span>
              </>
            )}
          </p>
        )}
      </div>
      {m.jogo?.capa && <CapaPequena key={m.jogo.capa} endereco={m.jogo.capa} />}
      <MenuDoMembro servidor={servidor} membro={m} cargos={cargos} aoFalhar={aoFalhar} />
    </li>
  )
  const grupo = (id: number | undefined, nome: string) => {
    const deste = presentes.filter((m) => grupoDe(m) === id)
    return (
      deste.length > 0 && (
        <section key={id ?? 'online'} aria-label={nome}>
          <h3>{nome}</h3>
          <ul>{deste.map(linha)}</ul>
        </section>
      )
    )
  }
  return (
    <div className="lista-amigos membros">
      <label className="busca">
        <Search aria-hidden size={18} />
        <input type="search" placeholder={t('Buscar membros')} aria-label={t('Buscar membros')} value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      {cargos.filter((c) => c.separado).map((c) => grupo(c.id, c.nome))}
      {grupo(undefined, 'Online')}
      {offline.length > 0 && (
        <details open={termo !== '' || undefined}>
          <summary>
            Offline
            <span className="so-leitor">, {contar(offline.length, t('pessoa'), t('pessoas'))}</span>
            <ChevronDown aria-hidden size={20} />
          </summary>
          <ul>{offline.map(linha)}</ul>
        </details>
      )}
      {achados.length === 0 && <p>{t('Ninguém com esse nome.')}</p>}
    </div>
  )
}

/** Convidar, para quem pode. */
export function BotaoConvidar({ servidor }: { servidor: ServidorNaTela }) {
  const [aberto, setAberto] = useState(false)
  if (!pode(servidor, 'criar_convite')) return null
  return (
    <>
      <button type="button" className="icone" aria-label={t('Convidar pessoas')} title={t('Convidar pessoas')} onClick={() => setAberto(true)}>
        <UserPlus aria-hidden size={22} />
      </button>
      {aberto && <DialogoConvites servidor={servidor} aoFechar={() => setAberto(false)} />}
    </>
  )
}
