import type { Idioma } from './idioma.ts'

/** Para que serve o código: entrar por e-mail, a segunda etapa de outro login, ou mudar a verificação em duas etapas. */
export type UsoDoCodigo = 'entrar' | 'etapa' | 'ajuste'

/** Envia um código para um endereço. */
export type Carteiro = (email: string, codigo: string, idioma: Idioma, uso?: UsoDoCodigo) => Promise<void>

const ESPERA_MS = 15_000

/** Endereço em minúsculas, ou `null` se não parecer um e-mail. */
export function lerEmail(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const email = valor.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[a-z\d-]{2,}$/.test(email) ? email : null
}

const PARA_QUE: Record<Idioma, Record<UsoDoCodigo, [string, string]>> = {
  pt: {
    entrar: ['para entrar no Kymera', 'Se você não pediu este código, ignore este e-mail.'],
    etapa: [
      'para terminar de entrar no Kymera',
      'Se não é você, alguém entrou com a sua conta da Steam, do Google ou da Epic Games. Não passe o código e troque a senha dela.'
    ],
    ajuste: ['para mudar a verificação em duas etapas do Kymera', 'Se você não pediu este código, ignore este e-mail.']
  },
  en: {
    entrar: ['to sign in to Kymera', 'If you did not ask for this code, ignore this email.'],
    etapa: [
      'to finish signing in to Kymera',
      'If this is not you, someone signed in with your Steam, Google or Epic Games account. Do not share the code, and change that password.'
    ],
    ajuste: ['to change two-step verification on Kymera', 'If you did not ask for this code, ignore this email.']
  }
}

const escrever: Record<Idioma, (codigo: string, uso: UsoDoCodigo) => { subject: string; text: string }> = {
  pt: (codigo, uso) => ({
    subject: `${codigo} é o seu código do Kymera`,
    text:
      `Seu código ${PARA_QUE.pt[uso][0]} é ${codigo}.\n\n` +
      'Ele vale por 10 minutos. Digite só no aplicativo Kymera e não passe para ninguém.\n\n' +
      PARA_QUE.pt[uso][1]
  }),
  en: (codigo, uso) => ({
    subject: `${codigo} is your Kymera code`,
    text:
      `Your code ${PARA_QUE.en[uso][0]} is ${codigo}.\n\n` +
      'It is valid for 10 minutes. Enter it only in the Kymera app and do not share it with anyone.\n\n' +
      PARA_QUE.en[uso][1]
  })
}

/** https://resend.com/docs/api-reference/emails/send-email */
export function criarCarteiro(chave: string, remetente: string, buscar: typeof fetch = fetch): Carteiro {
  return async (email, codigo, idioma, uso = 'entrar') => {
    const resposta = await buscar('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: remetente,
        to: [email],
        ...escrever[idioma](codigo, uso)
      }),
      signal: AbortSignal.timeout(ESPERA_MS)
    })
    if (!resposta.ok) throw new Error(`Resend: resposta ${resposta.status}`)
  }
}
