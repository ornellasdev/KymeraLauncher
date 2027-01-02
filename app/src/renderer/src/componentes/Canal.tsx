import { Bell, BellOff, Pin, Search, Users, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { CanalNaTela, MensagemNaTela, ServidorNaTela } from '../../../compartilhado/api'
import { pode } from '../../../compartilhado/permissoes'
import { soOUltimo } from '../acompanhar'
import { corDoNome, formatarDia, formatarHora } from '../mensagens'
import { Miniaturas } from './Anexos'
import { Foto } from './ListaAmigos'
import { BotaoConvidar, MembrosDoServidor, type Membros } from './Servidores'
import { TextoDaMensagem } from './Mencoes'
import { NomeDaPessoa } from './Verificado'
import { t } from '../../../compartilhado/idioma'

/** O que a coluna ao lado das mensagens mostra. */
export type Lateral = 'membros' | 'fixadas' | 'busca'

interface PropsBotoes {
  canal: CanalNaTela
  lateral: Lateral | null
  aoMudar: (lateral: Lateral | null) => void
  aoFalhar: (erro: string) => void
}

const ICONES = { fixadas: Pin, busca: Search, membros: Users }
const NOMES = { fixadas: t('Mensagens fixadas'), busca: t('Buscar mensagens'), membros: t('Membros') }

/** Deixa de contar as mensagens novas do canal, ou volta a contar. */
export async function silenciarCanal(canal: CanalNaTela, aoFalhar: (erro: string) => void) {
  const resultado = await window.kymera.servidores.silenciarCanal(canal.id, !canal.silenciado)
  if (!resultado.ok) aoFalhar(resultado.erro)
}

/** Os botões do alto de um canal de texto. */
export function BotoesDoCanal({ canal, lateral, aoMudar, aoFalhar }: PropsBotoes) {
  const abrir = (qual: Lateral) => {
    const Icone = ICONES[qual]
    return (
      <button
        type="button"
        className="icone"
        aria-label={NOMES[qual]}
        title={NOMES[qual]}
        aria-pressed={lateral === qual}
        onClick={() => aoMudar(lateral === qual ? null : qual)}
      >
        <Icone aria-hidden size={22} />
      </button>
    )
  }
  const Sino = canal.silenciado ? BellOff : Bell
  return (
    <div className="botoes-do-canal">
      {abrir('fixadas')}
      <button
        type="button"
        className="icone"
        aria-label={t('Silenciar canal')}
        title={canal.silenciado ? t('Voltar a avisar das mensagens novas') : t('Silenciar o canal, só para você')}
        aria-pressed={canal.silenciado === true}
        onClick={() => void silenciarCanal(canal, aoFalhar)}
      >
        <Sino aria-hidden size={22} />
      </button>
      {abrir('busca')}
      {abrir('membros')}
    </div>
  )
}

interface PropsLateral {
  servidor: ServidorNaTela
  canal: CanalNaTela
  qual: Lateral
  membros: Membros
  /** A busca começa em todos os canais do servidor. */
  emTodos?: boolean
  /** Leva a uma mensagem da lista. */
  aoIr: (mensagem: number) => void
  /** Leva a uma mensagem de outro canal. */
  aoIrPara: (canal: number, mensagem: number) => void
  aoFechar: () => void
  aoFalhar: (erro: string) => void
}

/** Os membros, as mensagens fixadas ou a busca, ao lado das mensagens. */
export function LateralDoCanal({ servidor, canal, qual, membros, emTodos, aoIr, aoIrPara, aoFechar, aoFalhar }: PropsLateral) {
  return (
    <aside className="lateral-do-canal" aria-label={NOMES[qual]}>
      <header>
        <h2>{NOMES[qual]}</h2>
        <div>
          {qual === 'membros' && <BotaoConvidar servidor={servidor} />}
          {/* O gesto de voltar do celular fecha por este botão. */}
          <button type="button" className="icone" data-volta aria-label={t('Fechar')} title={t('Fechar')} onClick={aoFechar}>
            <X aria-hidden size={22} />
          </button>
        </div>
      </header>
      {qual === 'membros' && <MembrosDoServidor servidor={servidor} {...membros} aoFalhar={aoFalhar} />}
      {qual === 'fixadas' && <Fixadas canal={canal} cuida={pode(servidor, 'fixar', canal)} aoIr={aoIr} />}
      {qual === 'busca' && <Busca servidor={servidor} canal={canal} emTodos={emTodos} aoIr={(onde, id) => (onde === canal.id ? aoIr(id) : aoIrPara(onde, id))} />}
    </aside>
  )
}

function Fixadas({ canal, cuida, aoIr }: { canal: CanalNaTela; cuida: boolean; aoIr: (mensagem: number) => void }) {
  const [mensagens, setMensagens] = useState<MensagemNaTela[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    const { buscar, parar } = soOUltimo(
      () => window.kymera.servidores.verFixadas(canal.id),
      (resultado) => {
        setErro(resultado.ok ? null : resultado.erro)
        if (resultado.ok) setMensagens(resultado.mensagens)
      }
    )
    buscar()
    const cancelar = window.kymera.aoMudarCanal((mudou) => mudou === canal.id && buscar())
    return () => {
      parar()
      cancelar()
    }
  }, [canal.id])
  if (erro) return <p role="alert">{erro}</p>
  if (!mensagens) return <p role="status">{t('Buscando as mensagens…')}</p>
  if (mensagens.length === 0) {
    return <p>{cuida ? t('Nenhuma ainda. Para fixar, passe o mouse em uma mensagem, ou toque nela, e use o alfinete.') : t('Nenhuma ainda. Quem cuida do servidor pode fixar as importantes aqui.')}</p>
  }
  return <Achadas mensagens={mensagens} aoIr={aoIr} />
}

/** Uma mensagem para onde ir assim que o canal dela abrir. */
let aEspera: { canal: number; id: number } | null = null
export const irDepois = (canal: number, id: number) => void (aEspera = { canal, id })
/** A mensagem pedida ao abrir o canal, se ele foi aberto por uma busca. */
export function useAlvo(canal: number) {
  const [alvo, setAlvo] = useState<{ id: number } | null>(() => (aEspera?.canal === canal ? { id: aEspera.id } : null))
  useEffect(() => void (aEspera = null), [])
  return [alvo, setAlvo] as const
}

/** Quantos canais são consultados ao mesmo tempo. */
const CANAIS_POR_VEZ = 4
type Achada = MensagemNaTela & { canal: number }

/** Procura em cada canal e junta tudo, da mais nova para a mais antiga. */
export async function buscarNosCanais(canais: number[], texto: string): Promise<{ achadas: Achada[]; erro: string | null }> {
  const achadas: Achada[] = []
  let erro: string | null = null
  const fila = [...canais]
  const buscar = async () => {
    for (let canal = fila.shift(); canal !== undefined; canal = fila.shift()) {
      const daqui = canal
      const resultado = await window.kymera.servidores.buscarNoCanal(daqui, texto)
      if (resultado.ok) achadas.push(...resultado.mensagens.map((m) => ({ ...m, canal: daqui })))
      else erro = resultado.erro
    }
  }
  await Promise.all(Array.from({ length: CANAIS_POR_VEZ }, buscar))
  return { achadas: achadas.sort((a, b) => b.em.localeCompare(a.em)), erro }
}

function Busca({ servidor, canal, emTodos = false, aoIr }: { servidor: ServidorNaTela; canal: CanalNaTela; emTodos?: boolean; aoIr: (canal: number, mensagem: number) => void }) {
  const [texto, setTexto] = useState('')
  const [todos, setTodos] = useState(emTodos)
  const [achadas, setAchadas] = useState<Achada[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [buscando, setBuscando] = useState(false)
  const vez = useRef(0)
  const buscar = async (emTodos: boolean) => {
    if (!texto.trim()) return
    const esta = ++vez.current
    setBuscando(true)
    const resultado = await buscarNosCanais(emTodos ? servidor.canais.map((c) => c.id) : [canal.id], texto.trim())
    // A pessoa já pediu outra busca.
    if (esta !== vez.current) return
    setBuscando(false)
    setErro(resultado.erro)
    setAchadas(resultado.erro && resultado.achadas.length === 0 ? null : resultado.achadas)
  }
  const trocar = (novo: boolean) => {
    setTodos(novo)
    setAchadas(null)
    void buscar(novo)
  }
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void buscar(todos)
        }}
      >
        <label className="busca">
          <Search aria-hidden size={18} />
          <input
            type="search"
            autoFocus
            maxLength={100}
            placeholder={t('Buscar em {nome}', { nome: todos ? servidor.nome : canal.nome })}
            aria-label={t('Buscar mensagens')}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </label>
        <div className="onde-buscar" role="group" aria-label={t('Onde buscar')}>
          <button type="button" aria-pressed={!todos} onClick={() => trocar(false)}>
            {t('Neste canal')}
          </button>
          <button type="button" aria-pressed={todos} onClick={() => trocar(true)}>
            {t('Em todos os canais')}
          </button>
        </div>
      </form>
      {erro && <p role="alert">{erro}</p>}
      <p role="status">{buscando ? t('Buscando…') : achadas?.length === 0 ? t('Nenhuma mensagem com esse texto.') : !achadas && !erro && t('Escreva o que procura e aperte Enter.')}</p>
      {achadas && <Achadas mensagens={achadas} nomeDoCanal={todos ? (id) => servidor.canais.find((c) => c.id === id)?.nome : undefined} aoIr={(id) => aoIr(achadas.find((m) => m.id === id)!.canal, id)} />}
    </>
  )
}

function Achadas({ mensagens, nomeDoCanal, aoIr }: { mensagens: (MensagemNaTela & { canal?: number })[]; nomeDoCanal?: (canal: number) => string | undefined; aoIr: (mensagem: number) => void }) {
  return (
    <ul className="achadas">
      {mensagens.map(({ id, autor, em, texto, imagens, gif, citados, aTodos, canal }) => (
        <li key={id}>
          <button type="button" title={t('Ir para a mensagem')} onClick={() => aoIr(id)}>
            {autor && <Foto key={autor.avatar} pessoa={autor} />}
            <span>
              <span className="autor">
                <strong style={{ color: corDoNome(autor?.id ?? '') }}>{autor && <NomeDaPessoa pessoa={autor} />}</strong>
                <time dateTime={em}>
                  {formatarDia(em)}, {formatarHora(em)}
                </time>
              </span>
              {nomeDoCanal && canal !== undefined && <small className="de-onde">#{nomeDoCanal(canal)}</small>}
              {texto && <span><TextoDaMensagem texto={texto} citados={citados} aTodos={aTodos} parado /></span>}
              <Miniaturas mensagem={{ imagens, gif }} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
