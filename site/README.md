# Site do Kymera Launcher

Cuida de <https://kymera.ornsoft.com.br> em um [Worker](https://developers.cloudflare.com/workers/) grátis do Cloudflare:

- `publico/` é a página, entregue sem gastar pedidos do Worker.
- `publico/selo-azul.html` diz o que um servidor precisa cumprir para ter o selo azul. A administração aprova cada pedido.
- `publico/verificar.html` é a página da [verificação humana](../servidor/README.md#verificação-humana) do login, a única com código. Ela abre no navegador e dentro dos aplicativos, e por isso tem regras próprias em `publico/_headers`. Só o aplicativo do computador (`kymera-app:`) e o do celular (`https://localhost`) podem mostrá-la. `file:` é o do computador até a 0.48.0, e sai de lá e de `verificar.js` quando ninguém mais usar essas versões. Publique o site antes de uma versão com endereço novo.
- `worker.js` repassa `/api/*` à função `kymera` do Supabase, descrita em [`servidor/`](../servidor/README.md), e mostra `/convite/CÓDIGO`, a página que abre um convite de servidor no aplicativo. `/partida/CÓDIGO` faz o mesmo com uma partida, sem mostrar nada dela. O resto do domínio ornsoft.com.br não passa por aqui.

O plano grátis aceita 100 mil pedidos por dia em `/api`, somados todos os Workers da conta. Os registros do Cloudflare guardam só os erros do Worker, sem os endereços pedidos, porque o do login traz a conta Steam da pessoa.

O Worker limita os pedidos de cada IP por minuto, com os bindings `ratelimits` de `wrangler.jsonc`:

| Caminho | Por minuto | Por quê |
| --- | --- | --- |
| `/api/entrar`, `/api/sessao`, `/api/email` e `/api/email/conferir` | 20 | Segura quem tenta adivinhar códigos. Uma casa com várias pessoas entrando ao mesmo tempo ainda cabe |
| `/api/eu/jogos` | 30 | Cada um consulta a Steam |
| `/api/eu/conquistas` | 1.200 | O aplicativo faz um pedido por jogo ao montar a coleção, e há contas com mais de 500 jogos |
| `/api/eu/imagens` | 60 | O servidor já limita a 60 imagens por hora por pessoa |

Acima disso, a resposta é 429 com `Retry-After: 60` e uma mensagem que os aplicativos mostram. A contagem é de cada centro de dados do Cloudflare e aproximada, então não serve de cota exata. Os números de `namespace_id` precisam ser únicos na conta do Cloudflare.

## Testar

Com o Node.js 24 ou mais novo, sem instalar nada:

```sh
npm run teste
```

## Publicar

A página não é publicada sozinha quando um PR é mesclado. Com acesso à conta do Cloudflare, rode nesta pasta:

```sh
npx wrangler deploy
```
