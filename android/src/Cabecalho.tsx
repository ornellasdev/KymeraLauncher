import { ArrowLeft, RefreshCw } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { t } from '@app/compartilhado/idioma'
import { BotaoDeAtualizar } from '@app/renderer/src/componentes/BotaoDeAtualizar'
import { BotaoRelatar } from '@app/renderer/src/componentes/Relatar'

interface Props {
  titulo: string
  detalhe?: string
  aoVoltar?: () => void
  /** O gesto de voltar do celular usa este botão, em uma página aberta dentro de outra. */
  volta?: boolean
  aoAtualizar?: () => Promise<void>
  children?: ReactNode
}

/** Título grande no alto, como nos aplicativos da Samsung, que rola junto com a tela. */
export function Cabecalho({ titulo, detalhe, aoVoltar, volta, aoAtualizar, children }: Props) {
  const [atualizando, setAtualizando] = useState(false)
  const atualizar = async () => {
    setAtualizando(true)
    await aoAtualizar?.()
    setAtualizando(false)
  }
  return (
    <>
    {/* Só nas telas principais, em uma linha própria, para não apertar o título. */}
    {!aoVoltar && <BotaoDeAtualizar />}
    <header className="cabecalho">
      {aoVoltar && (
        <button type="button" className="icone" data-volta={volta || undefined} aria-label={t('Voltar')} onClick={aoVoltar}>
          <ArrowLeft aria-hidden size={24} />
        </button>
      )}
      <div>
        <h1>{titulo}</h1>
        {detalhe && <p>{detalhe}</p>}
      </div>
      <BotaoRelatar noPasseio="relatar-bug" />
      {children}
      {aoAtualizar && (
        <button
          type="button"
          className={atualizando ? 'icone girando' : 'icone'}
          aria-label={t('Atualizar')}
          data-passeio="atualizar"
          disabled={atualizando}
          onClick={atualizar}
        >
          <RefreshCw aria-hidden size={22} />
        </button>
      )}
    </header>
    </>
  )
}
