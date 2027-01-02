import { useState, type KeyboardEvent } from 'react'
import { t } from '../../../compartilhado/idioma'
import { ATALHOS_FIXOS, atalhoServe, GRUPOS_DE_ATALHOS, lerAtalho, mudarAtalho, quemJaUsa, teclasDe, teclasNaTela, useMudancas, voltarAoPadrao, type Atalho } from '../atalhos'
import { Dialogo } from './Dialogo'

const Teclas = ({ teclas }: { teclas: string }) => teclasNaTela(teclas).map((tecla, i) => <kbd key={i}>{tecla}</kbd>)

/** A lista que abre com Ctrl + /. Só mostra. */
export function DialogoDosAtalhos({ abrirConfiguracoes, aoFechar }: { abrirConfiguracoes: () => void; aoFechar: () => void }) {
  const mudancas = useMudancas()
  return (
    <Dialogo titulo={t('Atalhos do teclado')} confirmar={null} comX aoFechar={aoFechar}>
      <div className="lista-de-atalhos">
        {GRUPOS_DE_ATALHOS.map(({ nome, atalhos }) => (
          <section key={nome} aria-label={nome}>
            <h3>{nome}</h3>
            <dl>
              {atalhos.map((a) => {
                const teclas = teclasDe(a.id, mudancas)
                return (
                  teclas && (
                    <div key={a.id}>
                      <dt>{a.nome}</dt>
                      <dd><Teclas teclas={teclas} /></dd>
                    </div>
                  )
                )
              })}
            </dl>
          </section>
        ))}
        <Fixos />
      </div>
      <div className="acoes">
        <button
          type="button"
          className="secundario"
          onClick={() => {
            aoFechar()
            abrirConfiguracoes()
          }}
        >
          {t('Trocar ou desligar atalhos')}
        </button>
      </div>
    </Dialogo>
  )
}

const Fixos = () => (
  <section aria-label={t('No campo de mensagem')}>
    <h3>{t('No campo de mensagem')}</h3>
    <dl>
      {ATALHOS_FIXOS.map(({ nome, teclas }) => (
        <div key={nome}>
          <dt>{nome}</dt>
          <dd><Teclas teclas={teclas} /></dd>
        </div>
      ))}
    </dl>
  </section>
)

/** Nas Configurações, cada atalho pode trocar de teclas ou ser desligado. */
export function AjustesDosAtalhos() {
  const mudancas = useMudancas()
  return (
    <div className="lista-de-atalhos de-mudar">
      <p>{t('Clique nas teclas para trocar. Os atalhos valem só neste computador e com a janela do Kymera aberta.')}</p>
      {GRUPOS_DE_ATALHOS.map(({ nome, atalhos }) => (
        <section key={nome} aria-label={nome}>
          <h2>{nome}</h2>
          <ul>
            {atalhos.map((a) => (
              <LinhaDoAtalho key={a.id} atalho={a} teclas={teclasDe(a.id, mudancas)} />
            ))}
          </ul>
        </section>
      ))}
      <Fixos />
      <button type="button" className="secundario" disabled={Object.keys(mudancas).length === 0} onClick={voltarAoPadrao}>
        {t('Voltar todos ao padrão')}
      </button>
    </div>
  )
}

function LinhaDoAtalho({ atalho, teclas }: { atalho: Atalho; teclas: string | null }) {
  const [ouvindo, setOuvindo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const parar = () => {
    setOuvindo(false)
    setErro(null)
  }
  const aoTeclar = (e: KeyboardEvent) => {
    if (!ouvindo || e.key === 'Tab') return
    e.preventDefault()
    e.stopPropagation()
    const novo = lerAtalho(e)
    if (!novo) return
    // Esc só desiste, a não ser no atalho que já é ele.
    if (novo === 'Escape' && atalho.teclas !== 'Escape') return parar()
    if (!atalhoServe(novo)) return setErro(t('Use Ctrl ou Alt junto com outra tecla.'))
    const outro = quemJaUsa(novo, atalho.id) ?? ATALHOS_FIXOS.find((f) => f.teclas === novo && novo !== 'Escape' && novo !== 'Ctrl+U')
    if (outro) return setErro(t('Essas teclas já são de “{nome}”.', { nome: outro.nome }))
    mudarAtalho(atalho.id, novo)
    parar()
  }
  return (
    <li>
      <span>
        {atalho.nome}
        {erro && <small role="alert">{erro}</small>}
      </span>
      {teclas !== null && (
        <button
          type="button"
          className="atalho"
          aria-label={t('{nome}: {teclas}. Clique para trocar.', { nome: atalho.nome, teclas: teclasNaTela(teclas).join(' + ') })}
          title={t('Clique para trocar')}
          onClick={() => setOuvindo(true)}
          onKeyDown={aoTeclar}
          onBlur={parar}
        >
          {ouvindo ? t('Aperte as novas teclas…') : <Teclas teclas={teclas} />}
        </button>
      )}
      <input type="checkbox" role="switch" aria-label={t('Ligar “{nome}”', { nome: atalho.nome })} checked={teclas !== null} onChange={(e) => {
          const outro = e.target.checked && quemJaUsa(atalho.teclas, atalho.id)
          if (outro) return setErro(t('Essas teclas já são de “{nome}”.', { nome: outro.nome }))
          setErro(null)
          mudarAtalho(atalho.id, e.target.checked ? undefined : null)
        }} />
    </li>
  )
}
