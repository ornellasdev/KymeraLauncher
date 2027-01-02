import { CircleHelp, MessageSquareMore, Plus, Settings } from 'lucide-react'
import type { ServidorNaTela } from '../../../compartilhado/api'
import { Novas } from './ListaAmigos'
import { mencoesDoServidor, novasDoServidor, SimboloDoServidor } from './Servidores'
import { t } from '../../../compartilhado/idioma'

interface Props {
  tela: string
  /** Mensagens que a pessoa ainda não leu. */
  novas: number
  abrirSocial: () => void
  servidores: ServidorNaTela[]
  /** Id do servidor aberto. */
  servidor: string | null
  abrirServidor: (id: string) => void
  adicionarServidor: () => void
  abrirAjuda: () => void
  abrirConfiguracoes: () => void
}

export function BarraLateral(props: Props) {
  const { tela, novas, abrirSocial, servidores, servidor, abrirServidor, abrirAjuda, abrirConfiguracoes } = props
  return (
    <aside className="lateral" aria-label={t('Servidores')}>
      <button
        type="button"
        className="icone"
        title={t('Conversas')}
        data-passeio="conversas"
        aria-current={tela === 'social' ? 'page' : undefined}
        onClick={abrirSocial}
      >
        <MessageSquareMore aria-hidden size={26} />
        <span className="so-leitor">{t('Conversas')}</span>
        <Novas quantas={novas} />
      </button>
      <hr />
      <div className="servidores">
        {servidores.map((s) => (
          <button
            key={s.id}
            type="button"
            title={s.nome}
            aria-current={tela === 'servidores' && s.id === servidor ? 'page' : undefined}
            onClick={() => abrirServidor(s.id)}
          >
            <SimboloDoServidor servidor={s} />
            <span className="so-leitor">{s.nome}</span>
            <Novas quantas={novasDoServidor(s)} mencoes={mencoesDoServidor(s)} />
          </button>
        ))}
      </div>
      <button
        type="button"
        className="redondo"
        aria-label={t('Adicionar servidor')}
        title={t('Adicionar servidor: criar ou entrar com convite')}
        data-passeio="adicionar-servidor"
        onClick={props.adicionarServidor}
      >
        <Plus aria-hidden size={22} />
      </button>
      <button
        type="button"
        className="icone"
        aria-label={t('Ajuda')}
        title={t('Ajuda e tutoriais')}
        data-passeio="ajuda"
        aria-current={tela === 'ajuda' ? 'page' : undefined}
        onClick={abrirAjuda}
      >
        <CircleHelp aria-hidden size={25} />
      </button>
      <button
        type="button"
        className="icone"
        aria-label={t('Configurações')}
        title={t('Configurações')}
        data-passeio="configuracoes"
        aria-current={tela === 'configuracoes' ? 'page' : undefined}
        onClick={abrirConfiguracoes}
      >
        <Settings aria-hidden size={25} />
      </button>
    </aside>
  )
}
