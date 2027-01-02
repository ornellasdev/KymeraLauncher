import { AtSign, Megaphone } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { Citados } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { partirTexto } from '../../../compartilhado/mencoes'
import { acharMencoes, type OpcaoDeMencao } from '../mensagens'
import { useGatilho } from '../miniPerfil'
import { Foto } from './ListaAmigos'

interface PropsDoTexto {
  texto: string
  citados?: Citados
  aTodos?: boolean
  /** Dentro de um botão, o nome não abre o mini perfil. */
  parado?: boolean
}

/** O texto de uma mensagem, com as menções em destaque. */
export function TextoDaMensagem({ texto, citados, aTodos, parado }: PropsDoTexto) {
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

/** O que está sendo escrito depois do último @, antes do cursor. */
const ESCREVENDO = /(?:^|[\s(])@([^@\n]{0,32})$/

/** A lista que aparece ao escrever @. O campo continua com o foco, e as setas escolhem. */
export function useMencoes(campo: RefObject<HTMLTextAreaElement | null>, texto: string, opcoes: OpcaoDeMencao[] | undefined, aoMudar: (texto: string) => void) {
  const [cursor, setCursor] = useState<number | null>(null)
  const [marcada, setMarcada] = useState(0)
  /** Onde estava o @ da lista que a pessoa fechou com Esc. */
  const [fechada, setFechada] = useState<number | null>(null)
  /** As que ela escolheu na lista. Com dois nomes iguais, vale a pessoa escolhida. */
  const escolhidas = useRef<OpcaoDeMencao[]>([])
  const busca = opcoes && cursor !== null ? ESCREVENDO.exec(texto.slice(0, cursor))?.[1] : undefined
  const inicio = busca === undefined ? -1 : cursor! - busca.length - 1
  const achadas = busca === undefined || inicio === fechada ? [] : acharMencoes(opcoes!, busca)
  const atual = Math.min(marcada, achadas.length - 1)
  useEffect(() => setMarcada(0), [busca])

  const escolher = (opcao: OpcaoDeMencao) => {
    const antes = `${texto.slice(0, inicio)}@${opcao.nome} `
    escolhidas.current.push(opcao)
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
    if (achadas.length === 0 || evento.nativeEvent.isComposing) return false
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      setMarcada((atual + (evento.key === 'ArrowDown' ? 1 : achadas.length - 1)) % achadas.length)
    } else if (evento.key === 'Tab' || (evento.key === 'Enter' && !evento.shiftKey)) escolher(achadas[atual]!)
    else if (evento.key === 'Escape') setFechada(inicio)
    else return false
    evento.preventDefault()
    evento.stopPropagation()
    return true
  }
  return { achadas, atual, escolher, apontar: setMarcada, escolhidas, aoTeclar, aoMoverCursor: () => setCursor(campo.current?.selectionStart ?? null), fechar: () => setCursor(null) }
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
