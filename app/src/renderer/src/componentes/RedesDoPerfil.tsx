import { Check } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { siDiscord, siInstagram, siTiktok, siTwitch, siX, siYoutube } from 'simple-icons'
import { REDES, REGRAS, type QuemVeRedes, type Rede, type Redes } from '../../../compartilhado/redes'
import { t } from '../../../compartilhado/idioma'

const MARCAS = { twitch: siTwitch, youtube: siYoutube, instagram: siInstagram, x: siX, tiktok: siTiktok, discord: siDiscord }

const Marca = ({ rede }: { rede: Rede }) => (
  <svg aria-hidden width={20} height={20} viewBox="0 0 24 24" fill="currentColor">
    <path d={MARCAS[rede].path} />
  </svg>
)

interface Props {
  redes: Redes
  /** Só no perfil da própria pessoa. */
  para?: QuemVeRedes
  /** No mini perfil, só os ícones. */
  soIcones?: boolean
}

/** Cada rede abre no navegador. O Discord não tem um endereço para isso, então o nome é copiado. */
export function RedesDoPerfil({ redes, para, soIcones = false }: Props) {
  const usadas = REDES.filter((rede) => redes[rede])
  if (usadas.length === 0) return null
  return (
    <div className="redes-do-perfil">
      <ul aria-label={t('Redes sociais')}>
        {usadas.map((rede) => (
          <li key={rede}>
            <BotaoDaRede rede={rede} usuario={redes[rede]!} soIcone={soIcones} />
          </li>
        ))}
      </ul>
      <small>
        {t('Contas não verificadas pelo Kymera.')}
        {para === 'ninguem' && ` ${t('Só você vê.')}`}
        {para === 'todos' && ` ${t('Todos no Kymera veem.')}`}
      </small>
    </div>
  )
}

function BotaoDaRede({ rede, usuario, soIcone }: { rede: Rede; usuario: string; soIcone: boolean }) {
  const [copiado, setCopiado] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const { nome, endereco } = REGRAS[rede]
  useEffect(() => {
    if (!copiado) return
    const espera = setTimeout(() => setCopiado(false), 2000)
    return () => clearTimeout(espera)
  }, [copiado])
  const usar = async () => {
    setErro(null)
    if (endereco) {
      const resultado = await window.kymera.abrirRede(rede, usuario)
      if (!resultado.ok) setErro(resultado.erro)
      return
    }
    await window.kymera.copiarTexto(usuario).then(() => setCopiado(true), () => setErro(t('Não foi possível copiar.')))
  }
  const dica = endereco ? t('Abrir {rede}: {usuario}', { rede: nome, usuario }) : t('Copiar o nome no {rede}: {usuario}', { rede: nome, usuario })
  return (
    <>
      <button type="button" className={soIcone ? 'botao-da-rede so-icone' : 'botao-da-rede'} title={dica} aria-label={dica} onClick={() => void usar()}>
        {copiado ? <Check aria-hidden size={20} /> : <Marca rede={rede} />}
        {!soIcone && <span>{copiado ? t('Copiado') : usuario}</span>}
      </button>
      <span className="so-leitor" role="status">
        {copiado && t('Copiado')}
      </span>
      {erro && (
        <span className="erro" role="alert">
          {erro}
        </span>
      )}
    </>
  )
}

interface PropsDosCampos {
  /** O que está escrito em cada campo, ainda sem conferir. */
  escritas: Redes
  para: QuemVeRedes
  aoEscrever: (redes: Redes) => void
  aoMudarPara: (para: QuemVeRedes) => void
}

export function CamposDasRedes({ escritas, para, aoEscrever, aoMudarPara }: PropsDosCampos) {
  const id = useId()
  return (
    <fieldset className="campos-das-redes" aria-describedby={id}>
      <legend>{t('Redes sociais')}</legend>
      <p id={id} className="dica">
        {t('Escreva o seu nome de usuário ou cole o endereço do seu perfil. O Kymera não confirma que a conta é sua, e o perfil avisa isso.')}
      </p>
      <div>
        {REDES.map((rede) => (
          <label key={rede} className="campo-da-rede" title={REGRAS[rede].nome}>
            <Marca rede={rede} />
            <input
              aria-label={REGRAS[rede].nome}
              placeholder={REGRAS[rede].nome}
              value={escritas[rede] ?? ''}
              maxLength={200}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => aoEscrever({ ...escritas, [rede]: e.target.value })}
            />
          </label>
        ))}
      </div>
      <label className="campo">
        {t('Quem vê as redes sociais')}
        <select value={para} onChange={(e) => aoMudarPara(e.target.value as QuemVeRedes)}>
          <option value="todos">{t('Todos no Kymera')}</option>
          <option value="amigos">{t('Meus amigos')}</option>
          <option value="ninguem">{t('Ninguém')}</option>
        </select>
        {para === 'todos' && (
          <span className="dica">
            {t('Aparecem no seu mini perfil para qualquer pessoa no Kymera, como quem está nos seus servidores ou lê as suas análises.')}
          </span>
        )}
      </label>
    </fieldset>
  )
}
