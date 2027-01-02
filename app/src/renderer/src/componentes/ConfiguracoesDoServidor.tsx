import { Ban, ImagePlus, ScrollText, Settings2, Shield, Ticket, Users, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { BanidoNaTela, CaraDoServidor, ImagemDoServidor, ServidorNaTela } from '../../../compartilhado/api'
import { pode, type Permissao } from '../../../compartilhado/permissoes'
import { formatarMomento } from '../formato'
import { abrirImagem, BANNER, centralizar, FOTO, gerarFoto, type Recorte } from '../foto'
import { CargosDoServidor } from './CargosDoServidor'
import { ConvitesDoServidor } from './Convites'
import { Dialogo } from './Dialogo'
import { Foto } from './ListaAmigos'
import { RecortarFoto, Zoom } from './RecortarFoto'
import { RegistroDoServidor } from './RegistroDoServidor'
import { CamposDoServidor, MembrosDoServidor, SimboloDoServidor, type Membros } from './Servidores'
import { t } from '../../../compartilhado/idioma'

const acoes = () => window.kymera.servidores

export type CategoriaDoServidor = 'geral' | 'cargos' | 'membros' | 'convites' | 'banidos' | 'registro'

/** Basta uma das permissões para a categoria aparecer. */
const CATEGORIAS: { id: CategoriaDoServidor; nome: string; icone: LucideIcon; precisa: Permissao[] }[] = [
  { id: 'geral', nome: t('Visão geral'), icone: Settings2, precisa: ['gerenciar_servidor'] },
  { id: 'cargos', nome: t('Cargos'), icone: Shield, precisa: ['gerenciar_cargos'] },
  { id: 'membros', nome: t('Membros'), icone: Users, precisa: ['gerenciar_cargos', 'gerenciar_apelidos', 'expulsar', 'banir', 'castigar'] },
  { id: 'convites', nome: t('Convites'), icone: Ticket, precisa: ['gerenciar_servidor'] },
  { id: 'banidos', nome: t('Banimentos'), icone: Ban, precisa: ['banir'] },
  { id: 'registro', nome: t('Registro de auditoria'), icone: ScrollText, precisa: ['ver_registro'] }
]

/** As categorias que a pessoa pode abrir. Um servidor do Kymera de antes dos cargos não tem nenhuma. */
export const categoriasDoServidor = (servidor: ServidorNaTela) =>
  servidor.permissoes === undefined ? [] : CATEGORIAS.filter(({ precisa }) => precisa.some((p) => pode(servidor, p)))

interface Props {
  servidor: ServidorNaTela
  categoria: CategoriaDoServidor
  membros: Membros
  aoFalhar: (erro: string) => void
}

/** O que há dentro de uma categoria. O computador e o celular desenham a lista delas cada um do seu jeito. */
export function CategoriaAberta({ servidor, categoria, membros, aoFalhar }: Props) {
  const pessoas = membros.membros
  if (categoria === 'geral') return <VisaoGeral servidor={servidor} aoFalhar={aoFalhar} />
  if (categoria === 'convites') return <ConvitesDoServidor servidor={servidor} />
  if (categoria === 'banidos') return <Banidos servidor={servidor} aoFalhar={aoFalhar} />
  if (categoria === 'membros') return <MembrosDoServidor servidor={servidor} {...membros} aoFalhar={aoFalhar} />
  if (!pessoas) return <p role={membros.erro ? 'alert' : 'status'}>{membros.erro ?? t('Buscando os membros…')}</p>
  if (categoria === 'cargos') return <CargosDoServidor servidor={servidor} membros={pessoas} cargos={membros.cargos} aoFalhar={aoFalhar} />
  return <RegistroDoServidor servidor={servidor} membros={pessoas} />
}

function VisaoGeral({ servidor, aoFalhar }: { servidor: ServidorNaTela; aoFalhar: (erro: string) => void }) {
  const [cara, setCara] = useState<CaraDoServidor>({ nome: servidor.nome, simbolo: servidor.simbolo, cor: servidor.cor })
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState(false)
  const [apagando, setApagando] = useState(false)
  const mudou = (['nome', 'simbolo', 'cor'] as const).some((campo) => cara[campo] !== servidor[campo])
  return (
    <>
      <section aria-label={t('Ícone')}>
        <h2>{t('Ícone')}</h2>
        <ImagemDoServidorEditavel servidor={servidor} qual="icone" aoFalhar={aoFalhar} />
      </section>
      <section aria-label={t('Banner')}>
        <h2>{t('Banner')}</h2>
        <ImagemDoServidorEditavel servidor={servidor} qual="banner" aoFalhar={aoFalhar} />
      </section>
      <section aria-label={t('Nome e símbolo')}>
        <h2>{t('Nome e símbolo')}</h2>
        <form
          className="do-cargo"
          onSubmit={(e) => {
            e.preventDefault()
            setSalvando(true)
            void acoes()
              .mudar(servidor.id, cara)
              .then((resultado) => {
                setSalvando(false)
                setSalvo(resultado.ok)
                if (!resultado.ok) aoFalhar(resultado.erro)
              })
          }}
        >
          <CamposDoServidor
            cara={cara}
            semFoco
            aoMudar={(nova) => {
              setSalvo(false)
              setCara(nova)
            }}
          />
          <p className="nota">{t('O símbolo aparece enquanto o servidor não tem um ícone.')}</p>
          <div className="salvar">
            <span role="status">{mudou ? t('Há mudanças que você ainda não salvou.') : salvo && t('Salvo.')}</span>
            <button type="submit" className="principal" disabled={!mudou || salvando}>
              {t('Salvar')}
            </button>
          </div>
        </form>
      </section>
      {servidor.papel === 'dono' && (
        <section aria-label={t('Apagar servidor')}>
          <h2>{t('Apagar servidor')}</h2>
          <p className="nota">{t('Os canais e todas as mensagens somem para todos, e não dá para desfazer.')}</p>
          <button type="button" className="perigo" onClick={() => setApagando(true)}>
            {t('Apagar servidor')}
          </button>
        </section>
      )}
      {apagando && <DialogoApagarServidor servidor={servidor} aoFechar={() => setApagando(false)} />}
    </>
  )
}

export function DialogoApagarServidor({ servidor, aoFechar }: { servidor: ServidorNaTela; aoFechar: () => void }) {
  return (
    <Dialogo titulo={t('Apagar {nome}?', { nome: servidor.nome })} confirmar={t('Apagar')} perigo aoConfirmar={() => acoes().apagar(servidor.id)} aoFechar={aoFechar}>
      <p>{t('Os canais e todas as mensagens somem para todos, e não dá para desfazer.')}</p>
      <p>{t('Para sair sem apagar, passe o servidor para outra pessoa na lista de membros.')}</p>
    </Dialogo>
  )
}

interface PropsDaImagem {
  servidor: ServidorNaTela
  qual: ImagemDoServidor
  aoFalhar: (erro: string) => void
}

/** A imagem de agora, com os botões de trocar e de tirar. A nova passa pelo recorte antes de ir. */
function ImagemDoServidorEditavel({ servidor, qual, aoFalhar }: PropsDaImagem) {
  const [nova, setNova] = useState<{ imagem: HTMLCanvasElement; recorte: Recorte } | null>(null)
  const arquivo = useRef<HTMLInputElement>(null)
  const formato = qual === 'icone' ? FOTO : BANNER
  const atual = servidor[qual]
  const escolher = async (escolhido: File | undefined) => {
    if (!escolhido) return
    try {
      const imagem = await abrirImagem(escolhido)
      setNova({ imagem, recorte: centralizar(imagem) })
    } catch {
      aoFalhar(t('Não deu para abrir essa imagem. Escolha uma em JPG, PNG ou WebP.'))
    }
  }
  const tirar = async () => {
    const resultado = await acoes().mudarImagem(servidor.id, qual, null)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const mudar = (recorte: Recorte) => setNova((n) => n && { ...n, recorte })
  return (
    <div className="imagem-do-servidor">
      {qual === 'icone' ? (
        <SimboloDoServidor servidor={servidor} />
      ) : atual ? (
        <img src={atual} alt={t('Banner do servidor')} />
      ) : (
        <span className="sem-banner">{t('Sem banner')}</span>
      )}
      <div>
        <p className="nota">
          {qual === 'icone' ? t('Aparece na barra dos servidores e nos convites.') : t('Aparece no alto da lista de canais, para todos.')}
        </p>
        <div className="botoes">
          <button type="button" className="secundario" onClick={() => arquivo.current?.click()}>
            <ImagePlus aria-hidden size={18} />
            {qual === 'icone' ? t('Enviar ícone') : t('Enviar banner')}
          </button>
          {atual && (
            <button type="button" className="mais" onClick={() => void tirar()}>
              {qual === 'icone' ? t('Tirar ícone') : t('Tirar banner')}
            </button>
          )}
        </div>
        <input
          ref={arquivo}
          type="file"
          hidden
          aria-label={qual === 'icone' ? t('Arquivo do ícone') : t('Arquivo do banner')}
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            void escolher(e.target.files?.[0])
            // Permite escolher o mesmo arquivo de novo.
            e.target.value = ''
          }}
        />
      </div>
      {nova && (
        <Dialogo
          titulo={qual === 'icone' ? t('Ícone novo') : t('Banner novo')}
          confirmar={t('Usar imagem')}
          aoConfirmar={() => acoes().mudarImagem(servidor.id, qual, gerarFoto(nova.imagem, nova.recorte, formato))}
          aoFechar={() => setNova(null)}
        >
          <div className={`recorte do-${qual}`}>
            <RecortarFoto {...nova} formato={formato} aoMudar={mudar} />
          </div>
          <p>{t('Arraste a imagem para escolher a parte que aparece.')}</p>
          <Zoom {...nova} formato={formato} aoMudar={mudar} />
        </Dialogo>
      )}
    </div>
  )
}

function Banidos({ servidor, aoFalhar }: { servidor: ServidorNaTela; aoFalhar: (erro: string) => void }) {
  const [banidos, setBanidos] = useState<BanidoNaTela[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const buscar = useCallback(async () => {
    const resultado = await acoes().verBanidos(servidor.id)
    setErro(resultado.ok ? null : resultado.erro)
    if (resultado.ok) setBanidos(resultado.banidos)
  }, [servidor.id])
  useEffect(() => void buscar(), [buscar])
  const desbanir = async (pessoa: string) => {
    const resultado = await acoes().desbanir(servidor.id, pessoa)
    if (!resultado.ok) aoFalhar(resultado.erro)
    void buscar()
  }
  if (erro) return <p role="alert">{erro}</p>
  if (!banidos) return <p role="status">{t('Buscando os banimentos…')}</p>
  return (
    <>
      <p className="nota">{t('Quem está aqui não entra no servidor, nem com um convite. Para banir alguém, use as opções da pessoa em Membros.')}</p>
      {banidos.length === 0 && <p>{t('Ninguém foi banido.')}</p>}
      <ul className="linhas registro" aria-label={t('Banimentos')}>
        {banidos.map((b) => (
          <li key={b.id}>
            <Foto pessoa={b} />
            <div>
              <strong>{b.nome}</strong>
              {b.motivo && <small>{t('Motivo: {motivo}', { motivo: b.motivo })}</small>}
              <small>{b.por ? t('{momento}, por {quem}', { momento: formatarMomento(b.em), quem: b.por }) : formatarMomento(b.em)}</small>
            </div>
            <button type="button" className="secundario" onClick={() => void desbanir(b.id)}>
              {t('Tirar banimento')}
            </button>
          </li>
        ))}
      </ul>
    </>
  )
}
