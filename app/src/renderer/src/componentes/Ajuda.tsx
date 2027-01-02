import { ArrowRight, CalendarDays, ChevronDown, CircleUserRound, CloudUpload, Gamepad2, Keyboard, Layers, NotebookPen, Phone, Search, Server, ShieldCheck, Signpost, Smartphone, SquareSlash, Tag, Trophy, UserPlus, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { perguntas, tutoriais, type DestinoDaAjuda } from '../../../compartilhado/ajuda'
import { t } from '../../../compartilhado/idioma'
import { normalizar } from '../formato'

const ICONES: Record<string, LucideIcon> = {
  jogos: Gamepad2,
  amigos: UserPlus,
  chamada: Phone,
  servidor: Server,
  partida: CalendarDays,
  saves: CloudUpload,
  conquistas: Trophy,
  preco: Tag,
  backlog: NotebookPen,
  perfil: CircleUserRound,
  'jogo-no-celular': Smartphone,
  overlay: Layers,
  atalhos: Keyboard,
  comandos: SquareSlash,
  'duas-etapas': ShieldCheck
}

const DESTINOS: Record<DestinoDaAjuda, string> = {
  biblioteca: t('Biblioteca'),
  amigos: t('Amigos'),
  'novo-servidor': t('Adicionar servidor'),
  partidas: t('Partidas'),
  conquistas: t('Conquistas'),
  saves: 'Saves',
  perfil: t('Perfil'),
  backlog: t('Backlog'),
  conta: t('Conta'),
  privacidade: t('Dados e privacidade'),
  atividade: t('Atividade'),
  overlay: 'Overlay',
  atalhos: t('Atalhos do teclado')
}

/** O que está entre `**` é o nome de um botão ou de uma tela. */
export function Texto({ children }: { children: string }) {
  return children.split('**').map((parte, i) => (i % 2 ? <strong key={i}>{parte}</strong> : parte))
}

interface Props {
  celular?: boolean
  verPasseio: () => void
  aoIr: (destino: DestinoDaAjuda) => void
}

/** Os tutoriais e as perguntas frequentes, no computador e no celular. */
export function Ajuda({ celular = false, verPasseio, aoIr }: Props) {
  const [busca, setBusca] = useState('')
  const palavras = normalizar(busca).split(/\s+/).filter(Boolean)
  const serve = (...textos: string[]) => {
    const texto = normalizar(textos.join(' ').replaceAll('**', ''))
    return palavras.every((p) => texto.includes(p))
  }
  const passos = tutoriais(celular).filter((x) => serve(x.titulo, ...x.passos))
  const grupos = perguntas(celular)
    .map((g) => ({ ...g, perguntas: g.perguntas.filter((p) => serve(p.pergunta, p.resposta)) }))
    .filter((g) => g.perguntas.length > 0)
  return (
    <div className="ajuda">
      <p className="nota">{t('Passo a passo e respostas para as dúvidas mais comuns.')}</p>
      <button type="button" className="secundario ver-o-passeio" onClick={verPasseio}>
        <Signpost aria-hidden size={18} />
        {t('Ver o tutorial guiado')}
      </button>
      <label className="busca">
        <Search aria-hidden size={18} />
        <input type="search" aria-label={t('Procurar na ajuda')} placeholder={t('Procurar na ajuda')} value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      {passos.length > 0 && (
        <section aria-label={t('Tutoriais')}>
          <h2>{t('Tutoriais')}</h2>
          <div className="itens-da-ajuda">
            {passos.map(({ id, titulo, passos, destino }) => {
              const Icone = ICONES[id] ?? Gamepad2
              return (
                <details key={id}>
                  <summary>
                    <Icone aria-hidden size={22} strokeWidth={1.75} />
                    <span>{titulo}</span>
                    <ChevronDown aria-hidden size={18} />
                  </summary>
                  <ol>
                    {passos.map((passo) => (
                      <li key={passo}>
                        <Texto>{passo}</Texto>
                      </li>
                    ))}
                  </ol>
                  <button type="button" className="secundario" onClick={() => aoIr(destino)}>
                    {destino === 'novo-servidor' ? DESTINOS[destino] : t('Abrir {nome}', { nome: DESTINOS[destino] })}
                    <ArrowRight aria-hidden size={18} />
                  </button>
                </details>
              )
            })}
          </div>
        </section>
      )}
      {grupos.length > 0 && (
        <section aria-label={t('Perguntas frequentes')}>
          <h2>{t('Perguntas frequentes')}</h2>
          {grupos.map((g) => (
            <div key={g.nome}>
              <h3>{g.nome}</h3>
              <div className="itens-da-ajuda">
                {g.perguntas.map(({ pergunta, resposta }) => (
                  <details key={pergunta}>
                    <summary>
                      <span>{pergunta}</span>
                      <ChevronDown aria-hidden size={18} />
                    </summary>
                    <p>
                      <Texto>{resposta}</Texto>
                    </p>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
      {passos.length + grupos.length === 0 && <p role="status">{t('Nada encontrado. Tente outra palavra.')}</p>}
    </div>
  )
}
