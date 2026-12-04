# Finanças pessoais

Aplicação web responsiva com lançamentos e orçamento mensal. O navegador usa Supabase Auth e a Data API diretamente; o banco aplica RLS para que cada usuário só acesse os próprios registros.

## Requisitos

- Projeto Supabase.
- Projeto Vercel para publicar (opcional para desenvolvimento local).
- Node.js compatível com a versão atual do Vite.

## Configurar o Supabase

1. Crie um projeto no [Supabase Dashboard](https://supabase.com/dashboard). Guarde a **Project URL**.
2. No **SQL Editor**, execute o conteúdo de [`supabase-schema.sql`](./supabase-schema.sql). O script cria as tabelas e políticas de Row Level Security (RLS).
3. Crie seu usuário em **Authentication → Users**. O app envia links mágicos e usa `shouldCreateUser: false`, então não cria contas automaticamente. Mantenha o cadastro público desativado e cadastre somente a conta que você vai usar.
4. Em **Authentication → URL Configuration**, mantenha a URL de produção como **Site URL**. Em **Redirect URLs**, permita `http://localhost:5173` para desenvolvimento local. Depois do deploy, adicione também a URL exata de produção, por exemplo `https://seu-projeto.vercel.app`. Só permita URLs de preview da Vercel se realmente for usá-las.
5. Configure o envio de e-mails em **Authentication → SMTP Settings**. O SMTP padrão é para testes: só envia para endereços autorizados na organização e tem limites baixos. Para receber links fora dessas condições ou usar o app em produção, configure um provedor SMTP próprio.
6. No painel do projeto, abra **Connect** ou **Project Settings → API Keys** e copie a **Publishable key** (`sb_publishable_...`).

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
- [Login por link mágico](https://supabase.com/docs/guides/auth/auth-email-passwordless)
- [URLs de redirecionamento Auth](https://supabase.com/docs/guides/auth/redirect-urls)
- [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [SMTP para e-mails Auth](https://supabase.com/docs/guides/auth/auth-smtp)
- [Deploy de projetos Vite na Vercel](https://vercel.com/docs/frameworks/frontend/vite)
