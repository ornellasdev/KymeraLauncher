import { ArrowDown, ArrowLeft, ArrowUp, ChevronRight, Plus, Search } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { LETRAS_POR_NOME, type CargoEscrito, type CargoNaTela, type MembroNaTela, type Resultado, type ServidorNaTela } from '../../../compartilhado/api'
import { GRUPOS_DO_CARGO, NOMES_DAS_PERMISSOES, pode, tem, trocar } from '../../../compartilhado/permissoes'
import { contar, normalizar } from '../formato'
import { Dialogo } from './Dialogo'
import { Foto } from './ListaAmigos'
import { t } from '../../../compartilhado/idioma'

const acoes = () => window.kymera.servidores

const CORES_DOS_CARGOS = ['#1abc9c', '#2ecc71', '#3498db', '#9b59b6', '#e91e63', '#f1c40f', '#e67e22', '#e74c3c', '#95a5a6', '#7289da']

export const nomeDoCargo = ({ todos, nome }: Pick<CargoNaTela, 'todos' | 'nome'>) => (todos ? t('Todos') : nome)

/** O círculo com a cor do cargo. */
export function CorDoCargo({ cor }: { cor: string | null }) {
  return <span className="cor-do-cargo" aria-hidden style={cor ? { background: cor } : undefined} />
}

interface Props {
  servidor: ServidorNaTela
  membros: MembroNaTela[]
  cargos: CargoNaTela[]
  aoFalhar: (erro: string) => void
}

/** Os cargos, do que manda mais ao que manda menos, e o que cada um pode. */
export function CargosDoServidor({ servidor, membros, cargos, aoFalhar }: Props) {
  const [aberto, setAberto] = useState<number | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const cargo = cargos.find((c) => c.id === aberto)
  const altura = servidor.altura ?? 0
  const fazer = async <R extends Resultado>(acao: Promise<R>): Promise<R> => {
    setOcupado(true)
    const resultado = await acao
    setOcupado(false)
    if (!resultado.ok) aoFalhar(resultado.erro)
    return resultado
  }
  if (cargo) {
    return (
      <EditarCargo
        key={cargo.id}
        servidor={servidor}
        cargo={cargo}
        membros={membros}
        mexe={cargo.posicao < altura}
        aoFechar={() => setAberto(null)}
        aoFalhar={aoFalhar}
      />
    )
  }
  const criar = async () => {
    const resultado = await fazer(acoes().criarCargo(servidor.id, t('cargo novo')))
    if (resultado.ok) setAberto(resultado.id)
  }
  const ordem = cargos.filter((c) => !c.todos).map((c) => c.id)
  const mover = (de: number, para: number) => {
    const nova = [...ordem]
    nova.splice(para, 0, ...nova.splice(de, 1))
    void fazer(acoes().ordenarCargos(servidor.id, nova))
  }
  return (
    <>
      <p className="nota">{t('Um cargo junta permissões e uma cor, e cada pessoa pode ter vários. Quem tem um cargo mais alto manda em quem tem os de baixo.')}</p>
      <button type="button" className="principal" disabled={ocupado} onClick={() => void criar()}>
        <Plus aria-hidden size={18} />
        {t('Criar cargo')}
      </button>
      <ul className="linhas" aria-label={t('Cargos')}>
        {cargos.map((c, i) => (
          <li key={c.id}>
            <button type="button" className="abre" onClick={() => setAberto(c.id)}>
              <CorDoCargo cor={c.cor} />
              <span>
                <strong>{nomeDoCargo(c)}</strong>
                <small>
                  {c.todos ? t('Vale para todas as pessoas do servidor') : contar(membros.filter((m) => m.cargos?.some((x) => x.id === c.id)).length, t('pessoa'), t('pessoas'))}
                </small>
              </span>
              <ChevronRight aria-hidden size={20} />
            </button>
            {!c.todos && c.posicao < altura && (
              <>
                <button
                  type="button"
                  className="icone"
                  aria-label={t('Subir {nome}', { nome: c.nome })}
                  title={t('Subir')}
                  disabled={ocupado || i === 0 || cargos[i - 1]!.posicao >= altura}
                  onClick={() => mover(i, i - 1)}
                >
                  <ArrowUp aria-hidden size={18} />
                </button>
                <button
                  type="button"
                  className="icone"
                  aria-label={t('Descer {nome}', { nome: c.nome })}
                  title={t('Descer')}
                  disabled={ocupado || i === ordem.length - 1}
                  onClick={() => mover(i, i + 1)}
                >
                  <ArrowDown aria-hidden size={18} />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

interface PropsDeEditar {
  servidor: ServidorNaTela
  cargo: CargoNaTela
  membros: MembroNaTela[]
  /** Falso em um cargo da própria altura ou acima, que só dá para ver. */
  mexe: boolean
  aoFechar: () => void
  aoFalhar: (erro: string) => void
}

function EditarCargo({ servidor, cargo, membros, mexe, aoFechar, aoFalhar }: PropsDeEditar) {
  const [escrito, setEscrito] = useState<CargoEscrito>({ nome: cargo.nome, cor: cargo.cor, permissoes: cargo.permissoes, separado: cargo.separado, mencionavel: cargo.mencionavel ?? false })
  const [salvando, setSalvando] = useState(false)
  const [salvo, setSalvo] = useState(false)
  const [apagando, setApagando] = useState(false)
  const [busca, setBusca] = useState('')
  const mudar = (mudanca: Partial<CargoEscrito>) => {
    setSalvo(false)
    setEscrito((e) => ({ ...e, ...mudanca }))
  }
  const mudou = (['nome', 'cor', 'permissoes', 'separado', 'mencionavel'] as const).some((campo) => (escrito[campo] ?? false) !== (cargo[campo] ?? false))
  const salvar = async (evento: FormEvent) => {
    evento.preventDefault()
    setSalvando(true)
    const resultado = await acoes().mudarCargo(servidor.id, cargo.id, escrito)
    setSalvando(false)
    setSalvo(resultado.ok)
    if (!resultado.ok) aoFalhar(resultado.erro)
  }
  const achados = membros.filter((m) => normalizar(m.nome).includes(normalizar(busca.trim())))
  // A marca muda na hora, e a lista que chega depois passa a valer.
  const [dado, setDado] = useState<{ em: MembroNaTela[]; a: Record<string, boolean> } | null>(null)
  const dados = dado?.em === membros ? dado.a : {}
  const dar = async (membro: MembroNaTela, tera: boolean) => {
    setDado({ em: membros, a: { ...dados, [membro.id]: tera } })
    const antes = (membro.cargos ?? []).map((c) => c.id)
    const resultado = await acoes().darCargos(servidor.id, membro.id, tera ? [...antes, cargo.id] : antes.filter((id) => id !== cargo.id))
    if (resultado.ok) return
    setDado(null)
    aoFalhar(resultado.erro)
  }
  return (
    <>
      <header className="volta">
        {/* O gesto de voltar do celular passa por este botão. */}
        <button type="button" className="icone" data-volta aria-label={t('Voltar aos cargos')} title={t('Voltar aos cargos')} onClick={aoFechar}>
          <ArrowLeft aria-hidden size={20} />
        </button>
        <CorDoCargo cor={escrito.cor} />
        <h2>{nomeDoCargo({ todos: cargo.todos, nome: escrito.nome })}</h2>
      </header>
      {!mexe && <p className="nota">{t('Este cargo está na sua altura ou acima, então você só pode ver.')}</p>}
      <form className="do-cargo" onSubmit={(e) => void salvar(e)}>
        <fieldset disabled={!mexe}>
          {cargo.todos ? (
            <p className="nota">{t('O que você ligar aqui vale para todas as pessoas do servidor, mesmo sem nenhum cargo.')}</p>
          ) : (
            <>
              <label className="campo">
                {t('Nome do cargo')}
                <input value={escrito.nome} required maxLength={LETRAS_POR_NOME} onChange={(e) => mudar({ nome: e.target.value })} />
              </label>
              <fieldset className="escolhas cores-do-cargo">
                <legend>{t('Cor do nome')}</legend>
                <label title={t('Sem cor')}>
                  <input type="radio" name="cor-do-cargo" checked={escrito.cor === null} onChange={() => mudar({ cor: null })} />
                  <span className="simbolo sem-cor" aria-hidden />
                  <span className="so-leitor">{t('Sem cor')}</span>
                </label>
                {CORES_DOS_CARGOS.map((cor) => (
                  <label key={cor} title={cor}>
                    <input type="radio" name="cor-do-cargo" checked={escrito.cor === cor} onChange={() => mudar({ cor })} />
                    <span className="simbolo" aria-hidden style={{ background: cor }} />
                    <span className="so-leitor">{cor}</span>
                  </label>
                ))}
                <input type="color" aria-label={t('Outra cor')} title={t('Outra cor')} value={escrito.cor ?? '#99aab5'} onChange={(e) => mudar({ cor: e.target.value })} />
              </fieldset>
              <Chave
                titulo={t('Mostrar em um grupo separado')}
                texto={t('Quem tem este cargo aparece junto na lista de membros.')}
                ligada={escrito.separado}
                aoMudar={(separado) => mudar({ separado })}
              />
              <Chave
                titulo={t('Qualquer pessoa pode mencionar')}
                texto={t('Quem escrever @ com o nome dele avisa todos que o têm.')}
                ligada={escrito.mencionavel ?? false}
                aoMudar={(mencionavel) => mudar({ mencionavel })}
              />
            </>
          )}
          {GRUPOS_DO_CARGO.map(({ nome, quais }) => (
            <section key={nome} aria-label={nome}>
              <h3>{nome}</h3>
              {quais.map((qual) => (
                <Chave
                  key={qual}
                  titulo={NOMES_DAS_PERMISSOES[qual].nome}
                  texto={NOMES_DAS_PERMISSOES[qual].texto}
                  ligada={tem(escrito.permissoes, qual)}
                  // Ninguém dá nem tira o que não tem.
                  desligada={!pode(servidor, qual)}
                  aoMudar={(ligada) => mudar({ permissoes: trocar(escrito.permissoes, qual, ligada) })}
                />
              ))}
            </section>
          ))}
        </fieldset>
        {mexe && (
          <div className="salvar">
            <span role="status">{mudou ? t('Há mudanças que você ainda não salvou.') : salvo && t('Salvo.')}</span>
            <button type="submit" className="principal" disabled={!mudou || salvando}>
              {t('Salvar')}
            </button>
          </div>
        )}
      </form>
      {!cargo.todos && (
        <section className="do-cargo" aria-label={t('Quem tem este cargo')}>
          <h3>{t('Quem tem este cargo')}</h3>
          <label className="busca">
            <Search aria-hidden size={18} />
            <input type="search" placeholder={t('Buscar membros')} aria-label={t('Buscar membros')} value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
          <ul className="linhas quem-tem">
            {achados.map((m) => (
              <li key={m.id}>
                <label>
                  <Foto key={m.avatar} pessoa={m} />
                  <span>{m.nome}</span>
                  <input type="checkbox" checked={dados[m.id] ?? m.cargos?.some((c) => c.id === cargo.id) ?? false} disabled={!mexe} onChange={(e) => void dar(m, e.target.checked)} />
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!cargo.todos && mexe && (
        <button type="button" className="secundario" onClick={() => setApagando(true)}>
          {t('Apagar cargo')}
        </button>
      )}
      {apagando && (
        <Dialogo
          titulo={t('Apagar o cargo {nome}?', { nome: cargo.nome })}
          confirmar={t('Apagar')}
          perigo
          aoConfirmar={async () => {
            const resultado = await acoes().apagarCargo(servidor.id, cargo.id)
            if (resultado.ok) aoFechar()
            return resultado
          }}
          aoFechar={() => setApagando(false)}
        >
          <p>{t('Quem tem este cargo perde as permissões dele na hora.')}</p>
        </Dialogo>
      )}
    </>
  )
}

interface PropsDaChave {
  titulo: string
  texto: string
  ligada: boolean
  desligada?: boolean
  aoMudar: (ligada: boolean) => void
}

/** Uma opção que liga e desliga, com o que ela faz. */
export function Chave({ titulo, texto, ligada, desligada, aoMudar }: PropsDaChave) {
  return (
    <label className="chave-do-cargo">
      <span>
        <strong>{titulo}</strong>
        <small>{texto}</small>
      </span>
      <input type="checkbox" role="switch" checked={ligada} disabled={desligada} onChange={(e) => aoMudar(e.target.checked)} />
    </label>
  )
}
