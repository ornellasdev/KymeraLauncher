import { ArrowLeft, ChevronRight, Hash, Plus, Search, Server } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ApiDoGuard, CanalNaTela, ServidorNaTela } from '@app/compartilhado/api'
import { irDepois, LateralDoCanal, silenciarCanal, useAlvo, type Lateral } from '@app/renderer/src/componentes/Canal'
import { useComandosDoCanal } from '@app/renderer/src/componentes/ComandosDoCanal'
import { CategoriaAberta, categoriasDoServidor, type CategoriaDoServidor } from '@app/renderer/src/componentes/ConfiguracoesDoServidor'
import { Conversa } from '@app/renderer/src/componentes/Conversa'
import { ProtejaOServidor } from '@app/renderer/src/componentes/DuasEtapas'
import { Novas } from '@app/renderer/src/componentes/ListaAmigos'
import { JogosEmComum } from '@app/renderer/src/componentes/JogosEmComum'
import { BotaoCriarPartida, ListaDePartidas } from '@app/renderer/src/componentes/Partidas'
import { BotaoRelatar, OpcaoRelatar } from '@app/renderer/src/componentes/Relatar'
import { Sala } from '@app/renderer/src/componentes/Sala'
import {
  BotaoConvidar,
  CanaisDoServidor,
  canaisDeTexto,
  CapaDoServidor,
  type LugarNoServidor,
  MembrosDoServidor,
  mencoesDoServidor,
  novasDoServidor,
  OpcoesDoCanal,
  OpcoesDoServidor,
  salaDoCanal,
  SimboloDoServidor,
  useMembros
} from '@app/renderer/src/componentes/Servidores'
import { Vazio } from '@app/renderer/src/componentes/Vazio'
import { NomeDoServidor } from '@app/renderer/src/componentes/Verificado'
import { mensagensDoCanal, quemDaParaChamar } from '@app/renderer/src/mensagens'
import { ContextoDosMembros } from '@app/renderer/src/miniPerfil'
import { Cabecalho } from '../Cabecalho'
import { pode } from '@app/compartilhado/permissoes'
import { t } from '@app/compartilhado/idioma'

interface PropsLista {
  servidores: ServidorNaTela[]
  aoAbrir: (id: string) => void
  aoAdicionar: () => void
  abrirBusca: () => void
}

export function Servidores({ servidores, aoAbrir, aoAdicionar, abrirBusca }: PropsLista) {
  return (
    <>
      <Cabecalho titulo={t('Servidores')}>
        <button type="button" className="icone" aria-label={t('Ir para um canal, servidor, amigo ou jogo')} onClick={abrirBusca}>
          <Search aria-hidden size={24} />
        </button>
        <button type="button" className="icone" data-passeio="adicionar-servidor" aria-label={t('Adicionar servidor')} onClick={aoAdicionar}>
          <Plus aria-hidden size={26} />
        </button>
      </Cabecalho>
      {servidores.length === 0 ? (
        <Vazio icone={Server} titulo={t('Reúna a galera')} texto={t('Crie um servidor, ou entre em um com o código ou o link do convite.')}>
          <div className="acoes">
            <button type="button" className="principal" onClick={aoAdicionar}>
              <Plus aria-hidden size={20} />
              {t('Adicionar servidor')}
            </button>
          </div>
        </Vazio>
      ) : (
        <ul className="lista-servidores">
          {servidores.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => aoAbrir(s.id)}>
                <SimboloDoServidor servidor={s} />
                <strong>
                  <NomeDoServidor servidor={s} />
                </strong>
                <Novas quantas={novasDoServidor(s)} mencoes={mencoesDoServidor(s)} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

interface Props {
  guard: ApiDoGuard
  /** Some se a pessoa sair, for removida ou o servidor for apagado. */
  servidor: ServidorNaTela | undefined
  /** Ids dos amigos, que são quem dá para convidar para uma partida. */
  amigos: string[]
  lugar?: LugarNoServidor
  aoAbrir: (lugar: LugarNoServidor) => void
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

export function Servidor(props: Props) {
  const membros = useMembros(props.servidor)
  return (
    <ContextoDosMembros value={membros.membros}>
      <PaginaDoServidor {...props} membros={membros} />
    </ContextoDosMembros>
  )
}

function PaginaDoServidor({ guard, servidor, amigos, lugar, membros, aoAbrir, aoVoltar, aoFalhar }: Props & { membros: ReturnType<typeof useMembros> }) {
  const canal = servidor?.canais.find((c) => c.id === lugar)
  const sumiu = !servidor || (typeof lugar === 'number' && !canal)
  useEffect(() => {
    if (sumiu) aoVoltar()
  }, [sumiu, aoVoltar])
  if (!servidor) return null
  if (canal) {
    const abrirMembros = () => aoAbrir('membros')
    return <Canal servidor={servidor} canal={canal} membros={membros} abrirMembros={abrirMembros} aoAbrir={aoAbrir} aoVoltar={aoVoltar} aoFalhar={aoFalhar} />
  }
  const primeiro = canaisDeTexto(servidor)[0]?.id
  if (lugar === 'eventos') {
    return (
      <>
        <Cabecalho titulo={t('Eventos')} detalhe={servidor.nome} aoVoltar={aoVoltar} />
        <ListaDePartidas semTitulo servidor={servidor.id} rascunho={{ canal: primeiro }} aoFalhar={aoFalhar} />
      </>
    )
  }
  if (lugar === 'jogos') {
    return (
      <>
        <Cabecalho titulo={t('Jogos em comum')} detalhe={servidor.nome} aoVoltar={aoVoltar} />
        <JogosEmComum semTitulo pessoas={membros.membros?.filter((m) => !m.eu) ?? null} amigos={amigos} canal={primeiro} />
      </>
    )
  }
  if (lugar === 'configuracoes') return <Configuracoes servidor={servidor} membros={membros} aoVoltar={aoVoltar} aoFalhar={aoFalhar} />
  if (lugar === 'membros') {
    return (
      <>
        <Cabecalho titulo={t('Membros')} detalhe={servidor.nome} aoVoltar={aoVoltar}>
          <BotaoConvidar servidor={servidor} />
        </Cabecalho>
        <MembrosDoServidor servidor={servidor} {...membros} aoFalhar={aoFalhar} />
      </>
    )
  }
  return (
    <>
      <CapaDoServidor servidor={servidor}>
        <BotaoVoltar aoVoltar={aoVoltar} />
        <BotaoRelatar />
        <OpcoesDoServidor servidor={servidor} aoAbrir={aoAbrir} />
      </CapaDoServidor>
      <ProtejaOServidor dono={servidor.papel === 'dono'} celular guard={guard} />
      <CanaisDoServidor servidor={servidor} paginas={['eventos', 'jogos', 'membros']} aoAbrir={aoAbrir} />
    </>
  )
}

/** A lista das categorias e, por cima dela, a que foi aberta. */
function Configuracoes({ servidor, membros, aoVoltar, aoFalhar }: { servidor: ServidorNaTela; membros: ReturnType<typeof useMembros>; aoVoltar: () => void; aoFalhar: (erro: string) => void }) {
  const [escolhida, setEscolhida] = useState<CategoriaDoServidor | null>(null)
  const categorias = categoriasDoServidor(servidor)
  const aberta = categorias.find((c) => c.id === escolhida)
  const nenhuma = categorias.length === 0
  useEffect(() => {
    if (nenhuma) aoVoltar()
  }, [nenhuma, aoVoltar])
  if (aberta) {
    return (
      <div className="configuracoes do-servidor">
        <Cabecalho titulo={aberta.nome} detalhe={servidor.nome} volta aoVoltar={() => setEscolhida(null)} />
        <div className="categoria">
          <CategoriaAberta servidor={servidor} categoria={aberta.id} membros={membros} aoFalhar={aoFalhar} />
        </div>
      </div>
    )
  }
  return (
    <div className="configuracoes">
      <Cabecalho titulo={t('Configurações do servidor')} detalhe={servidor.nome} aoVoltar={aoVoltar} />
      <section className="categorias" aria-label={t('Configurações do servidor')}>
        {categorias.map(({ id, nome, icone: Icone }) => (
          <button key={id} type="button" onClick={() => setEscolhida(id)}>
            <Icone aria-hidden size={22} />
            <span>
              <strong>{nome}</strong>
            </span>
            <ChevronRight aria-hidden size={20} />
          </button>
        ))}
      </section>
    </div>
  )
}

const BotaoVoltar = ({ aoVoltar }: { aoVoltar: () => void }) => (
  <button type="button" className="icone voltar" aria-label={t('Voltar')} onClick={aoVoltar}>
    <ArrowLeft aria-hidden size={24} />
  </button>
)

interface PropsDoCanal {
  servidor: ServidorNaTela
  canal: CanalNaTela
  membros: ReturnType<typeof useMembros>
  abrirMembros: () => void
  aoAbrir: (canal: number) => void
  aoVoltar: () => void
  aoFalhar: (erro: string) => void
}

/** Um canal de texto, com a busca e as fixadas por cima dele, ou uma sala de voz. */
function Canal({ servidor, canal, membros, abrirMembros, aoAbrir, aoVoltar, aoFalhar }: PropsDoCanal) {
  const [lateral, setLateral] = useState<Lateral | null>(null)
  const [alvo, setAlvo] = useAlvo(canal.id)
  const { comandos, dialogo } = useComandosDoCanal(servidor, canal, membros.membros)
  const membro = (id: string) => membros.membros?.find((m) => m.id === id)
  const conversa = (
    <>
    <Conversa
      lugar={mensagensDoCanal(servidor, canal)}
      novas={canal.novas}
      quem={membro}
      alvo={alvo}
      chamaveis={quemDaParaChamar(servidor, canal, membros.membros, membros.cargos)}
      comandos={comandos}
      acoes={canal.tipo === 'texto' && pode(servidor, 'criar_eventos', canal) && <BotaoCriarPartida rascunho={{ canal: canal.id }} />}
      aoFalhar={aoFalhar}
    />
    {dialogo}
    </>
  )
  if (canal.tipo === 'voz') {
    return (
      <Sala
        sala={salaDoCanal(servidor, canal)}
        pessoas={canal.pessoas ?? []}
        jogoDe={(id) => membro(id)?.jogo?.nome}
        antes={<BotaoVoltar aoVoltar={aoVoltar} />}
        opcoes={<OpcoesDoCanal servidor={servidor} canal={canal}><OpcaoRelatar /></OpcoesDoCanal>}
        chat={conversa}
        novas={canal.silenciado ? 0 : canal.novas}
      />
    )
  }
  return (
    <>
      <header>
        <BotaoVoltar aoVoltar={aoVoltar} />
        <Hash aria-hidden size={24} />
        <div>
          <h1>{canal.nome}</h1>
          <p title={canal.topico}>{canal.topico || servidor.nome}</p>
        </div>
        <OpcoesDoCanal servidor={servidor} canal={canal}>
          <button type="button" onClick={() => setLateral('busca')}>
            {t('Buscar mensagens')}
          </button>
          <button type="button" onClick={() => setLateral('fixadas')}>
            {t('Mensagens fixadas')}
          </button>
          <button type="button" onClick={() => void silenciarCanal(canal, aoFalhar)}>
            {canal.silenciado ? t('Voltar a avisar') : t('Silenciar canal')}
          </button>
          <button type="button" onClick={abrirMembros}>
            {t('Membros')}
          </button>
          <OpcaoRelatar />
        </OpcoesDoCanal>
      </header>
      {conversa}
      {lateral && (
        <LateralDoCanal
          key={lateral}
          servidor={servidor}
          canal={canal}
          qual={lateral}
          membros={membros}
          aoIr={(id) => {
            setLateral(null)
            setAlvo({ id })
          }}
          aoIrPara={(outro, id) => {
            irDepois(outro, id)
            aoAbrir(outro)
          }}
          aoFechar={() => setLateral(null)}
          aoFalhar={aoFalhar}
        />
      )}
    </>
  )
}
