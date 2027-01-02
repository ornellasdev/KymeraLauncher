import { Gamepad2, Hash, Search, Volume2 } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { AmigosNaTela, ConversaNaTela, JogoNaTela, ServidorNaTela } from '../../../compartilhado/api'
import { t } from '../../../compartilhado/idioma'
import { acharDestinos, juntarDestinos, type Destino } from '../buscaRapida'
import { Dialogo } from './Dialogo'
import { Foto, Novas } from './ListaAmigos'
import { SimboloDoServidor } from './Servidores'

interface Props {
  servidores: ServidorNaTela[]
  amigos: AmigosNaTela['amigos']
  conversas: ConversaNaTela[]
  jogos: JogoNaTela[]
  abrirCanal: (servidor: string, canal: number) => void
  abrirServidor: (id: string) => void
  conversar: (amigo: string) => void
  abrirJogo: (id: string) => void
  aoFechar: () => void
}

/** Leva a qualquer canal, servidor, amigo ou jogo sem sair do teclado. */
export function BuscaRapida({ servidores, amigos, conversas, jogos, abrirCanal, abrirServidor, conversar, abrirJogo, aoFechar }: Props) {
  const [busca, setBusca] = useState('')
  const [marcado, setMarcado] = useState(0)
  const idDaLista = useId()
  const campo = useRef<HTMLInputElement>(null)
  const atual = useRef<HTMLLIElement>(null)
  const destinos = useMemo(() => juntarDestinos({ servidores, amigos, conversas, jogos }), [servidores, amigos, conversas, jogos])
  const achados = acharDestinos(destinos, busca, conversas)
  const qual = Math.min(marcado, achados.length - 1)
  useEffect(() => setMarcado(0), [busca])
  // O diálogo põe o foco no primeiro botão ao abrir, e isto vem depois.
  useEffect(() => campo.current?.focus(), [])
  useEffect(() => void atual.current?.scrollIntoView({ block: 'nearest' }), [qual])

  const ir = (destino: Destino) => {
    aoFechar()
    if (destino.tipo === 'amigo') conversar(destino.pessoa.id)
    else if (destino.tipo === 'servidor') abrirServidor(destino.servidor.id)
    else if (destino.tipo === 'jogo') abrirJogo(destino.jogo)
    else abrirCanal(destino.servidor, destino.canal)
  }
  return (
    <Dialogo titulo={t('Para onde você quer ir?')} confirmar={null} comX aoFechar={aoFechar}>
      <div
        className="busca-rapida"
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          // O mesmo atalho que abre também fecha.
          if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') aoFechar()
          else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && achados.length > 0) setMarcado((qual + (e.key === 'ArrowDown' ? 1 : achados.length - 1)) % achados.length)
          else if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
            if (achados[qual]) ir(achados[qual])
          } else return
          e.preventDefault()
        }}
      >
        <label className="busca">
          <Search aria-hidden size={18} />
          <input
            type="search"
            ref={campo}
            role="combobox"
            aria-expanded
            aria-controls={idDaLista}
            aria-activedescendant={achados[qual] && `${idDaLista}-${qual}`}
            aria-label={t('Canal, servidor, amigo ou jogo')}
            placeholder={t('Canal, servidor, amigo ou jogo')}
            maxLength={100}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <ul id={idDaLista} role="listbox" aria-label={t('Lugares')}>
          {achados.map((d, i) => (
            <li key={d.chave} id={`${idDaLista}-${i}`} ref={i === qual ? atual : undefined} role="option" aria-selected={i === qual} onPointerMove={() => setMarcado(i)} onClick={() => ir(d)}>
              {d.tipo === 'amigo' ? (
                <Foto pessoa={d.pessoa} />
              ) : d.tipo === 'servidor' ? (
                <SimboloDoServidor servidor={d.servidor} />
              ) : d.tipo === 'jogo' ? (
                <Gamepad2 aria-hidden size={20} />
              ) : d.tipo === 'voz' ? (
                <Volume2 aria-label={t('Canal de voz')} size={20} />
              ) : (
                <Hash aria-label={t('Canal de texto')} size={20} />
              )}
              <strong>{d.nome}</strong>
              {d.detalhe && <small>{d.detalhe}</small>}
              <Novas quantas={d.novas} mencoes={d.tipo === 'amigo' ? 0 : d.mencoes} />
            </li>
          ))}
        </ul>
        {achados.length === 0 && <p role="status">{busca.trim() ? t('Nada com esse nome.') : t('Escreva o nome de um canal, servidor, amigo ou jogo.')}</p>}
        <p className="dica-da-busca">{t('Comece com @ para amigos, # para canais de texto, ! para canais de voz e * para servidores.')}</p>
      </div>
    </Dialogo>
  )
}
