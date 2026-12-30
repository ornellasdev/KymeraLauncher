import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { t } from '../../../compartilhado/idioma'
import { chaveDoJogo } from '../../../compartilhado/partida'

const MAIS_SUGESTOES = 100

interface Props {
  valor: string
  /** Nomes para sugerir, na ordem em que aparecem. */
  sugestoes: string[]
  aoMudar: (nome: string) => void
  autoFocus?: boolean
}

/**
 * O nome de um jogo, escrito à mão ou escolhido de uma lista.
 * A lista é nossa porque a do `<datalist>` sai transparente no Android, por cima do que está embaixo.
 */
export function CampoDoJogo({ valor, sugestoes, aoMudar, autoFocus }: Props) {
  const id = useId()
  const lista = useRef<HTMLUListElement>(null)
  const [aberta, setAberta] = useState(false)
  const [ativa, setAtiva] = useState(-1)
  const nome = valor.trim()

  const opcoes = useMemo(() => {
    const chave = nome && chaveDoJogo(nome)
    const achadas = sugestoes.filter((s) => chaveDoJogo(s).includes(chave)).slice(0, MAIS_SUGESTOES)
    // O que a pessoa escreveu vem primeiro e sempre vale, mesmo que nenhuma lista conheça o jogo.
    return nome && !achadas.includes(nome) ? [nome, ...achadas] : achadas
  }, [nome, sugestoes])
  const mostrar = aberta && opcoes.length > 0

  useEffect(() => {
    if (mostrar && ativa >= 0) lista.current?.children[ativa]?.scrollIntoView({ block: 'nearest' })
  }, [mostrar, ativa])

  const abrir = (sim: boolean) => {
    setAberta(sim)
    setAtiva(-1)
  }
  const escolher = (opcao: string) => {
    aoMudar(opcao)
    abrir(false)
  }
  const teclar = (evento: KeyboardEvent) => {
    if (evento.nativeEvent.isComposing) return
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      if (!mostrar) return abrir(true)
      const passo = evento.key === 'ArrowDown' ? 1 : -1
      setAtiva((a) => (a < 0 && passo < 0 ? opcoes.length - 1 : (a + passo + opcoes.length) % opcoes.length))
    } else if (mostrar && (evento.key === 'Enter' || evento.key === 'Escape')) {
      // Com a lista aberta, estas teclas são dela, e não do diálogo.
      evento.preventDefault()
      const opcao = opcoes[ativa]
      if (evento.key === 'Enter' && opcao !== undefined) escolher(opcao)
      else abrir(false)
    }
  }

  return (
    <div className="campo-do-jogo">
      <label className="campo">
        {t('Jogo')}
        <input
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={mostrar}
          aria-controls={mostrar ? id : undefined}
          aria-activedescendant={mostrar && ativa >= 0 ? `${id}-${ativa}` : undefined}
          value={valor}
          onChange={(e) => {
            aoMudar(e.target.value)
            abrir(true)
          }}
          onClick={() => abrir(true)}
          onKeyDown={teclar}
          onBlur={() => abrir(false)}
          placeholder={t('Da sua biblioteca, ou outro')}
          maxLength={120}
          autoComplete="off"
          required
          autoFocus={autoFocus}
        />
      </label>
      {mostrar && (
        // Sem tirar o foco do campo, para o toque chegar à opção antes de a lista fechar.
        <ul ref={lista} id={id} role="listbox" aria-label={t('Jogos')} onMouseDown={(e) => e.preventDefault()}>
          {opcoes.map((opcao, i) => (
            <li key={opcao} id={`${id}-${i}`} role="option" aria-selected={i === ativa} onClick={() => escolher(opcao)}>
              {i === 0 && opcao === nome && !sugestoes.includes(nome) ? t('Usar “{nome}”', { nome }) : opcao}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
