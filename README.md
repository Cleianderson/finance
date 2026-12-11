# Finanças pessoais

Aplicação web responsiva com navegação em abas, gráficos e resumos mensais, lançamentos e orçamento. O resumo mensal separa despesas, compras no cartão de crédito e receitas. Os lançamentos podem ser marcados como realizados ou pendentes; ambos entram nos totais. O navegador usa Supabase Auth e a Data API diretamente; o banco aplica RLS para que cada usuário só acesse os próprios registros.

Ao cadastrar uma despesa, você pode informar o valor total e a quantidade de parcelas ou informar o valor de cada parcela. As parcelas são salvas como lançamentos nos meses correspondentes, inclusive quando atravessam o ano; ao dividir valores que não resultam em centavos exatos, a diferença de centavos é distribuída entre as primeiras parcelas. O limite é de 120 parcelas.

## Requisitos

- Projeto Supabase.
- Projeto Vercel para publicar (opcional para desenvolvimento local).
- Node.js compatível com a versão atual do Vite.

## Configurar o Supabase

1. Crie um projeto no [Supabase Dashboard](https://supabase.com/dashboard). Guarde a **Project URL**.
2. No **SQL Editor**, execute o conteúdo de [`supabase-schema.sql`](./supabase-schema.sql). O script cria as tabelas e políticas de Row Level Security (RLS), e adiciona o campo de status se as tabelas já existirem. Se já usa o app, execute o script novamente para aplicar a atualização; os lançamentos existentes ficam marcados como realizados.
3. Mantenha o usuário existente em **Authentication → Users**. O app não cria contas nem usuários novos; o login normal é por e-mail e senha. Não exclua e recrie o usuário: os lançamentos pertencem ao ID dele.
4. Em **Authentication → URL Configuration**, mantenha a URL de produção como **Site URL**. Em **Redirect URLs**, permita `http://localhost:5173` para desenvolvimento local. Depois do deploy, adicione também a URL exata de produção, por exemplo `https://seu-projeto.vercel.app`. Só permita URLs de preview da Vercel se realmente for usá-las.
5. Se a conta foi criada originalmente com link mágico e ainda não tem senha, use **Esqueci minha senha** na tela de login uma vez para defini-la. A redefinição é feita pelo e-mail de recuperação e retorna ao domínio permitido.
6. Configure o envio de e-mails em **Authentication → SMTP Settings** para recuperação de senha. O SMTP padrão é para testes: só envia para endereços autorizados na organização e tem limites baixos. Configure um provedor SMTP próprio se o e-mail de recuperação não chegar.
7. No painel do projeto, abra **Connect** ou **Project Settings → API Keys** e copie a **Publishable key** (`sb_publishable_...`).

Use a chave **Publishable** no navegador: ela é pública por definição, e não substitui autenticação nem RLS. Nunca use `sb_secret_...`, `service_role` ou outra chave secreta em variáveis `VITE_*`, no frontend ou no repositório.

## Executar localmente

No PowerShell, na pasta do projeto:

```powershell
Copy-Item .env.example .env.local
```

Edite `.env.local` com os valores do seu projeto:

```dotenv
VITE_SUPABASE_URL=https://SEU_PROJECT_ID.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_SUA_CHAVE
```

Depois execute:

```powershell
npm install
npm run dev
```

Abra `http://localhost:5173` e entre com o e-mail cadastrado. O `.env.local` é ignorado pelo Git; não publique esse arquivo.

## Publicar na Vercel

1. Importe o repositório como um projeto Vercel. A plataforma detecta Vite; use o build `npm run build` e a pasta de saída `dist`.
2. Em **Project Settings → Environment Variables**, cadastre `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` no ambiente **Production**. Essas variáveis são incorporadas ao frontend durante o build; use somente a chave Publishable.
3. Faça o deploy e copie o domínio de produção. Adicione a URL exata em **Supabase → Authentication → URL Configuration → Redirect URLs** e defina-a como **Site URL**. Faça um novo deploy após alterar variáveis na Vercel.

## Documentação oficial

- [Chaves de API Supabase](https://supabase.com/docs/guides/getting-started/api-keys)
- [Autenticação com senha](https://supabase.com/docs/guides/auth/passwords)
- [Login com e-mail e senha](https://supabase.com/docs/reference/javascript/auth-signinwithpassword)
- [Recuperação de senha](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail)
- [URLs de redirecionamento Auth](https://supabase.com/docs/guides/auth/redirect-urls)
- [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [SMTP para e-mails Auth](https://supabase.com/docs/guides/auth/auth-smtp)
- [Deploy de projetos Vite na Vercel](https://vercel.com/docs/frameworks/frontend/vite)
