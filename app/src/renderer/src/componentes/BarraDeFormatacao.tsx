import { Bold, Code, EyeOff, Italic, Strikethrough, Underline } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import type { MarcaDoEstilo } from '../../../compartilhado/formatacao'
import { t } from '../../../compartilhado/idioma'

const BOTOES: { estilo: MarcaDoEstilo; nome: string; icone: typeof Bold; teclas?: string }[] = [
  { estilo: 'negrito', nome: t('Negrito'), icone: Bold, teclas: 'b' },
  { estilo: 'italico', nome: t('Itálico'), icone: Italic, teclas: 'i' },
  { estilo: 'sublinhado', nome: t('Sublinhado'), icone: Underline, teclas: 'u' },
  { estilo: 'riscado', nome: t('Riscado'), icone: Strikethrough, teclas: 'shift+x' },
  { estilo: 'codigo', nome: t('Código|formatação'), icone: Code },
  { estilo: 'spoiler', nome: t('Spoiler: fica escondido até clicar'), icone: EyeOff }
]

/** O estilo que estas teclas pedem no campo de escrever. Só vale com algo selecionado. */
export function estiloDoAtalho({ key, ctrlKey, metaKey, altKey, shiftKey, currentTarget }: KeyboardEvent): MarcaDoEstilo | undefined {
  const { selectionStart, selectionEnd } = currentTarget as HTMLTextAreaElement
  if (!(ctrlKey || metaKey) || altKey || selectionStart === selectionEnd) return undefined
  return BOTOES.find((b) => b.teclas === `${shiftKey ? 'shift+' : ''}${key.toLowerCase()}`)?.estilo
}

/** Aparece em cima do campo quando a pessoa seleciona um trecho, também no celular. */
export function BarraDeFormatacao({ aoFormatar }: { aoFormatar: (estilo: MarcaDoEstilo) => void }) {
  return (
    <div className="barra-de-formatacao" role="toolbar" aria-label={t('Formatar o texto')}>
      {BOTOES.map(({ estilo, nome, icone: Icone }) => (
        // Sem tirar o foco do campo, a seleção continua.
        <button key={estilo} type="button" className="icone" aria-label={nome} title={nome} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => aoFormatar(estilo)}>
          <Icone aria-hidden size={18} />
        </button>
      ))}
    </div>
  )
}
