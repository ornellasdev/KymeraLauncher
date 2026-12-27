import { Gamepad2, Smartphone } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import type { JogoAbertoNaTela } from '../../../compartilhado/api'
import { formatarDesde } from '../formato'

const CONTAR_MS = 15_000

/** Uma imagem de fora. Se ela não abrir, aparece o que vem no lugar. */
export function Imagem({ endereco, classe, reserva = null }: { endereco: string | null | undefined; classe?: string; reserva?: ReactNode }) {
  const [falhou, setFalhou] = useState<string | null>(null)
  if (!endereco || falhou === endereco) return reserva
  return <img className={classe} src={endereco} alt="" onError={() => setFalhou(endereco)} />
}

/** A capa do jogo ou, sem ela, um desenho. */
export const CapaDoJogo = ({ jogo, classe }: { jogo: Pick<JogoAbertoNaTela, 'capa' | 'noCelular'>; classe?: string }) => (
  <Imagem
    endereco={jogo.capa}
    classe={classe}
    reserva={jogo.noCelular ? <Smartphone aria-hidden size={24} /> : <Gamepad2 aria-hidden size={24} />}
  />
)

/** O nome do jogo com o ícone dele na frente. */
export const NomeDoJogo = ({ jogo }: { jogo: Pick<JogoAbertoNaTela, 'nome' | 'icone'> }) => (
  <strong className="nome-do-jogo">
    <Imagem endereco={jogo.icone} />
    <span>{jogo.nome}</span>
  </strong>
)

/** "há 35 min", contando enquanto está na tela. */
export function TempoDeJogo({ desde }: { desde: number | undefined }) {
  const [, contar] = useState(0)
  useEffect(() => {
    if (desde === undefined) return
    const relogio = setInterval(() => contar((n) => n + 1), CONTAR_MS)
    return () => clearInterval(relogio)
  }, [desde])
  return desde === undefined ? null : <span className="tempo-de-jogo">{formatarDesde(desde)}</span>
}
