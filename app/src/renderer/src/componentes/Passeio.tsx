import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../../../compartilhado/idioma'
import { passosDoPasseio, type TelaDoPasseio } from '../../../compartilhado/passeio'
import type { Passeio as Estado } from '../usePasseio'
import { Texto } from './Ajuda'
import { useVoz } from '../voz/contexto'

/** Distância entre o quadro, o que ele explica e a borda da janela. */
const MARGEM = 12
/** Folga do contorno em volta do botão. */
const FOLGA = 6
/** O conteúdo da tela chega aos poucos e muda o botão de lugar. */
const MEDIR_MS = 150

interface Lugar {
  x: number
  y: number
  largura: number
  altura: number
}

interface Props {
  passeio: Estado
  celular?: boolean
  aoIr: (tela: TelaDoPasseio) => void
}

/** O tutorial guiado: escurece a tela, destaca um botão de cada vez e explica o que ele faz. */
export function Passeio({ passeio, celular = false, aoIr }: Props) {
  const { estado, ligando } = useVoz()
  // Uma ligação não espera o tutorial, que continua de onde parou.
  if (!passeio.aberto || estado.sala || ligando !== null) return null
  return <Quadro passeio={passeio} celular={celular} aoIr={aoIr} />
}

function Quadro({ passeio, celular, aoIr }: Required<Props>) {
  const { passo: n, irPara, fechar } = passeio
  const [passos] = useState(() => passosDoPasseio(celular))
  const { alvo, tela, titulo, texto } = passos[n]!
  const ultimo = n === passos.length - 1
  const dialogo = useRef<HTMLDialogElement>(null)
  const quadro = useRef<HTMLDivElement>(null)
  const avancar = useRef<HTMLButtonElement>(null)
  const [destaque, setDestaque] = useState<Lugar | null>(null)
  const [canto, setCanto] = useState({ x: 0, y: 0 })
  const id = useId()

  useLayoutEffect(() => {
    const aberto = dialogo.current
    aberto?.showModal()
    return () => aberto?.close()
  }, [])

  const mudar = (novo: number) => {
    const destino = passos[novo]?.tela
    if (destino && destino !== tela) aoIr(destino)
    irPara(novo)
  }
  const sair = () => {
    if (n > 0) aoIr('inicio')
    fechar()
  }

  useLayoutEffect(() => {
    let rolou = false
    const medir = () => {
      const elemento = alvo ? [...document.querySelectorAll<HTMLElement>(`[data-passeio="${alvo}"]`)].find((e) => e.checkVisibility()) : undefined
      if (elemento && !rolou) {
        rolou = true
        elemento.scrollIntoView({ block: elemento.closest('main') ? 'start' : 'nearest' })
      }
      const lugar = elemento ? contornar(elemento.getBoundingClientRect()) : null
      const { offsetWidth, offsetHeight } = quadro.current!
      const novo = lugarDoQuadro(lugar, offsetWidth, offsetHeight)
      setDestaque((antes) => (iguais(antes, lugar) ? antes : lugar))
      setCanto((antes) => (antes.x === novo.x && antes.y === novo.y ? antes : novo))
    }
    medir()
    const relogio = setInterval(medir, MEDIR_MS)
    window.addEventListener('resize', medir)
    return () => {
      clearInterval(relogio)
      window.removeEventListener('resize', medir)
    }
  }, [alvo])

  useEffect(() => avancar.current?.focus(), [n])

  return createPortal(
    <dialog
      ref={dialogo}
      className="passeio"
      aria-label={t('Tutorial guiado')}
      aria-describedby={id}
      onCancel={(e) => {
        e.preventDefault()
        // No celular, o gesto de voltar é fácil de fazer sem querer.
        if (celular && n > 0) mudar(n - 1)
        else sair()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' && !ultimo) mudar(n + 1)
        if (e.key === 'ArrowLeft' && n > 0) mudar(n - 1)
      }}
    >
      <div
        className={destaque ? 'destaque-do-passeio' : 'destaque-do-passeio sem-alvo'}
        style={destaque ? { left: destaque.x, top: destaque.y, width: destaque.largura, height: destaque.altura } : undefined}
      />
      <div ref={quadro} className="quadro-do-passeio" style={{ left: canto.x, top: canto.y }}>
        <div id={id} aria-live="polite">
          <h2>{titulo}</h2>
          <p>
            <Texto>{texto}</Texto>
          </p>
        </div>
        {n > 0 && (
          <div className="andamento-do-passeio">
            <progress aria-hidden max={passos.length - 1} value={n} />
            <span>{t('{n} de {total}', { n, total: passos.length - 1 })}</span>
          </div>
        )}
        <div className="botoes-do-passeio">
          {!ultimo && (
            <button type="button" className="pular" onClick={sair}>
              {t('Pular tutorial')}
            </button>
          )}
          {n > 0 && (
            <button type="button" className="secundario" onClick={() => mudar(n - 1)}>
              {t('Voltar')}
            </button>
          )}
          <button ref={avancar} type="button" className="principal" onClick={() => (ultimo ? sair() : mudar(n + 1))}>
            {n === 0 ? t('Começar') : ultimo ? t('Concluir') : t('Próximo')}
          </button>
        </div>
      </div>
    </dialog>,
    document.body
  )
}

const iguais = (a: Lugar | null, b: Lugar | null) =>
  a === b || (a !== null && b !== null && a.x === b.x && a.y === b.y && a.largura === b.largura && a.altura === b.altura)

/** O contorno do botão, sem passar da janela. */
function contornar(caixa: DOMRect): Lugar {
  const x = Math.max(2, caixa.left - FOLGA)
  const y = Math.max(2, caixa.top - FOLGA)
  return {
    x,
    y,
    largura: Math.min(innerWidth - 2, caixa.right + FOLGA) - x,
    altura: Math.min(innerHeight - 2, caixa.bottom + FOLGA) - y
  }
}

/** Embaixo, em cima ou ao lado do destaque, onde couber. Sem destaque, no meio. */
export function lugarDoQuadro(alvo: Lugar | null, largura: number, altura: number, janela = { largura: innerWidth, altura: innerHeight }) {
  const caber = (valor: number, tamanho: number, total: number) => Math.round(Math.max(MARGEM, Math.min(valor, total - tamanho - MARGEM)))
  if (!alvo) return { x: caber((janela.largura - largura) / 2, largura, janela.largura), y: caber((janela.altura - altura) / 2, altura, janela.altura) }
  const x = caber(alvo.x + alvo.largura / 2 - largura / 2, largura, janela.largura)
  const y = caber(alvo.y + alvo.altura / 2 - altura / 2, altura, janela.altura)
  const embaixo = alvo.y + alvo.altura + MARGEM
  const emCima = alvo.y - MARGEM - altura
  const direita = alvo.x + alvo.largura + MARGEM
  const esquerda = alvo.x - MARGEM - largura
  if (embaixo + altura + MARGEM <= janela.altura) return { x, y: Math.round(embaixo) }
  if (emCima >= MARGEM) return { x, y: Math.round(emCima) }
  if (direita + largura + MARGEM <= janela.largura) return { x: Math.round(direita), y }
  if (esquerda >= MARGEM) return { x: Math.round(esquerda), y }
  // Não cabe em lado nenhum: fica na ponta com mais espaço.
  const sobraEmbaixo = janela.altura - alvo.y - alvo.altura
  return { x, y: caber(sobraEmbaixo >= alvo.y ? janela.altura : 0, altura, janela.altura) }
}
