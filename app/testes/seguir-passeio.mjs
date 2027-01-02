import assert from 'node:assert/strict'

/** Segue o tutorial guiado até o fim. Em cada passo, o botão aparece destacado e o quadro não fica por cima dele. */
export async function seguirPasseio(pagina, { nomes = ['Começar', 'Próximo', 'Concluir'], conferir = async () => {} } = {}) {
  const quadro = pagina.locator('.quadro-do-passeio')
  const botao = (nome) => quadro.getByRole('button', { name: nome, exact: true })
  const [comecar, proximo, concluir] = nomes
  await botao(comecar).waitFor()
  await conferir(0)
  await botao(comecar).click()
  for (let n = 1; ; n++) {
    const titulo = await quadro.getByRole('heading').textContent()
    await pagina.locator('.destaque-do-passeio:not(.sem-alvo)').waitFor().catch(() => assert.fail(`Passo ${n}, ${titulo}: nada destacado`))
    // O contorno anda até o botão.
    await pagina.waitForTimeout(300)
    await pagina.waitForFunction(() => document.querySelector('.destaque-do-passeio').getAnimations().length === 0)
    const { a, b, janela } = await pagina.evaluate(() => {
      const medir = (qual) => document.querySelector(qual).getBoundingClientRect().toJSON()
      return { a: medir('.destaque-do-passeio'), b: medir('.quadro-do-passeio'), janela: { largura: innerWidth, altura: innerHeight } }
    })
    const separados = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
    assert.ok(separados, `Passo ${n}, ${titulo}: o quadro cobre o botão ${JSON.stringify({ a, b })}`)
    assert.ok(b.left >= 0 && b.top >= 0 && b.right <= janela.largura && b.bottom <= janela.altura, `Passo ${n}, ${titulo}: o quadro sai da tela`)
    await conferir(n)
    if (await botao(concluir).isVisible()) break
    await botao(proximo).click()
  }
  await botao(concluir).click()
  await quadro.waitFor({ state: 'detached' })
}
