# Veículos em leilão — Brasil

Coleta veículos em leilão no Brasil todo e mostra num site local com busca e filtros
(condição/monta, ano, km, preço, UF/cidade, marca/modelo, tipo, origem, data do leilão, fonte).

## Instalação (uma vez)

```
pip install -r requirements.txt
python -m playwright install chromium     # navegador usado só para o Copart
```

## Uso

Rode da pasta `leiloes`:

```
python -m veiculos_br coletar              # todas as fontes (demora: abre a página de cada lote)
python -m veiculos_br coletar --rapido     # só as listagens (bem mais rápido, menos detalhes)
python -m veiculos_br coletar --fontes copart,vip
python -m veiculos_br servir --abrir       # site em http://127.0.0.1:8000
```

Os dados ficam em `veiculos.db` (SQLite). Cada coleta atualiza os lotes. Os que sumiram de uma fonte
que coletou sem erro saem do site (ficam inativos no banco).

## Fontes

| chave | site | observações |
|---|---|---|
| copart | copart.com.br | via Playwright (proteção anti-robô). Lotes "Em breve" ainda não têm data, preço nem monta |
| vip | vipleiloes.com.br | a busca do site aceita poucas requisições por minuto: a listagem leva cerca de 10 min |
| sodre | sodresantoro.com.br | API JSON |
| superbid, mega, franco, ljmg, gp, danielgarcia, bolsa | | as mesmas do `leiloes_mg.py`, sem o filtro de MG |
| detran, palacio | | só MG por natureza (Detran-MG, pátio de Juatuba/MG) |

## Condição (normalizada)

`Sucata` · `Grande monta` · `Média monta` · `Pequena monta` · `Sinistrado` (sinistro sem classificação de
monta) · `Conservado` · `Não informado`. Vem da classificação de monta da fonte, quando existe, ou de
palavras-chave nos detalhes, no título e na descrição. Confira sempre o edital.

## Favoritos e lembretes

- No site, clique no ♡ de um veículo para salvá-lo. O botão **♥ Favoritos** no topo mostra só eles.
- Ao abrir um veículo, escolha **🔔 Lembrar** (30 min, 1 h, 3 h, 12 h, 1 dia ou 2 dias antes) e, se quiser,
  anote algo (ex.: lance máximo).
- O aviso chega por **e-mail** e pela **notificação do Windows**. O e-mail sai de uma conta sua com uma
  **senha de app**. No Gmail: ative a verificação em duas etapas e crie a senha em
  myaccount.google.com/apppasswords. Configure no 🔔 do topo do site ou:
  ```
  python -m veiculos_br lembretes --email voce@gmail.com --senha-app "abcd efgh ijkl mnop" --para quem.recebe@exemplo.com
  ```
  A senha fica salva em `lembretes.json`, só no seu PC.
- Com o site aberto, os lembretes são conferidos a cada 5 min. Para receber mesmo com o site fechado
  (só precisa do PC ligado): `python -m veiculos_br lembretes --agendar`. Para desligar: `--desagendar`.
- O horário do leilão vem da última coleta. Rode `coletar` com frequência para pegar remarcações.

### Site online com contas de usuário (grátis: Cloudflare Pages + Supabase)

Qualquer pessoa cria conta, entra e tem os próprios favoritos e lembretes. Enquanto os secrets abaixo não existirem,
tudo segue no modo antigo (GitHub Pages + `favoritos.json`, descrito na próxima seção).

1. **Endereço sem o seu nome (Cloudflare Pages)**: crie uma conta grátis em cloudflare.com → *Workers & Pages* →
   *Create* → *Pages* → *Direct Upload*, com um nome neutro (ex.: `leiloes-veiculos` → `leiloes-veiculos.pages.dev`).
   Em *My Profile → API Tokens*, crie um token com a permissão *Cloudflare Pages: Edit*.
   No GitHub (*Settings → Secrets and variables → Actions*): secrets `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID`;
   variáveis `CLOUDFLARE_PROJETO` (o nome do projeto) e `SITE_URL` (`https://leiloes-veiculos.pages.dev/`).
2. **Contas (Supabase)**: crie um projeto grátis em supabase.com (região São Paulo). No *SQL Editor*, cole e rode
   `supabase/schema.sql`. Em *Authentication → URL Configuration*, coloque o `SITE_URL` em *Site URL* e em *Redirect URLs*.
   Em *Project Settings → API*, copie a URL e as chaves e crie os secrets `SUPABASE_URL`, `SUPABASE_ANON` (anon/public)
   e `SUPABASE_SERVICE_KEY` (service_role: **nunca** coloque essa no site).
   - Opcional: login com Google (*Authentication → Providers → Google*, credenciais grátis do Google Cloud Console)
     e a variável `SUPABASE_GOOGLE` = `1`.
   - Recomendado: em *Authentication → SMTP Settings*, use o mesmo Gmail com senha de app (o e-mail padrão do Supabase
     envia só poucos e-mails de confirmação por hora).
   - Opcional: variável `SITE_CONTATO` (e-mail que aparece nos termos e na política de privacidade).
   - Opcional: variável `SITE_PARCEIROS` com links de afiliados, que aparecem como uma linha discreta "Parceiros" no
     detalhe do lote (`"onde": "lote"`), na calculadora (`"calc"`) ou nos dois (`"ambos"`). Até 4 links. Na `url`,
     `{marca}`, `{modelo}`, `{ano}` e `{placa}` (final da placa) são trocados pelos dados do lote. Exemplo:
     `[{"rotulo":"Consultar histórico do veículo","url":"https://exemplo.com/?afiliado=123","onde":"ambos"}]`
3. Rode a *Coleta* pelo botão *Run workflow*. O site aparece no `.pages.dev` com o botão **Entrar**. Depois, desligue o
   GitHub Pages do repositório (*Settings → Pages*).
4. Crie sua conta no site e traga os favoritos antigos (com os secrets do Supabase no ambiente):
   `python -m veiculos_br importar-favoritos --email seu@email.com`
5. Lembretes: o `lembretes.yml` roda `lembretes-sb` a cada 15 min e manda o aviso para o e-mail de cada usuário
   (definido em *Minha conta*), usando `EMAIL_USUARIO`/`EMAIL_SENHA`. Essa consulta também impede que o Supabase grátis
   pause por inatividade. O Gmail envia até cerca de 500 e-mails por dia.

### No site online (GitHub Pages, modo antigo sem contas)

- Os favoritos ficam em `favoritos.json` do repositório. Sem token, eles ficam salvos **só no navegador**
  (não se perdem ao reabrir) e o contador mostra "só neste navegador"; os lembretes não são enviados.
- Configure no 🔔 um token do GitHub (fine-grained, só este repositório) com **Contents: Read and write** e,
  para o botão "Enviar e-mail de teste", **Actions: Read and write**. Ao salvar o token, o que estava só no
  navegador é enviado ao GitHub.
- O workflow `lembretes.yml` roda a cada 15 min e sempre que `favoritos.json` muda. Ao marcar um lembrete chega
  um **e-mail de confirmação**; o aviso sai na primeira execução depois de "leilão − antecedência". O GitHub às
  vezes atrasa execuções agendadas: prefira antecedência de 3 h ou mais.
- E-mail: secrets `EMAIL_USUARIO`, `EMAIL_SENHA` (senha de app) e `EMAIL_PARA` no repositório.

## Calculadora de arrematação

Botão 🧮 no topo ou "Calcular lance máximo" no detalhe do veículo. Busca o valor na tabela FIPE (API pública
parallelum.com.br) ou aceita digitado, e calcula:

`lance máximo = (FIPE × % máxima − taxas fixas) ÷ (1 + % do leiloeiro)`

Com um lance informado, mostra comissão, custo total, % da FIPE e a folga até o lance máximo. As % e taxas
ficam lembradas no navegador; no detalhe do veículo dá para salvar o lance máximo na anotação do favorito.

## Site na internet + coleta automática

```
python -m veiculos_br senha SUA_SENHA          # obrigatório: protege o acesso pela internet (usuário: leilao)
python -m veiculos_br agendar                  # coleta toda segunda 08:00 + site sobe ao entrar no Windows
python -m veiculos_br agendar --dia sab --hora 10:00   # outro dia/horário
python -m veiculos_br agendar --remover        # desfaz as duas tarefas
python -m veiculos_br publicar                 # sobe site + link público agora (sem esperar o login)
```

- O link é gratuito, do Cloudflare Tunnel: `https://xxxx.trycloudflare.com`. Ele **muda quando o PC reinicia**.
  O link novo chega no seu e-mail, fica em `link_publico.txt` e aparece no topo do site quando aberto no PC.
- Pela internet, o navegador pede usuário (`leilao`) e senha. No próprio PC (127.0.0.1) não pede.
- Só funciona com o PC ligado e conectado. Se o PC estiver desligado no horário da coleta, ela roda assim que ele ligar.
- Registros: `coleta.log`, `site.log` e `lembretes.log` na pasta leiloes.
- Para um endereço fixo, é preciso um domínio próprio (ex.: registro.br, cerca de R$ 40/ano) ligado a uma conta
  gratuita da Cloudflare.
