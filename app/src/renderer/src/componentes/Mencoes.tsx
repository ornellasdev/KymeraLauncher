import { AtSign, Megaphone } from 'lucide-react'
import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { Citados } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { SPOILER, separarBlocos, trechosDosBlocos, type Bloco, type Trecho } from '../../../compartilhado/formatacao'
import { partirTexto, textoCorrido } from '../../../compartilhado/mencoes'
import { acharComandos, type Comando } from '../comandos'
import { acharMencoes, type OpcaoDeMencao } from '../mensagens'
import { useGatilho } from '../miniPerfil'
import { Foto } from './ListaAmigos'

interface PropsDoTexto {
  texto: string
  citados?: Citados
  aTodos?: boolean
  /** Em uma linha só e dentro de um botão: o nome não abre o mini perfil, e o spoiler não se revela. */
  parado?: boolean
}

/** O texto de uma mensagem, com a formatação e as menções em destaque. */
export function TextoDaMensagem({ texto, ...resto }: PropsDoTexto) {
  const blocos = useMemo(() => separarBlocos(texto), [texto])
  if (!resto.parado) return <Blocos blocos={blocos} {...resto} />
  return trechosDosBlocos(blocos).map((trechos, i) => (
    <Fragment key={i}>
      {i > 0 && ' '}
      <Trechos trechos={trechos} {...resto} />
    </Fragment>
  ))
}

type PropsDosPedacos = Omit<PropsDoTexto, 'texto'>

function Blocos({ blocos, ...resto }: PropsDosPedacos & { blocos: Bloco[] }) {
  return blocos.map((b, i) => {
    switch (b.tipo) {
      case 'paragrafo':
        // Sozinho, fica na mesma linha do que vem depois, como o aviso de que foi editada.
        return blocos.length === 1 ? <Trechos key={i} trechos={b.dentro} {...resto} /> : <div key={i}><Trechos trechos={b.dentro} {...resto} /></div>
      case 'pequeno':
        return <small key={i} className="letra-pequena"><Trechos trechos={b.dentro} {...resto} /></small>
      case 'titulo':
        return <strong key={i} className={`titulo-da-mensagem nivel-${b.nivel}`}><Trechos trechos={b.dentro} {...resto} /></strong>
      case 'codigo':
        return <pre key={i} className="codigo-da-mensagem"><code>{textoCorrido(b.texto, resto.citados)}</code></pre>
      case 'citacao':
        return <blockquote key={i} className="citacao-da-mensagem"><Blocos blocos={b.dentro} {...resto} /></blockquote>
      case 'lista':
        return (
          <ul key={i} className="lista-da-mensagem">
            {b.itens.map(({ nivel, numero, dentro }, j) => (
              <li key={j} style={{ marginLeft: nivel * 20 }}>
                <span aria-hidden={numero === null}>{numero === null ? (nivel % 2 ? '◦' : '•') : `${numero}.`}</span>
                <span><Trechos trechos={dentro} {...resto} /></span>
              </li>
            ))}
          </ul>
        )
    }
  })
}

const ETIQUETAS = { negrito: 'strong', italico: 'em', sublinhado: 'u', riscado: 's' } as const

function Trechos({ trechos, ...resto }: PropsDosPedacos & { trechos: Trecho[] }) {
  return trechos.map((p, i) => {
    if (p.tipo === 'texto') return <ComMencoes key={i} texto={p.texto} {...resto} />
    if (p.tipo === 'codigo') return <code key={i} className="codigo-curto">{textoCorrido(p.texto, resto.citados)}</code>
    const dentro = <Trechos trechos={p.dentro} {...resto} />
    if (p.tipo === 'spoiler') return resto.parado ? SPOILER : <Spoiler key={i}>{dentro}</Spoiler>
    const Etiqueta = ETIQUETAS[p.tipo]
    return <Etiqueta key={i}>{dentro}</Etiqueta>
  })
}

/** Escondido até a pessoa clicar. */
function Spoiler({ children }: { children: ReactNode }) {
  const [aberto, setAberto] = useState(false)
  if (aberto) return <span className="spoiler aberto">{children}</span>
  return (
    <span
      className="spoiler"
      role="button"
      tabIndex={0}
      aria-label={t('Spoiler. Clique para mostrar.')}
      title={t('Mostrar o spoiler')}
      onClick={() => setAberto(true)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return
        e.preventDefault()
        setAberto(true)
      }}
    >
      <span aria-hidden inert>
        {children}
      </span>
    </span>
  )
}

function ComMencoes({ texto, citados, aTodos, parado }: PropsDoTexto) {
  return partirTexto(texto, citados, aTodos).map((p, i) => {
    if (p.tipo === 'texto') return p.texto
    if (p.tipo === 'pessoa' && !parado) return <PessoaCitada key={i} id={p.id} nome={p.texto} />
    return (
      <span key={i} className="mencao" style={p.tipo === 'cargo' && p.cor ? { color: p.cor } : undefined}>
        {p.texto}
      </span>
    )
  })
}

function PessoaCitada({ id, nome }: { id: string; nome: string }) {
  const gatilho = useGatilho({ id, nome: nome.slice(1), avatar: null })
  return (
    <span className="mencao" {...gatilho}>
      {nome}
    </span>
  )
}

interface Sugestoes<T> {
  campo: RefObject<HTMLTextAreaElement | null>
  texto: string
  /** O que está sendo escrito depois da marca, antes do cursor. */
  escrevendo: RegExp
  achar: (busca: string) => T[]
  /** O que entra no lugar da marca e do que foi escrito depois dela. */
  trocar: (opcao: T) => string
  aoMudar: (texto: string) => void
}

/** Uma lista que aparece ao escrever uma marca, como @ ou /. O campo continua com o foco, e as setas escolhem. */
function useSugestoes<T>({ campo, texto, escrevendo, achar, trocar, aoMudar }: Sugestoes<T>) {
  const [cursor, setCursor] = useState<number | null>(null)
  const [marcada, setMarcada] = useState(0)
  /** Onde estava a marca da lista que a pessoa fechou com Esc. */
  const [fechada, setFechada] = useState<number | null>(null)
  const busca = cursor !== null ? escrevendo.exec(texto.slice(0, cursor))?.[1] : undefined
  const inicio = busca === undefined ? -1 : cursor! - busca.length - 1
  const achadas = busca === undefined || inicio === fechada ? [] : achar(busca)
  const atual = Math.min(marcada, achadas.length - 1)
  useEffect(() => setMarcada(0), [busca])
  useEffect(() => {
    if (busca === undefined) setFechada(null)
  }, [busca === undefined])

  const escolher = (opcao: T) => {
    const antes = texto.slice(0, inicio) + trocar(opcao)
    // O cursor vai para o lugar antes da próxima tecla de quem escreve rápido.
    flushSync(() => {
      aoMudar(antes + texto.slice(cursor!))
      setCursor(null)
    })
    campo.current?.focus()
    campo.current?.setSelectionRange(antes.length, antes.length)
  }
  /** Verdadeiro quando a tecla era para a lista. */
  const aoTeclar = (evento: KeyboardEvent): boolean => {
    if (achadas.length === 0 || evento.nativeEvent.isComposing || evento.ctrlKey || evento.altKey || evento.metaKey) return false
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      setMarcada((atual + (evento.key === 'ArrowDown' ? 1 : achadas.length - 1)) % achadas.length)
    } else if (evento.key === 'Tab' || (evento.key === 'Enter' && !evento.shiftKey)) escolher(achadas[atual]!)
    else if (evento.key === 'Escape') setFechada(inicio)
    else return false
    evento.preventDefault()
    evento.stopPropagation()
    return true
  }
  return { achadas, atual, escolher, apontar: setMarcada, aoTeclar, aoMoverCursor: () => setCursor(campo.current?.selectionStart ?? null), fechar: () => setCursor(null) }
}

/** A lista de quem chamar. */
export function useMencoes(campo: Sugestoes<never>['campo'], texto: string, opcoes: OpcaoDeMencao[] | undefined, aoMudar: (texto: string) => void) {
  /** As que ela escolheu na lista. Com dois nomes iguais, vale a pessoa escolhida. */
  const escolhidas = useRef<OpcaoDeMencao[]>([])
  const lista = useSugestoes<OpcaoDeMencao>({
    campo,
    texto,
    escrevendo: /(?:^|[\s(*_~|])@([^@\n]{0,32})$/,
    achar: (busca) => (opcoes ? acharMencoes(opcoes, busca) : []),
    trocar: (opcao) => {
      escolhidas.current.push(opcao)
      return `@${opcao.nome} `
    },
    aoMudar
  })
  return { ...lista, escolhidas }
}

/** A lista dos comandos, que só valem no começo da mensagem. */
export const useComandos = (campo: Sugestoes<never>['campo'], texto: string, comandos: Comando[], aoMudar: (texto: string) => void) =>
  useSugestoes<Comando>({ campo, texto, escrevendo: /^\/(\S{0,32})$/, achar: (busca) => acharComandos(comandos, busca), trocar: (c) => `/${c.nome} `, aoMudar })

export function ListaDeComandos({ achadas, atual, escolher, apontar }: Pick<ReturnType<typeof useComandos>, 'achadas' | 'atual' | 'escolher' | 'apontar'>) {
  const marcado = useRef<HTMLLIElement>(null)
  useEffect(() => void marcado.current?.scrollIntoView({ block: 'nearest' }), [atual])
  if (achadas.length === 0) return null
  return (
    <ul className="lista-de-mencoes de-comandos" role="listbox" aria-label={t('Comandos')}>
      {achadas.map((c, i) => (
        <li
          key={c.nome}
          ref={i === atual ? marcado : undefined}
          role="option"
          aria-selected={i === atual}
          onPointerMove={() => apontar(i)}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => escolher(c)}
        >
          <strong>/{c.nome}</strong>
          {c.depois && <span className="depois-do-comando">{c.depois}</span>}
          <small>{c.descricao}</small>
        </li>
      ))}
    </ul>
  )
}

export function ListaDeMencoes({ achadas, atual, escolher, apontar }: Pick<ReturnType<typeof useMencoes>, 'achadas' | 'atual' | 'escolher' | 'apontar'>) {
  if (achadas.length === 0) return null
  return (
    <ul className="lista-de-mencoes" role="listbox" aria-label={t('Quem mencionar')}>
      {achadas.map((o, i) => (
        <li
          key={o.codigo}
          role="option"
          aria-selected={i === atual}
          // Sem tirar o foco do campo, o teclado do celular continua aberto.
          onPointerMove={() => apontar(i)}
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => escolher(o)}
        >
          {o.pessoa ? <Foto pessoa={o.pessoa} /> : o.tipo === 'todos' ? <Megaphone aria-hidden size={20} /> : <AtSign aria-hidden size={20} style={{ color: o.cor ?? undefined }} />}
          <strong style={{ color: o.cor ?? undefined }}>{o.pessoa ? o.nome : `@${o.nome}`}</strong>
          {o.detalhe && <small>{o.detalhe}</small>}
        </li>
      ))}
    </ul>
  )
}
