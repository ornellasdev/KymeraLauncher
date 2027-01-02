// Joga um jogo de fora da Steam que anota as conquistas no save e confere se o Kymera as libera sozinho. Antes, abre um
// jogo da Steam que a conta não informa e confere se a lista de conquistas dele aparece na página e no overlay.
// Só no Linux. Uso: node testes/abrir-save.mjs [executável] [pasta das capturas]
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from 'playwright-core'
import { desenharImagem } from './paginas-de-mentira.mjs'
import { criarServidor } from './servidor-de-mentira.mjs'

const [executavel, capturas] = process.argv.slice(2)
const pasta = realpathSync.native(mkdtempSync(join(tmpdir(), 'kymera-')))
const args = [`--user-data-dir=${join(pasta, 'dados')}`, '--lang=pt-BR']
if (process.env.KYMERA_SEM_SANDBOX) args.push('--no-sandbox')
const servidor = await criarServidor()
const env = {
  ...process.env,
  XDG_CONFIG_HOME: join(pasta, 'config'),
  KYMERA_PASTA_STEAM: join(pasta, 'steam'),
  KYMERA_PASTA_EPIC: join(pasta, 'sem-epic'),
  KYMERA_REGISTRO_GOG: join(pasta, 'sem-gog.reg'),
  KYMERA_SERVIDOR: servidor.endereco,
  KYMERA_ATUALIZACOES: ''
}
mkdirSync(join(pasta, 'steam/steamapps/common/Storybook'), { recursive: true })
writeFileSync(
  join(pasta, 'steam/steamapps/appmanifest_1627570.acf'),
  '"AppState"\n{\n"appid" "1627570"\n"name" "The Plucky Squire"\n"StateFlags" "4"\n"installdir" "Storybook"\n}\n'
)
const jogo = join(pasta, 'jogo.sh')
writeFileSync(jogo, '#!/bin/sh\nexec sleep 60\n')
chmodSync(jogo, 0o755)
const salvar = (...conquistas) => {
  const fazenda = join(env.XDG_CONFIG_HOME, 'StardewValley/Saves/Sol_1')
  mkdirSync(fazenda, { recursive: true })
  const anotadas = conquistas.map((n) => `<int>${n}</int>`).join('')
  writeFileSync(join(fazenda, 'SaveGameInfo'), `<Farmer><achievements>${anotadas}</achievements></Farmer>`)
}
const PUBLICADAS = [
  ['a0', 'Novato', 'Ganhe 15.000 ouros.', '58.1'],
  ['18', 'De mudança', 'Aumente a sua casa.', '54.9'],
  ['24', 'Pescador', 'Pesque 10 peixes diferentes.', '49.2'],
  ['4', 'Lenda', 'Ganhe 10.000.000 de ouros.', '9.3', true]
].map(([internal_name, localized_name, localized_desc, player_percent_unlocked, hidden = false]) => ({
  internal_name, localized_name, localized_desc, player_percent_unlocked, hidden, icon: `${internal_name}.jpg`
}))

const app = await _electron.launch(executavel ? { executablePath: executavel, args, env } : { args: ['.', ...args], env })
const pagina = await app.firstWindow()
pagina.setDefaultTimeout(15_000)
await pagina.setViewportSize({ width: 1280, height: 1000 })
const botao = (nome) => pagina.getByRole('button', { name: nome, exact: true })
const foto = async (nome) => {
  await pagina.waitForTimeout(400)
  if (capturas) await pagina.screenshot({ path: join(capturas, `${nome}.png`) })
}
try {
  await app.evaluate(({ shell, net, dialog }, { origem, imagem, publicadas, jogo }) => {
    shell.openExternal = async (endereco) => {
      if (endereco.startsWith('http')) void fetch(endereco)
    }
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [jogo] })
    const buscar = net.fetch
    net.fetch = (url, opcoes) => {
      const endereco = String(url)
      if (endereco.includes('steamstatic.com/')) {
        return Promise.resolve(new Response(imagem, { headers: { 'Content-Type': 'image/svg+xml' } }))
      }
      if (endereco.includes('GetGameAchievements')) {
        return Promise.resolve(Response.json({ response: { achievements: publicadas } }))
      }
      return buscar.call(net, endereco.replace('https://api.steampowered.com', `${origem}/steam`), opcoes)
    }
  }, { origem: new URL(servidor.endereco).origin, imagem: desenharImagem('fazenda'), publicadas: PUBLICADAS, jogo })
  await botao('Entrar com a Steam').click()
  await botao('Pular tutorial').click()

  // A Steam abre todo jogo por um programa com estes argumentos.
  const daSteamAberto = spawn('sh', ['-c', 'sleep 120; exit', 'reaper', 'SteamLaunch', 'AppId=1627570'], { detached: true })
  try {
    await botao('Biblioteca').click()
    await botao('Ver The Plucky Squire').click()
    await pagina.getByRole('navigation', { name: 'Partes da página' }).getByRole('button', { name: 'Conquistas', exact: true }).click()
    const lista = pagina.getByRole('region', { name: 'Conquistas na Steam' })
    await lista.getByText('A sua conta de lá não informou').waitFor()
    assert.equal(await lista.getByRole('listitem').count(), 3)
    await foto('conquistas-sem-conta')
    await pagina.waitForFunction(
      async () => (await window.kymera.listarJogos()).find((j) => j.id === 'steam:1627570')?.rodando,
      null,
      { timeout: 30_000, polling: 500 }
    )
    await pagina.evaluate(() => window.kymera.overlay.experimentar())
    const painel = app.windows().find((j) => j.url().endsWith('#painel')) ?? (await app.waitForEvent('window', (j) => j.url().endsWith('#painel')))
    const noOverlay = painel.getByRole('list', { name: 'Conquistas na Steam' })
    await noOverlay.getByText('De mudança').waitFor()
    assert.equal(await noOverlay.getByRole('listitem').count(), 3)
    await painel.getByText('E mais 1 conquista secreta.').waitFor()
    await painel.waitForTimeout(400)
    if (capturas) await painel.screenshot({ path: join(capturas, 'overlay-conquistas.png') })
    await painel.keyboard.press('Escape')
  } finally {
    process.kill(-daSteamAberto.pid)
  }
  await pagina.bringToFront()
  await pagina.keyboard.press('Escape')

  salvar(0)
  await botao('Biblioteca').click()
  await botao('Adicionar jogo').click()
  await pagina.getByRole('dialog').getByRole('button', { name: 'Jogo do PC' }).click()
  await botao('Escolher arquivo').click()
  await pagina.getByRole('textbox', { name: 'Nome' }).fill('Stardew Valley')
  await botao('Adicionar').click()
  await botao('Jogar Stardew Valley').click()
  await botao('Stardew Valley está aberto').waitFor()
  await botao('Ver Stardew Valley').click()
  await pagina.getByRole('navigation', { name: 'Partes da página' }).getByRole('button', { name: 'Conquistas', exact: true }).click()
  const daSteam = pagina.getByRole('region', { name: 'Conquistas na Steam' })
  await daSteam.getByText('1 / 4').waitFor()
  await daSteam.getByText('E mais 1 conquista secreta.').waitFor()
  // A que já estava no save entra sem data.
  assert.match(await daSteam.getByRole('listitem').first().innerText(), /Novato[\s\S]*Feita$/)

  // O jogo salva, e ninguém mexe no Kymera.
  const comeco = Date.now()
  salvar(0, 18, 4)
  await daSteam.getByText('3 / 4').waitFor()
  const demora = Date.now() - comeco
  assert.ok(demora < 5_000, `a conquista demorou ${demora} ms`)
  assert.match(await daSteam.getByRole('listitem').filter({ hasText: 'Lenda' }).innerText(), /Feita em \d\d\/\d\d\/\d{4}/)
  await daSteam.scrollIntoViewIfNeeded()
  await foto('conquistas-pelo-save')
  // As do Kymera são 10, e as da Steam entram na conta.
  const { conquistas } = await pagina.evaluate(async () => (await window.kymera.listarJogos()).find((j) => j.nome === 'Stardew Valley'))
  assert.deepEqual(conquistas, { feitas: 3, total: 14 })
  await pagina.keyboard.press('Escape')
  await botao('Conquistas').click()
  await pagina.getByText('De mudança').waitFor()
  await foto('colecao-pelo-save')
  console.log(`O Kymera liberou as conquistas ${demora} ms depois de o jogo salvar.`)
} finally {
  await app.close()
  servidor.fechar()
  rmSync(pasta, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
