# Projeto completo — Acompanhamento de Processos Administrativos (Secretaria da Cultura)

Documento único com a descrição do sistema e o código-fonte de todos os arquivos do projeto.

Para recriar o projeto, crie cada arquivo com o caminho indicado e o conteúdo do bloco abaixo dele; depois siga a seção "Instalação rápida para teste" ou "Como rodar manualmente".

## Sumário

1. Visão geral (README)
2. Estrutura de pastas
3. Código-fonte, arquivo por arquivo

## 1. Visão geral


Sistema para acompanhar processos/contratos, lançar notas fiscais que abatem o saldo e
alertar **3 meses antes do fim da vigência** para que o gestor faça a renovação.

**Stack:** TypeScript em tudo — API Node/Express + PostgreSQL (`backend/`) e React + Vite (`frontend/`).

### Instalação rápida para teste

Descompacte o arquivo e dê dois cliques no instalador do seu sistema:

- **Windows:** `INSTALAR-WINDOWS.bat`
- **Mac/Linux:** `INSTALAR-MAC-LINUX.sh` (no terminal: `bash INSTALAR-MAC-LINUX.sh`)

O instalador cria a pasta `SGP-Cultura-Teste` na área de trabalho, verifica o Node.js e o PostgreSQL
(e oferece instalar o que faltar), cria o banco, compila e abre http://localhost:3333 no navegador.
Para abrir de novo depois, use `INICIAR.bat` (Windows) ou `INICIAR.sh` dentro dessa pasta.

### Como rodar manualmente

Requisitos: Node 20+ e PostgreSQL 14+ (ou Docker).

```bash
docker compose up -d                 # sobe o PostgreSQL (opcional, se já tiver um)
cp backend/.env.example backend/.env # ajuste DATABASE_URL, JWT_SECRET e o admin inicial
npm run install:all
npm run migrate                      # cria tabelas, view e o usuário administrador
```

Desenvolvimento (dois terminais):

```bash
npm run dev:api   # API em http://localhost:3333
npm run dev:web   # telas em http://localhost:5173
```

Produção: `npm run build && npm start` — a API passa a servir também as telas em http://localhost:3333.

Login inicial: `admin@cultura.gov.br` / `admin123` (definido no `.env`). **Troque a senha no primeiro acesso** em "Minha senha".

### Banco de dados (`backend/src/db/schema.sql`)

| Tabela | Campos principais |
|---|---|
| `processos` | número do processo, vigência (início/fim), objeto, responsável, fiscal, valor do processo, valor da secretaria, valor do fundo, empenho, serviço, material, permanente, unidade gestora |
| `notas_fiscais` | nº nota fiscal, valor nota, mês competência, mês referência, processo, tipo de natureza |
| `unidades_gestoras` | unidade gestora (código), nome UG, valor |
| `usuarios` | nome, e-mail, senha (bcrypt), perfil (admin/usuário), ativo |

A view `vw_processos` calcula total pago, saldo geral, saldo por natureza, dias restantes e a situação:
`vigente`, `renovar` (fim da vigência em até 3 meses) ou `vencido`.

### Regras de negócio

- Nota fiscal não pode exceder o saldo do processo nem o saldo da natureza (quando a natureza tem valor distribuído).
- Secretaria + fundo e serviço + material + permanente não podem passar do valor do processo.
- O valor do processo não pode ser reduzido abaixo do total já pago.
- Só administradores criam/desativam usuários; o login usa JWT (8 h).

### API (prefixo `/api`, exige `Authorization: Bearer <token>` exceto login)

| Método | Rota | |
|---|---|---|
| POST | `/auth/login` | entrar |
| GET | `/auth/me` | usuário atual |
| GET/POST | `/auth/usuarios` | listar / criar usuário (admin) |
| PATCH | `/auth/usuarios/:id` | ativar/desativar (admin) |
| POST | `/auth/senha` | trocar a própria senha |
| GET/POST | `/processos` | listar (`?busca=&situacao=`) / criar |
| GET/PUT/DELETE | `/processos/:id` | detalhe com notas / editar / excluir |
| GET/POST | `/notas` | listar (`?processo_id=&mes_competencia=`) / lançar |
| PUT/DELETE | `/notas/:id` | editar / excluir |
| GET/POST | `/unidades` · PUT/DELETE `/unidades/:id` | unidades gestoras |
| GET | `/painel` | resumo, processos a renovar e pagamentos por mês |


## 2. Estrutura de pastas

```text
.gitignore
INSTALAR-MAC-LINUX.sh
INSTALAR-WINDOWS.bat
README.md
backend/
  .env.example
  package.json
  src/
    db/
      migrate.ts
      pool.ts
      schema.sql
    index.ts
    middleware/
      auth.ts
      erros.ts
    routes/
      auth.ts
      notas.ts
      painel.ts
      processos.ts
      unidades.ts
  tsconfig.json
docker-compose.yml
frontend/
  index.html
  package.json
  src/
    api.ts
    auth.tsx
    components/
      Aviso.tsx
      Layout.tsx
      Selo.tsx
      Vigencia.tsx
    estilo.css
    formato.ts
    main.tsx
    pages/
      Login.tsx
      NotaForm.tsx
      Notas.tsx
      Painel.tsx
      ProcessoDetalhe.tsx
      ProcessoForm.tsx
      Processos.tsx
      Senha.tsx
      Unidades.tsx
      Usuarios.tsx
    vite-env.d.ts
  tsconfig.json
  vite.config.ts
instalador/
  instalar.ps1
package.json
```

## 3. Código-fonte

Os arquivos `package-lock.json` foram omitidos; o `npm install` os gera de novo.


### Raiz do projeto


#### `.gitignore`

```text
node_modules
dist
.env
*.zip
```


#### `INSTALAR-MAC-LINUX.sh`

```bash
#!/usr/bin/env bash
# Instalador de teste - Acompanhamento de Processos (Secretaria da Cultura)
set -euo pipefail

passo() { printf '\n\033[36m>> %s\033[0m\n' "$1"; }
falha() { printf '\n\033[31mERRO: %s\033[0m\n' "$1"; exit 1; }
porta_aberta() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

ORIGEM="$(cd "$(dirname "$0")" && pwd)"
DESKTOP="$(command -v xdg-user-dir >/dev/null && xdg-user-dir DESKTOP || echo "$HOME/Desktop")"
[ -d "$DESKTOP" ] || DESKTOP="$HOME/Desktop"
DESTINO="$DESKTOP/SGP-Cultura-Teste"

echo "==============================================================="
echo "  Acompanhamento de Processos - instalação de teste"
echo "  Pasta: $DESTINO"
echo "==============================================================="

passo "Criando a pasta na área de trabalho"
mkdir -p "$DESTINO"
if [ "$ORIGEM" != "$DESTINO" ]; then
  (cd "$ORIGEM" && tar --exclude=node_modules --exclude=.git --exclude='*.zip' -cf - .) | (cd "$DESTINO" && tar -xf -)
fi
cd "$DESTINO"

passo "Verificando o Node.js"
if ! command -v node >/dev/null; then
  if [ "$(uname)" = "Darwin" ] && command -v brew >/dev/null; then brew install node
  else falha "Instale o Node.js LTS (https://nodejs.org) e execute de novo."; fi
fi
[ "$(node -v | sed 's/v\([0-9]*\).*/\1/')" -ge 20 ] || falha "Node.js $(node -v) é antigo; instale a versão 20 ou mais recente."
echo "Node.js $(node -v) ok."

passo "Verificando o PostgreSQL (porta 5432)"
SENHA_PADRAO=""
if ! porta_aberta 5432; then
  if command -v docker >/dev/null; then
    echo "Subindo o PostgreSQL pelo Docker..."; docker compose up -d; SENHA_PADRAO="postgres"
  elif [ "$(uname)" = "Darwin" ] && command -v brew >/dev/null; then
    read -rp 'PostgreSQL não encontrado. Instalar o PostgreSQL 16 pelo Homebrew? (s/n) ' r
    [[ "$r" =~ ^[sS] ]] || falha "Instale o PostgreSQL e execute de novo."
    brew install postgresql@16 && brew services start postgresql@16
    sleep 5; "$(brew --prefix postgresql@16)/bin/psql" -d postgres -c "CREATE ROLE postgres LOGIN SUPERUSER PASSWORD 'postgres';" 2>/dev/null || true
    SENHA_PADRAO="postgres"
  else
    falha "PostgreSQL não está rodando. No Ubuntu/Debian: sudo apt install postgresql && sudo -u postgres psql -c \"ALTER USER postgres PASSWORD 'postgres';\""
  fi
  echo "Aguardando o PostgreSQL iniciar..."
  for _ in $(seq 60); do porta_aberta 5432 && break; sleep 2; done
  porta_aberta 5432 || falha "O PostgreSQL não respondeu na porta 5432."
  sleep 3
fi
echo "PostgreSQL respondendo."

passo "Instalando dependências (pode levar alguns minutos)"
npm run install:all
passo "Compilando o sistema"
npm run build

passo "Configurando o banco de dados"
JWT="$(node -e "console.log(require('crypto').randomBytes(24).toString('hex'))")"
for tentativa in 1 2 3; do
  if [ -n "$SENHA_PADRAO" ] && [ "$tentativa" = 1 ]; then SENHA="$SENHA_PADRAO"
  else read -rsp 'Senha do usuário "postgres" do seu PostgreSQL: ' SENHA; echo; fi
  SENHA_URL="$(node -e 'console.log(encodeURIComponent(process.argv[1]))' "$SENHA")"
  cat > backend/.env <<ENV
DATABASE_URL=postgres://postgres:${SENHA_URL}@localhost:5432/sgp_cultura
JWT_SECRET=${JWT}
PORT=3333
ADMIN_EMAIL=admin@cultura.gov.br
ADMIN_SENHA=admin123
ENV
  if npm run migrate; then break; fi
  echo "Não foi possível conectar com essa senha. Tente de novo."
  [ "$tentativa" = 3 ] && falha "Senha do PostgreSQL incorreta."
done

cat > INICIAR.sh <<'INI'
#!/usr/bin/env bash
cd "$(dirname "$0")"
( sleep 3; (command -v open >/dev/null && open http://localhost:3333) || xdg-open http://localhost:3333 ) >/dev/null 2>&1 &
npm start
INI
chmod +x INICIAR.sh

printf '\n\033[32m===============================================================\n'
printf '  Pronto! Abrindo http://localhost:3333\n'
printf '  Login: admin@cultura.gov.br   Senha: admin123\n'
printf '  Para abrir de novo depois: %s/INICIAR.sh\n' "$DESTINO"
printf '  Feche esta janela (ou Ctrl+C) para parar o sistema.\n'
printf '===============================================================\033[0m\n'
exec ./INICIAR.sh
```


#### `INSTALAR-WINDOWS.bat`

```bat
@echo off
title Instalador - Acompanhamento de Processos
if not exist "%~dp0instalador\instalar.ps1" (
  echo.
  echo ERRO: descompacte o arquivo .zip antes de executar o instalador.
  echo Clique com o botao direito no .zip, escolha "Extrair tudo" e rode o INSTALAR-WINDOWS.bat da pasta extraida.
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\instalar.ps1"
if errorlevel 1 pause
```


#### `README.md`

````markdown
# Acompanhamento de Processos Administrativos — Secretaria da Cultura

Sistema para acompanhar processos/contratos, lançar notas fiscais que abatem o saldo e
alertar **3 meses antes do fim da vigência** para que o gestor faça a renovação.

**Stack:** TypeScript em tudo — API Node/Express + PostgreSQL (`backend/`) e React + Vite (`frontend/`).

## Instalação rápida para teste

Descompacte o arquivo e dê dois cliques no instalador do seu sistema:

- **Windows:** `INSTALAR-WINDOWS.bat`
- **Mac/Linux:** `INSTALAR-MAC-LINUX.sh` (no terminal: `bash INSTALAR-MAC-LINUX.sh`)

O instalador cria a pasta `SGP-Cultura-Teste` na área de trabalho, verifica o Node.js e o PostgreSQL
(e oferece instalar o que faltar), cria o banco, compila e abre http://localhost:3333 no navegador.
Para abrir de novo depois, use `INICIAR.bat` (Windows) ou `INICIAR.sh` dentro dessa pasta.

## Como rodar manualmente

Requisitos: Node 20+ e PostgreSQL 14+ (ou Docker).

```bash
docker compose up -d                 # sobe o PostgreSQL (opcional, se já tiver um)
cp backend/.env.example backend/.env # ajuste DATABASE_URL, JWT_SECRET e o admin inicial
npm run install:all
npm run migrate                      # cria tabelas, view e o usuário administrador
```

Desenvolvimento (dois terminais):

```bash
npm run dev:api   # API em http://localhost:3333
npm run dev:web   # telas em http://localhost:5173
```

Produção: `npm run build && npm start` — a API passa a servir também as telas em http://localhost:3333.

Login inicial: `admin@cultura.gov.br` / `admin123` (definido no `.env`). **Troque a senha no primeiro acesso** em "Minha senha".

## Banco de dados (`backend/src/db/schema.sql`)

| Tabela | Campos principais |
|---|---|
| `processos` | número do processo, vigência (início/fim), objeto, responsável, fiscal, valor do processo, valor da secretaria, valor do fundo, empenho, serviço, material, permanente, unidade gestora |
| `notas_fiscais` | nº nota fiscal, valor nota, mês competência, mês referência, processo, tipo de natureza |
| `unidades_gestoras` | unidade gestora (código), nome UG, valor |
| `usuarios` | nome, e-mail, senha (bcrypt), perfil (admin/usuário), ativo |

A view `vw_processos` calcula total pago, saldo geral, saldo por natureza, dias restantes e a situação:
`vigente`, `renovar` (fim da vigência em até 3 meses) ou `vencido`.

## Regras de negócio

- Nota fiscal não pode exceder o saldo do processo nem o saldo da natureza (quando a natureza tem valor distribuído).
- Secretaria + fundo e serviço + material + permanente não podem passar do valor do processo.
- O valor do processo não pode ser reduzido abaixo do total já pago.
- Só administradores criam/desativam usuários; o login usa JWT (8 h).

## API (prefixo `/api`, exige `Authorization: Bearer <token>` exceto login)

| Método | Rota | |
|---|---|---|
| POST | `/auth/login` | entrar |
| GET | `/auth/me` | usuário atual |
| GET/POST | `/auth/usuarios` | listar / criar usuário (admin) |
| PATCH | `/auth/usuarios/:id` | ativar/desativar (admin) |
| POST | `/auth/senha` | trocar a própria senha |
| GET/POST | `/processos` | listar (`?busca=&situacao=`) / criar |
| GET/PUT/DELETE | `/processos/:id` | detalhe com notas / editar / excluir |
| GET/POST | `/notas` | listar (`?processo_id=&mes_competencia=`) / lançar |
| PUT/DELETE | `/notas/:id` | editar / excluir |
| GET/POST | `/unidades` · PUT/DELETE `/unidades/:id` | unidades gestoras |
| GET | `/painel` | resumo, processos a renovar e pagamentos por mês |
````


#### `docker-compose.yml`

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: sgp_cultura
    ports: ["5432:5432"]
    volumes: [dados:/var/lib/postgresql/data]
volumes:
  dados:
```


#### `package.json`

```json
{
  "name": "sgp-cultura",
  "private": true,
  "scripts": {
    "install:all": "npm --prefix backend install && npm --prefix frontend install",
    "migrate": "npm --prefix backend run migrate",
    "dev:api": "npm --prefix backend run dev",
    "dev:web": "npm --prefix frontend run dev",
    "build": "npm --prefix backend run build && npm --prefix frontend run build",
    "start": "npm --prefix backend start"
  }
}
```


### Instalador


#### `instalador/instalar.ps1`

```powershell
# Instalador de teste - Acompanhamento de Processos (Secretaria da Cultura)
$ErrorActionPreference = 'Stop'
$Host.UI.RawUI.WindowTitle = 'Instalador - Acompanhamento de Processos'

function Passo($t) { Write-Host "`n>> $t" -ForegroundColor Cyan }
function Falha($t) { Write-Host "`nERRO: $t" -ForegroundColor Red; Read-Host 'Pressione Enter para sair'; exit 1 }
function PortaAberta($porta) {
  try { $c = New-Object Net.Sockets.TcpClient; $r = $c.BeginConnect('127.0.0.1', $porta, $null, $null)
        $ok = $r.AsyncWaitHandle.WaitOne(1000) -and $c.Connected; $c.Close(); return $ok } catch { return $false }
}
function AtualizarPath {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}
function Executar($cmd) {
  cmd /c $cmd
  if ($LASTEXITCODE -ne 0) { throw "Falhou: $cmd" }
}

trap { Falha ($_.Exception.Message + "`nO registro completo está em $log") }

$origem  = Split-Path -Parent $PSScriptRoot
$destino = Join-Path ([Environment]::GetFolderPath('Desktop')) 'SGP-Cultura-Teste'

New-Item -ItemType Directory -Force -Path $destino | Out-Null
$log = Join-Path $destino 'instalacao.log'
try { Start-Transcript -Path $log -Force | Out-Null } catch { }

Write-Host '==============================================================='
Write-Host '  Acompanhamento de Processos - instalação de teste'
Write-Host "  Pasta: $destino"
Write-Host '==============================================================='

# 1. Pasta na área de trabalho
Passo 'Criando a pasta na área de trabalho'
if ((Resolve-Path $origem).Path -ne $destino) {
  New-Item -ItemType Directory -Force -Path $destino | Out-Null
  Get-ChildItem $origem -Force | Where-Object { $_.Name -notin @('node_modules', '.git') -and $_.Extension -ne '.zip' } |
    Copy-Item -Destination $destino -Recurse -Force
}
Set-Location $destino

# 2. Node.js
Passo 'Verificando o Node.js'
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    Write-Host 'Node.js não encontrado. Instalando a versão LTS pelo winget...'
    winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
    AtualizarPath
  }
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Falha 'Instale o Node.js LTS em https://nodejs.org e execute o instalador novamente.'
  }
}
$versao = [int]((node -v).TrimStart('v').Split('.')[0])
if ($versao -lt 20) { Falha "Node.js $(node -v) é antigo. Instale a versão 20 ou mais recente em https://nodejs.org" }
Write-Host "Node.js $(node -v) ok."

# 3. PostgreSQL
Passo 'Verificando o PostgreSQL (porta 5432)'
$senhaPadrao = $null
if (-not (PortaAberta 5432)) {
  $dockerOk = $false
  if (Get-Command docker -ErrorAction SilentlyContinue) {
    cmd /c 'docker info >nul 2>&1'
    if ($LASTEXITCODE -eq 0) {
      Write-Host 'Subindo o PostgreSQL pelo Docker...'
      cmd /c 'docker compose up -d'
      if ($LASTEXITCODE -eq 0) { $dockerOk = $true; $senhaPadrao = 'postgres' }
    } else { Write-Host 'Docker instalado mas não está aberto; seguindo sem ele.' -ForegroundColor Yellow }
  }
  if ($dockerOk) { } elseif (Get-Command winget -ErrorAction SilentlyContinue) {
    $r = Read-Host 'PostgreSQL não encontrado. Instalar o PostgreSQL 16 agora com a senha "postgres"? (S/N)'
    if ($r -notmatch '^[sS]') { Falha 'Instale o PostgreSQL em https://www.postgresql.org/download/windows/ e rode o instalador de novo.' }
    winget install -e --id PostgreSQL.PostgreSQL.16 --accept-package-agreements --accept-source-agreements `
      --override '--mode unattended --unattendedmodeui minimal --superpassword postgres --serverport 5432'
    $senhaPadrao = 'postgres'
  } else {
    Falha 'PostgreSQL não está rodando. Instale-o em https://www.postgresql.org/download/windows/ ou inicie o serviço.'
  }
  Write-Host 'Aguardando o PostgreSQL iniciar...'
  for ($i = 0; $i -lt 60 -and -not (PortaAberta 5432); $i++) { Start-Sleep 2 }
  if (-not (PortaAberta 5432)) { Falha 'O PostgreSQL não respondeu na porta 5432.' }
  Start-Sleep 3
}
Write-Host 'PostgreSQL respondendo.'

# 4. Dependências e compilação
Passo 'Instalando dependências (pode levar alguns minutos)'
Executar 'npm run install:all'
Passo 'Compilando o sistema'
Executar 'npm run build'

# 5. Configuração + criação do banco (repete se a senha estiver errada)
Passo 'Configurando o banco de dados'
$jwt = -join ((48..57) + (97..122) | Get-Random -Count 40 | ForEach-Object { [char]$_ })
$utf8 = New-Object Text.UTF8Encoding($false)
for ($tentativa = 1; $tentativa -le 3; $tentativa++) {
  if ($senhaPadrao -and $tentativa -eq 1) { $senha = $senhaPadrao }
  else {
    $seguro = Read-Host 'Senha do usuário "postgres" do seu PostgreSQL' -AsSecureString
    $senha = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro))
  }
  $conteudo = @(
    "DATABASE_URL=postgres://postgres:$([uri]::EscapeDataString($senha))@localhost:5432/sgp_cultura",
    "JWT_SECRET=$jwt", 'PORT=3333', 'ADMIN_EMAIL=admin@cultura.gov.br', 'ADMIN_SENHA=admin123'
  ) -join "`r`n"
  [IO.File]::WriteAllText((Join-Path $destino 'backend\.env'), $conteudo, $utf8)
  cmd /c 'npm run migrate'
  if ($LASTEXITCODE -eq 0) { break }
  Write-Host 'Não foi possível conectar com essa senha. Tente de novo.' -ForegroundColor Yellow
  if ($tentativa -eq 3) { Falha 'Senha do PostgreSQL incorreta.' }
}

# 6. Atalho para iniciar depois
$iniciar = "@echo off`r`ntitle Acompanhamento de Processos`r`ncd /d `"%~dp0`"`r`nstart `"`" http://localhost:3333`r`nnpm start`r`n"
[IO.File]::WriteAllText((Join-Path $destino 'INICIAR.bat'), $iniciar, (New-Object Text.ASCIIEncoding))

# 7. Iniciar
Passo 'Iniciando o sistema'
if (PortaAberta 3333) { Write-Host 'A porta 3333 já está em uso; feche o outro programa se a página não abrir.' -ForegroundColor Yellow }
Start-Process cmd -ArgumentList '/k', 'title Acompanhamento de Processos (feche para parar) && npm start' -WorkingDirectory $destino
for ($i = 0; $i -lt 30 -and -not (PortaAberta 3333); $i++) { Start-Sleep 1 }
Start-Process 'http://localhost:3333'

Write-Host "`n==============================================================="  -ForegroundColor Green
Write-Host '  Pronto! O sistema abriu no navegador: http://localhost:3333'  -ForegroundColor Green
Write-Host '  Login: admin@cultura.gov.br   Senha: admin123'               -ForegroundColor Green
Write-Host "  Para abrir de novo depois: INICIAR.bat em $destino"           -ForegroundColor Green
Write-Host '==============================================================='  -ForegroundColor Green
Read-Host 'Pressione Enter para fechar este instalador'
```


### Backend (API)


#### `backend/.env.example`

```ini
DATABASE_URL=postgres://postgres:postgres@localhost:5432/sgp_cultura
JWT_SECRET=troque-este-segredo
PORT=3333
ADMIN_EMAIL=admin@cultura.gov.br
ADMIN_SENHA=admin123
```


#### `backend/package.json`

```json
{
  "name": "sgp-cultura-api",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc && node -e \"require('fs').copyFileSync('src/db/schema.sql','dist/db/schema.sql')\"",
    "start": "node dist/index.js",
    "migrate": "tsx src/db/migrate.ts"
  },
  "dependencies": {
    "bcryptjs": "^3.0.3",
    "cors": "^2.8.6",
    "dotenv": "^18.0.10",
    "express": "^5.3.0",
    "jsonwebtoken": "^9.0.3",
    "pg": "^8.23.1",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@types/bcryptjs": "^2.4.6",
    "@types/cors": "^2.8.19",
    "@types/express": "^5.0.6",
    "@types/jsonwebtoken": "^9.0.10",
    "@types/node": "^26.6.11",
    "@types/pg": "^8.23.1",
    "tsx": "^4.23.15",
    "typescript": "^7.0.2"
  }
}
```


#### `backend/src/db/migrate.ts`

```ts
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import bcrypt from 'bcryptjs';
import pg from 'pg';
import { pool } from './pool.js';

const here = dirname(fileURLToPath(import.meta.url));

/** Cria o banco indicado em DATABASE_URL caso ainda não exista. */
async function garantirBanco() {
  try { await pool.query('SELECT 1'); return; } catch (e: any) { if (e.code !== '3D000') throw e; }
  const url = new URL(process.env.DATABASE_URL!);
  const nome = decodeURIComponent(url.pathname.slice(1));
  url.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  await admin.query(`CREATE DATABASE "${nome.replace(/"/g, '""')}"`);
  await admin.end();
  console.log(`Banco de dados "${nome}" criado.`);
}

export async function migrate() {
  await garantirBanco();
  const sql = readFileSync(join(here, 'schema.sql'), 'utf8');
  await pool.query(sql);

  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM usuarios');
  if (rows[0].n === 0) {
    const email = process.env.ADMIN_EMAIL ?? 'admin@cultura.gov.br';
    const senha = process.env.ADMIN_SENHA ?? 'admin123';
    await pool.query(
      `INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1,$2,$3,'admin')`,
      ['Administrador', email, await bcrypt.hash(senha, 10)],
    );
    console.log(`Usuário administrador criado: ${email}`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrate()
    .then(() => { console.log('Migração concluída.'); return pool.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
```


#### `backend/src/db/pool.ts`

```ts
import 'dotenv/config';
import pg from 'pg';

// NUMERIC -> number, DATE -> 'YYYY-MM-DD' (evita fuso horário)
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(20, (v) => Number(v));

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
```


#### `backend/src/db/schema.sql`

```sql
CREATE TABLE IF NOT EXISTS usuarios (
  id          SERIAL PRIMARY KEY,
  nome        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE,
  senha_hash  TEXT NOT NULL,
  perfil      TEXT NOT NULL DEFAULT 'usuario' CHECK (perfil IN ('admin','usuario')),
  ativo       BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Unidade gestora: fontes pagadoras
CREATE TABLE IF NOT EXISTS unidades_gestoras (
  id         SERIAL PRIMARY KEY,
  codigo     VARCHAR(20) NOT NULL UNIQUE,
  nome       TEXT NOT NULL,
  valor      NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor >= 0),
  criado_em  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Cadastro de processo
CREATE TABLE IF NOT EXISTS processos (
  id                  SERIAL PRIMARY KEY,
  numero_processo     VARCHAR(60) NOT NULL UNIQUE,
  vigencia_inicio     DATE NOT NULL,
  vigencia_fim        DATE NOT NULL,
  objeto              TEXT NOT NULL,
  responsavel         TEXT NOT NULL,
  fiscal              TEXT,
  valor_processo      NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor_processo >= 0),
  valor_secretaria    NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor_secretaria >= 0),
  valor_fundo         NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (valor_fundo >= 0),
  empenho             VARCHAR(60),
  servico             NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (servico >= 0),
  material            NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (material >= 0),
  permanente          NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (permanente >= 0),
  unidade_gestora_id  INTEGER REFERENCES unidades_gestoras(id) ON DELETE SET NULL,
  criado_em           TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (vigencia_fim >= vigencia_inicio)
);

-- Nota fiscal: abatida do saldo do processo
CREATE TABLE IF NOT EXISTS notas_fiscais (
  id               SERIAL PRIMARY KEY,
  numero_nota      VARCHAR(60) NOT NULL,
  valor_nota       NUMERIC(15,2) NOT NULL CHECK (valor_nota > 0),
  mes_competencia  CHAR(7) NOT NULL CHECK (mes_competencia ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  mes_referencia   CHAR(7) NOT NULL CHECK (mes_referencia ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  processo_id      INTEGER NOT NULL REFERENCES processos(id) ON DELETE CASCADE,
  tipo_natureza    TEXT NOT NULL CHECK (tipo_natureza IN ('servico','material','permanente')),
  criado_em        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (processo_id, numero_nota)
);
CREATE INDEX IF NOT EXISTS idx_notas_processo ON notas_fiscais(processo_id);

-- Saldo e alerta de renovação (3 meses antes do fim da vigência)
CREATE OR REPLACE VIEW vw_processos AS
SELECT p.*,
  ug.codigo AS ug_codigo,
  ug.nome   AS ug_nome,
  COALESCE(n.total_pago, 0)                         AS total_pago,
  p.valor_processo - COALESCE(n.total_pago, 0)      AS saldo,
  p.servico    - COALESCE(n.pago_servico, 0)        AS saldo_servico,
  p.material   - COALESCE(n.pago_material, 0)       AS saldo_material,
  p.permanente - COALESCE(n.pago_permanente, 0)     AS saldo_permanente,
  COALESCE(n.qtd_notas, 0)                          AS qtd_notas,
  (p.vigencia_fim - CURRENT_DATE)                   AS dias_restantes,
  CASE
    WHEN p.vigencia_fim < CURRENT_DATE THEN 'vencido'
    WHEN p.vigencia_fim <= (CURRENT_DATE + INTERVAL '3 months')::date THEN 'renovar'
    ELSE 'vigente'
  END AS situacao
FROM processos p
LEFT JOIN unidades_gestoras ug ON ug.id = p.unidade_gestora_id
LEFT JOIN (
  SELECT processo_id,
    SUM(valor_nota) AS total_pago,
    SUM(valor_nota) FILTER (WHERE tipo_natureza = 'servico')    AS pago_servico,
    SUM(valor_nota) FILTER (WHERE tipo_natureza = 'material')   AS pago_material,
    SUM(valor_nota) FILTER (WHERE tipo_natureza = 'permanente') AS pago_permanente,
    COUNT(*) AS qtd_notas
  FROM notas_fiscais GROUP BY processo_id
) n ON n.processo_id = p.id;
```


#### `backend/src/index.ts`

```ts
import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { migrate } from './db/migrate.js';
import { autenticar } from './middleware/auth.js';
import { tratarErros } from './middleware/erros.js';
import { auth } from './routes/auth.js';
import { processos } from './routes/processos.js';
import { notas } from './routes/notas.js';
import { unidades } from './routes/unidades.js';
import { painel } from './routes/painel.js';

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/auth', auth);
app.use('/api/processos', autenticar, processos);
app.use('/api/notas', autenticar, notas);
app.use('/api/unidades', autenticar, unidades);
app.use('/api/painel', autenticar, painel);
app.use('/api', (_req, res) => { res.status(404).json({ erro: 'Rota não encontrada.' }); });

// Em produção, serve o frontend compilado
const web = join(dirname(fileURLToPath(import.meta.url)), '../../frontend/dist');
if (existsSync(web)) {
  app.use(express.static(web));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(web, 'index.html')));
}

app.use(tratarErros);

const porta = Number(process.env.PORT ?? 3333);
migrate().then(() => app.listen(porta, () => console.log(`API em http://localhost:${porta}`)));
```


#### `backend/src/middleware/auth.ts`

```ts
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export interface Usuario { id: number; nome: string; email: string; perfil: 'admin' | 'usuario' }
declare global { namespace Express { interface Request { usuario?: Usuario } } }

const segredo = () => process.env.JWT_SECRET ?? 'dev-secret';

export const gerarToken = (u: Usuario) => jwt.sign(u, segredo(), { expiresIn: '8h' });

export function autenticar(req: Request, res: Response, next: NextFunction) {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) return res.status(401).json({ erro: 'Faça login para continuar.' });
  try {
    const { id, nome, email, perfil } = jwt.verify(token, segredo()) as Usuario;
    req.usuario = { id, nome, email, perfil };
    next();
  } catch {
    res.status(401).json({ erro: 'Sessão expirada. Entre novamente.' });
  }
}

export function somenteAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.usuario?.perfil !== 'admin') return res.status(403).json({ erro: 'Apenas administradores podem fazer isso.' });
  next();
}
```


#### `backend/src/middleware/erros.ts`

```ts
import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export function tratarErros(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ erro: err.issues.map((i) => i.message).join(' ') });
  }
  if (err?.code === '23505') return res.status(409).json({ erro: 'Já existe um registro com esse identificador.' });
  if (err?.code === '23503') return res.status(409).json({ erro: 'Registro vinculado a outros dados.' });
  if (err?.code === '23514') return res.status(400).json({ erro: 'Valor fora das regras permitidas.' });
  if (err?.status) return res.status(err.status).json({ erro: err.message });
  console.error(err);
  res.status(500).json({ erro: 'Erro interno no servidor.' });
}

export class ErroHttp extends Error { constructor(public status: number, msg: string) { super(msg); } }
```


#### `backend/src/routes/auth.ts`

```ts
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { autenticar, gerarToken, somenteAdmin } from '../middleware/auth.js';
import { ErroHttp } from '../middleware/erros.js';

export const auth = Router();

auth.post('/login', async (req, res) => {
  const { email, senha } = z.object({
    email: z.string().email('Informe um e-mail válido.'),
    senha: z.string().min(1, 'Informe a senha.'),
  }).parse(req.body);

  const { rows } = await pool.query('SELECT * FROM usuarios WHERE lower(email) = lower($1)', [email]);
  const u = rows[0];
  if (!u || !u.ativo || !(await bcrypt.compare(senha, u.senha_hash))) {
    throw new ErroHttp(401, 'E-mail ou senha incorretos.');
  }
  const usuario = { id: u.id, nome: u.nome, email: u.email, perfil: u.perfil };
  res.json({ token: gerarToken(usuario), usuario });
});

auth.get('/me', autenticar, (req, res) => { res.json(req.usuario); });

const novoUsuario = z.object({
  nome: z.string().trim().min(3, 'Nome deve ter ao menos 3 letras.'),
  email: z.string().email('Informe um e-mail válido.'),
  senha: z.string().min(6, 'A senha deve ter ao menos 6 caracteres.'),
  perfil: z.enum(['admin', 'usuario']).default('usuario'),
});

auth.get('/usuarios', autenticar, somenteAdmin, async (_req, res) => {
  const { rows } = await pool.query('SELECT id, nome, email, perfil, ativo, criado_em FROM usuarios ORDER BY nome');
  res.json(rows);
});

auth.post('/usuarios', autenticar, somenteAdmin, async (req, res) => {
  const d = novoUsuario.parse(req.body);
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nome, email, senha_hash, perfil) VALUES ($1, lower($2), $3, $4)
     RETURNING id, nome, email, perfil, ativo, criado_em`,
    [d.nome, d.email, await bcrypt.hash(d.senha, 10), d.perfil],
  );
  res.status(201).json(rows[0]);
});

auth.patch('/usuarios/:id', autenticar, somenteAdmin, async (req, res) => {
  const { ativo } = z.object({ ativo: z.boolean() }).parse(req.body);
  if (Number(req.params.id) === req.usuario!.id) throw new ErroHttp(400, 'Você não pode desativar o próprio acesso.');
  const { rows } = await pool.query(
    'UPDATE usuarios SET ativo=$1 WHERE id=$2 RETURNING id, nome, email, perfil, ativo, criado_em', [ativo, req.params.id]);
  if (!rows[0]) throw new ErroHttp(404, 'Usuário não encontrado.');
  res.json(rows[0]);
});

auth.post('/senha', autenticar, async (req, res) => {
  const { atual, nova } = z.object({
    atual: z.string().min(1, 'Informe a senha atual.'),
    nova: z.string().min(6, 'A nova senha deve ter ao menos 6 caracteres.'),
  }).parse(req.body);
  const { rows } = await pool.query('SELECT senha_hash FROM usuarios WHERE id=$1', [req.usuario!.id]);
  if (!(await bcrypt.compare(atual, rows[0].senha_hash))) throw new ErroHttp(400, 'Senha atual incorreta.');
  await pool.query('UPDATE usuarios SET senha_hash=$1 WHERE id=$2', [await bcrypt.hash(nova, 10), req.usuario!.id]);
  res.status(204).end();
});
```


#### `backend/src/routes/notas.ts`

```ts
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { ErroHttp } from '../middleware/erros.js';

export const notas = Router();

const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês deve estar no formato AAAA-MM.');
const esquema = z.object({
  numero_nota: z.string().trim().min(1, 'Informe o número da nota fiscal.'),
  valor_nota: z.coerce.number().positive('O valor da nota deve ser maior que zero.'),
  mes_competencia: mes,
  mes_referencia: mes,
  processo_id: z.coerce.number().int().positive('Selecione o processo.'),
  tipo_natureza: z.enum(['servico', 'material', 'permanente'], { message: 'Selecione a natureza.' }),
});

const reais = (centavos: number) => (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const ROTULO = { servico: 'serviço', material: 'material', permanente: 'permanente' } as const;

/** Garante que a nota cabe no saldo do processo e da natureza (ignorando a própria nota na edição). */
async function validarSaldo(cliente: { query: typeof pool.query }, d: z.infer<typeof esquema>, ignorarId?: number) {
  // trava o processo para evitar lançamentos simultâneos estourando o saldo
  await cliente.query('SELECT id FROM processos WHERE id = $1 FOR UPDATE', [d.processo_id]);
  const { rows } = await cliente.query(
    `SELECT p.valor_processo, p.${d.tipo_natureza} AS valor_natureza,
       COALESCE(SUM(n.valor_nota) FILTER (WHERE n.id IS DISTINCT FROM $2), 0) AS pago,
       COALESCE(SUM(n.valor_nota) FILTER (WHERE n.id IS DISTINCT FROM $2 AND n.tipo_natureza = $3), 0) AS pago_natureza
     FROM processos p LEFT JOIN notas_fiscais n ON n.processo_id = p.id
     WHERE p.id = $1 GROUP BY p.id`,
    [d.processo_id, ignorarId ?? null, d.tipo_natureza]);
  const p = rows[0];
  if (!p) throw new ErroHttp(404, 'Processo não encontrado.');
  const c = (n: number) => Math.round(n * 100);
  const saldo = c(p.valor_processo) - c(p.pago);
  if (c(d.valor_nota) > saldo)
    throw new ErroHttp(400, `Valor da nota excede o saldo do processo (${reais(saldo)}).`);
  if (c(p.valor_natureza) > 0) {
    const saldoNat = c(p.valor_natureza) - c(p.pago_natureza);
    if (c(d.valor_nota) > saldoNat)
      throw new ErroHttp(400, `Valor da nota excede o saldo de ${ROTULO[d.tipo_natureza]} (${reais(saldoNat)}).`);
  }
}

notas.get('/', async (req, res) => {
  const { processo_id, mes_competencia } = req.query as Record<string, string | undefined>;
  const filtros: string[] = []; const params: unknown[] = [];
  if (processo_id) { params.push(processo_id); filtros.push(`n.processo_id = $${params.length}`); }
  if (mes_competencia) { params.push(mes_competencia); filtros.push(`n.mes_competencia = $${params.length}`); }
  const { rows } = await pool.query(
    `SELECT n.*, p.numero_processo FROM notas_fiscais n JOIN processos p ON p.id = n.processo_id
     ${filtros.length ? 'WHERE ' + filtros.join(' AND ') : ''} ORDER BY n.mes_competencia DESC, n.id DESC`, params);
  res.json(rows);
});

async function emTransacao<T>(fn: (c: any) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await fn(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
  finally { c.release(); }
}

notas.post('/', async (req, res) => {
  const d = esquema.parse(req.body);
  const nota = await emTransacao(async (c) => {
    await validarSaldo(c, d);
    const { rows } = await c.query(
      `INSERT INTO notas_fiscais (numero_nota, valor_nota, mes_competencia, mes_referencia, processo_id, tipo_natureza)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [d.numero_nota, d.valor_nota, d.mes_competencia, d.mes_referencia, d.processo_id, d.tipo_natureza]);
    return rows[0];
  });
  res.status(201).json(nota);
});

notas.put('/:id', async (req, res) => {
  const d = esquema.parse(req.body);
  const nota = await emTransacao(async (c) => {
    await validarSaldo(c, d, Number(req.params.id));
    const { rows } = await c.query(
      `UPDATE notas_fiscais SET numero_nota=$1, valor_nota=$2, mes_competencia=$3, mes_referencia=$4,
         processo_id=$5, tipo_natureza=$6 WHERE id=$7 RETURNING *`,
      [d.numero_nota, d.valor_nota, d.mes_competencia, d.mes_referencia, d.processo_id, d.tipo_natureza, req.params.id]);
    if (!rows[0]) throw new ErroHttp(404, 'Nota fiscal não encontrada.');
    return rows[0];
  });
  res.json(nota);
});

notas.delete('/:id', async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM notas_fiscais WHERE id=$1', [req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Nota fiscal não encontrada.');
  res.status(204).end();
});
```


#### `backend/src/routes/painel.ts`

```ts
import { Router } from 'express';
import { pool } from '../db/pool.js';

export const painel = Router();

painel.get('/', async (_req, res) => {
  const [resumo, renovar, porMes] = await Promise.all([
    pool.query(`SELECT COUNT(*) AS total,
        COUNT(*) FILTER (WHERE situacao='vigente') AS vigentes,
        COUNT(*) FILTER (WHERE situacao='renovar') AS a_renovar,
        COUNT(*) FILTER (WHERE situacao='vencido') AS vencidos,
        COALESCE(SUM(valor_processo),0) AS valor_total,
        COALESCE(SUM(total_pago),0) AS total_pago,
        COALESCE(SUM(saldo),0) AS saldo
      FROM vw_processos`),
    pool.query(`SELECT * FROM vw_processos WHERE situacao IN ('renovar','vencido') ORDER BY vigencia_fim`),
    pool.query(`SELECT mes_competencia, SUM(valor_nota) AS total, COUNT(*) AS qtd
      FROM notas_fiscais GROUP BY mes_competencia ORDER BY mes_competencia DESC LIMIT 12`),
  ]);
  res.json({ resumo: resumo.rows[0], renovar: renovar.rows, por_mes: porMes.rows.reverse() });
});
```


#### `backend/src/routes/processos.ts`

```ts
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { ErroHttp } from '../middleware/erros.js';

export const processos = Router();

const dinheiro = z.coerce.number().min(0, 'Valores não podem ser negativos.');
const data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida.');

export const esquemaProcesso = z.object({
  numero_processo: z.string().trim().min(1, 'Informe o número do processo.'),
  vigencia_inicio: data,
  vigencia_fim: data,
  objeto: z.string().trim().min(3, 'Descreva o objeto do processo.'),
  responsavel: z.string().trim().min(2, 'Informe o responsável.'),
  fiscal: z.string().trim().optional().nullable(),
  valor_processo: dinheiro,
  valor_secretaria: dinheiro.default(0),
  valor_fundo: dinheiro.default(0),
  empenho: z.string().trim().optional().nullable(),
  servico: dinheiro.default(0),
  material: dinheiro.default(0),
  permanente: dinheiro.default(0),
  unidade_gestora_id: z.coerce.number().int().positive().optional().nullable(),
}).superRefine((d, ctx) => {
  if (d.vigencia_fim < d.vigencia_inicio)
    ctx.addIssue({ code: 'custom', message: 'O fim da vigência deve ser posterior ao início.' });
  const c = (n: number) => Math.round(n * 100);
  if (c(d.valor_secretaria) + c(d.valor_fundo) > c(d.valor_processo))
    ctx.addIssue({ code: 'custom', message: 'Valor da secretaria + valor do fundo excede o valor do processo.' });
  if (c(d.servico) + c(d.material) + c(d.permanente) > c(d.valor_processo))
    ctx.addIssue({ code: 'custom', message: 'Serviço + material + permanente excede o valor do processo.' });
});

const CAMPOS = ['numero_processo', 'vigencia_inicio', 'vigencia_fim', 'objeto', 'responsavel', 'fiscal',
  'valor_processo', 'valor_secretaria', 'valor_fundo', 'empenho', 'servico', 'material', 'permanente',
  'unidade_gestora_id'] as const;

processos.get('/', async (req, res) => {
  const { busca, situacao } = req.query as Record<string, string | undefined>;
  const filtros: string[] = [];
  const params: unknown[] = [];
  if (busca) {
    params.push(`%${busca}%`);
    filtros.push(`(numero_processo ILIKE $${params.length} OR objeto ILIKE $${params.length} OR responsavel ILIKE $${params.length})`);
  }
  if (situacao) { params.push(situacao); filtros.push(`situacao = $${params.length}`); }
  const where = filtros.length ? `WHERE ${filtros.join(' AND ')}` : '';
  const { rows } = await pool.query(`SELECT * FROM vw_processos ${where} ORDER BY vigencia_fim`, params);
  res.json(rows);
});

processos.get('/:id', async (req, res) => {
  const { rows } = await pool.query('SELECT * FROM vw_processos WHERE id=$1', [req.params.id]);
  if (!rows[0]) throw new ErroHttp(404, 'Processo não encontrado.');
  const notas = await pool.query('SELECT * FROM notas_fiscais WHERE processo_id=$1 ORDER BY mes_competencia DESC, id DESC', [req.params.id]);
  res.json({ ...rows[0], notas: notas.rows });
});

processos.post('/', async (req, res) => {
  const d = esquemaProcesso.parse(req.body);
  const valores = CAMPOS.map((c) => d[c] ?? null);
  const { rows } = await pool.query(
    `INSERT INTO processos (${CAMPOS.join(',')}) VALUES (${CAMPOS.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`, valores);
  res.status(201).json(rows[0]);
});

processos.put('/:id', async (req, res) => {
  const d = esquemaProcesso.parse(req.body);
  const { rows: [pago] } = await pool.query(
    'SELECT COALESCE(SUM(valor_nota),0) AS total FROM notas_fiscais WHERE processo_id=$1', [req.params.id]);
  if (d.valor_processo < pago.total)
    throw new ErroHttp(400, 'O valor do processo não pode ser menor que o total já pago em notas.');
  const valores = CAMPOS.map((c) => d[c] ?? null);
  const { rowCount } = await pool.query(
    `UPDATE processos SET ${CAMPOS.map((c, i) => `${c}=$${i + 1}`).join(',')}, atualizado_em=now() WHERE id=$${CAMPOS.length + 1}`,
    [...valores, req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Processo não encontrado.');
  res.json({ id: Number(req.params.id) });
});

processos.delete('/:id', async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM processos WHERE id=$1', [req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Processo não encontrado.');
  res.status(204).end();
});
```


#### `backend/src/routes/unidades.ts`

```ts
import { Router } from 'express';
import { z } from 'zod';
import { pool } from '../db/pool.js';
import { ErroHttp } from '../middleware/erros.js';

export const unidades = Router();

const esquema = z.object({
  codigo: z.string().trim().min(1, 'Informe o código da unidade gestora.'),
  nome: z.string().trim().min(2, 'Informe o nome da UG.'),
  valor: z.coerce.number().min(0, 'O valor não pode ser negativo.'),
});

const SELECT = `
  SELECT ug.*, COALESCE(SUM(p.valor_processo),0) AS comprometido,
         ug.valor - COALESCE(SUM(p.valor_processo),0) AS disponivel,
         COUNT(p.id) AS qtd_processos
  FROM unidades_gestoras ug LEFT JOIN processos p ON p.unidade_gestora_id = ug.id`;

unidades.get('/', async (_req, res) => {
  const { rows } = await pool.query(`${SELECT} GROUP BY ug.id ORDER BY ug.codigo`);
  res.json(rows);
});

unidades.post('/', async (req, res) => {
  const d = esquema.parse(req.body);
  const { rows } = await pool.query(
    'INSERT INTO unidades_gestoras (codigo, nome, valor) VALUES ($1,$2,$3) RETURNING *', [d.codigo, d.nome, d.valor]);
  res.status(201).json(rows[0]);
});

unidades.put('/:id', async (req, res) => {
  const d = esquema.parse(req.body);
  const { rows } = await pool.query(
    'UPDATE unidades_gestoras SET codigo=$1, nome=$2, valor=$3 WHERE id=$4 RETURNING *', [d.codigo, d.nome, d.valor, req.params.id]);
  if (!rows[0]) throw new ErroHttp(404, 'Unidade gestora não encontrada.');
  res.json(rows[0]);
});

unidades.delete('/:id', async (req, res) => {
  const { rowCount } = await pool.query('DELETE FROM unidades_gestoras WHERE id=$1', [req.params.id]);
  if (!rowCount) throw new ErroHttp(404, 'Unidade gestora não encontrada.');
  res.status(204).end();
});
```


#### `backend/tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```


### Frontend (telas)


#### `frontend/index.html`

```html
<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Acompanhamento de Processos · Cultura</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Public+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```


#### `frontend/package.json`

```json
{
  "name": "sgp-cultura-web",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -p . && vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^6.28.0"
  },
  "devDependencies": {
    "@types/react": "^18.3.12",
    "@types/react-dom": "^18.3.1",
    "@vitejs/plugin-react": "^4.3.4",
    "typescript": "^7.0.2",
    "vite": "^5.4.11"
  }
}
```


#### `frontend/src/api.ts`

```ts
export type Situacao = 'vigente' | 'renovar' | 'vencido';
export type Natureza = 'servico' | 'material' | 'permanente';

export interface Usuario { id: number; nome: string; email: string; perfil: 'admin' | 'usuario'; ativo?: boolean; criado_em?: string }
export interface Unidade { id: number; codigo: string; nome: string; valor: number; comprometido?: number; disponivel?: number; qtd_processos?: number }
export interface Nota {
  id: number; numero_nota: string; valor_nota: number; mes_competencia: string; mes_referencia: string;
  processo_id: number; tipo_natureza: Natureza; numero_processo?: string;
}
export interface Processo {
  id: number; numero_processo: string; vigencia_inicio: string; vigencia_fim: string; objeto: string;
  responsavel: string; fiscal: string | null; valor_processo: number; valor_secretaria: number; valor_fundo: number;
  empenho: string | null; servico: number; material: number; permanente: number; unidade_gestora_id: number | null;
  ug_codigo?: string | null; ug_nome?: string | null; total_pago: number; saldo: number; saldo_servico: number;
  saldo_material: number; saldo_permanente: number; qtd_notas: number; dias_restantes: number; situacao: Situacao;
  notas?: Nota[];
}
export interface Painel {
  resumo: { total: number; vigentes: number; a_renovar: number; vencidos: number; valor_total: number; total_pago: number; saldo: number };
  renovar: Processo[];
  por_mes: { mes_competencia: string; total: number; qtd: number }[];
}

const CHAVE = 'sgp.token';
export const token = {
  get: () => { try { return localStorage.getItem(CHAVE); } catch { return null; } },
  set: (t: string) => { try { localStorage.setItem(CHAVE, t); } catch { /* sem storage */ } },
  limpar: () => { try { localStorage.removeItem(CHAVE); } catch { /* sem storage */ } },
};

export class ErroApi extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function api<T = unknown>(caminho: string, opcoes: { method?: string; body?: unknown } = {}): Promise<T> {
  const t = token.get();
  const r = await fetch(`/api${caminho}`, {
    method: opcoes.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: opcoes.body !== undefined ? JSON.stringify(opcoes.body) : undefined,
  });
  if (r.status === 401 && t) { token.limpar(); window.location.href = '/login'; }
  if (r.status === 204) return undefined as T;
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroApi(r.status, dados.erro ?? 'Não foi possível concluir a operação.');
  return dados as T;
}
```


#### `frontend/src/auth.tsx`

```tsx
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, token, type Usuario } from './api';

interface Ctx { usuario: Usuario | null; carregando: boolean; entrar: (email: string, senha: string) => Promise<void>; sair: () => void }
const AuthCtx = createContext<Ctx>(null!);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!token.get()) { setCarregando(false); return; }
    api<Usuario>('/auth/me').then(setUsuario).catch(() => token.limpar()).finally(() => setCarregando(false));
  }, []);

  async function entrar(email: string, senha: string) {
    const r = await api<{ token: string; usuario: Usuario }>('/auth/login', { method: 'POST', body: { email, senha } });
    token.set(r.token);
    setUsuario(r.usuario);
  }
  function sair() { token.limpar(); setUsuario(null); }

  return <AuthCtx.Provider value={{ usuario, carregando, entrar, sair }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
```


#### `frontend/src/components/Aviso.tsx`

```tsx
export const Erro = ({ msg }: { msg: string | null }) => msg ? <p className="aviso aviso--erro" role="alert">{msg}</p> : null;
export const Ok = ({ msg }: { msg: string | null }) => msg ? <p className="aviso aviso--ok" role="status">{msg}</p> : null;
```


#### `frontend/src/components/Layout.tsx`

```tsx
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';

export function Layout() {
  const { usuario, sair } = useAuth();
  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <strong>Processos</strong>
          <span>Secretaria da Cultura</span>
        </div>
        <nav>
          <NavLink to="/" end>Painel</NavLink>
          <NavLink to="/processos">Processos</NavLink>
          <NavLink to="/notas">Notas fiscais</NavLink>
          <NavLink to="/unidades">Unidades gestoras</NavLink>
          {usuario?.perfil === 'admin' && <NavLink to="/usuarios">Usuários</NavLink>}
          <NavLink to="/senha">Minha senha</NavLink>
        </nav>
        <div className="quem">
          <span>{usuario?.nome}</span>
          <button className="link" onClick={sair}>Sair</button>
        </div>
      </aside>
      <main className="conteudo"><Outlet /></main>
    </div>
  );
}
```


#### `frontend/src/components/Selo.tsx`

```tsx
import type { Situacao } from '../api';
import { SITUACAO } from '../formato';

export const Selo = ({ s }: { s: Situacao }) => <span className={`selo selo--${s}`}>{SITUACAO[s]}</span>;
```


#### `frontend/src/components/Vigencia.tsx`

```tsx
import { data } from '../formato';
import type { Situacao } from '../api';

const dia = 86_400_000;
const parse = (iso: string) => new Date(iso + 'T00:00:00').getTime();

function menos3Meses(iso: string) {
  const d = new Date(iso + 'T00:00:00');
  d.setMonth(d.getMonth() - 3);
  return d.getTime();
}

/**
 * Régua da vigência: o trecho percorrido até hoje, a janela de renovação
 * (os 3 meses finais, hachurados) e um marcador do dia atual.
 */
export function Vigencia({ inicio, fim, situacao, compacta = false }: { inicio: string; fim: string; situacao: Situacao; compacta?: boolean }) {
  const a = parse(inicio), b = parse(fim) + dia;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const total = Math.max(b - a, dia);
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - a) / total) * 100));
  const janela = pct(menos3Meses(fim));
  const agora = pct(hoje.getTime());

  return (
    <div className={`vig vig--${situacao} ${compacta ? 'vig--compacta' : ''}`}>
      <div className="vig__trilho" role="img"
        aria-label={`Vigência de ${data(inicio)} a ${data(fim)}; renovação a partir de ${new Date(menos3Meses(fim)).toLocaleDateString('pt-BR')}`}>
        <span className="vig__percorrido" style={{ width: `${agora}%` }} />
        <span className="vig__janela" style={{ left: `${janela}%`, width: `${100 - janela}%` }} />
        {hoje.getTime() >= a && hoje.getTime() <= b && <span className="vig__hoje" style={{ left: `${agora}%` }} />}
      </div>
      {!compacta && (
        <div className="vig__datas">
          <span>{data(inicio)}</span>
          <span>{data(fim)}</span>
        </div>
      )}
    </div>
  );
}
```


#### `frontend/src/estilo.css`

```css
:root {
  --fundo: #edf0ef;
  --papel: #ffffff;
  --tinta: #17211f;
  --tinta-2: #55625e;
  --linha: #cdd5d2;
  --petroleo: #1f5c52;
  --petroleo-escuro: #143d36;
  --ambar: #b7791f;
  --ambar-claro: #f6e9d2;
  --vermelho: #a3392f;
  --vermelho-claro: #f5dcd8;
  --verde-claro: #dcebe7;
  --raio: 6px;
  font-family: 'Public Sans', system-ui, sans-serif;
  font-size: 16px;
  line-height: 1.5;
  color: var(--tinta);
  font-variant-numeric: tabular-nums;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--fundo); }
h1, h2 { line-height: 1.2; margin: 0; }
h1 { font-size: 1.75rem; font-weight: 800; letter-spacing: -0.015em; max-width: 32ch; }
h2 { font-size: 1.125rem; font-weight: 700; margin-bottom: 1rem; }
a { color: var(--petroleo); }
:focus-visible { outline: 3px solid var(--ambar); outline-offset: 2px; }
small { color: var(--tinta-2); font-size: .8125rem; }

/* Estrutura */
.app { display: grid; grid-template-columns: 232px 1fr; min-height: 100vh; }
.lateral { background: var(--petroleo-escuro); color: #e5eeeb; display: flex; flex-direction: column; padding: 1.5rem 1rem; gap: 2rem; position: sticky; top: 0; height: 100vh; }
.marca strong { display: block; font-size: 1.25rem; font-weight: 800; color: #fff; }
.marca span { font-size: .875rem; color: #a9c2bc; }
.lateral nav { display: flex; flex-direction: column; gap: 2px; }
.lateral nav a { color: #d3e1dd; text-decoration: none; padding: .55rem .75rem; border-radius: var(--raio); font-weight: 500; }
.lateral nav a:hover { background: rgba(255,255,255,.07); }
.lateral nav a.active { background: #fff; color: var(--petroleo-escuro); font-weight: 700; }
.quem { margin-top: auto; display: flex; flex-direction: column; gap: .25rem; font-size: .875rem; }
.quem .link { color: #a9c2bc; text-align: left; padding: 0; }
.conteudo { padding: 2rem clamp(1rem, 3vw, 3rem) 4rem; max-width: 1180px; width: 100%; }

.cabeca { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.5rem; flex-wrap: wrap; }
.cabeca h1 { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; }
.sub { margin: .35rem 0 0; color: var(--tinta-2); max-width: 70ch; }
.volta { margin: 0 0 .25rem; font-size: .875rem; }
.volta a::before { content: '‹ '; }

.bloco { background: var(--papel); border: 1px solid var(--linha); border-radius: 10px; padding: 1.25rem 1.5rem; margin-bottom: 1.25rem; }

/* Botões */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: .4rem; font: inherit; font-weight: 600; font-size: .9375rem; padding: .6rem 1.1rem; border-radius: var(--raio); border: 1px solid var(--petroleo); background: var(--petroleo); color: #fff; cursor: pointer; text-decoration: none; white-space: nowrap; }
.btn:hover { background: var(--petroleo-escuro); }
.btn:disabled { opacity: .6; cursor: progress; }
.btn--sec { background: var(--papel); color: var(--petroleo); }
.btn--sec:hover { background: var(--verde-claro); }
.btn--perigo { background: var(--papel); color: var(--vermelho); border-color: var(--vermelho); }
.btn--perigo:hover { background: var(--vermelho-claro); }
.link { background: none; border: 0; font: inherit; color: var(--petroleo); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; padding: 0; }
.link.perigo { color: var(--vermelho); }
.acoes { display: flex; gap: .5rem; flex-wrap: wrap; }
.acoes-linha { text-align: right; white-space: nowrap; }
.acoes-linha .link + .link { margin-left: 1rem; }

/* Formulários */
label { display: flex; flex-direction: column; gap: .3rem; font-size: .875rem; font-weight: 600; color: var(--tinta-2); }
input, select, textarea { font: inherit; font-weight: 400; color: var(--tinta); background: #fff; border: 1px solid #b6c1bd; border-radius: var(--raio); padding: .55rem .7rem; min-height: 2.6rem; width: 100%; }
input:focus, select:focus, textarea:focus { border-color: var(--petroleo); outline: 2px solid var(--verde-claro); }
textarea { resize: vertical; }
.formulario { display: flex; flex-direction: column; gap: 1.25rem; }
.formulario fieldset { border: 1px solid var(--linha); background: var(--papel); border-radius: 10px; padding: 1.25rem 1.5rem; margin: 0; }
.formulario legend { font-weight: 700; padding: 0 .4rem; margin-left: -.4rem; }
.formulario--linha { gap: 1rem; margin-bottom: 1.25rem; }
.estreito { max-width: 420px; }
.grade { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 1rem; }
.grade .largo { grid-column: 1 / -1; }
.conferencia { margin: .9rem 0 0; font-size: .875rem; color: var(--tinta-2); }
.conferencia--erro { color: var(--vermelho); font-weight: 600; }
.filtros { display: flex; gap: .75rem; align-items: flex-end; flex-wrap: wrap; margin-bottom: 1rem; }
.filtros input[type=search] { flex: 1 1 280px; width: auto; }
.filtros select { width: auto; }
.filtros .total { margin: 0 0 0 auto; }

.aviso { margin: 0; padding: .65rem .9rem; border-radius: var(--raio); font-size: .9375rem; }
.aviso--erro { background: var(--vermelho-claro); color: #6e2119; }
.aviso--ok { background: var(--verde-claro); color: var(--petroleo-escuro); }
.vazio, .carregando { color: var(--tinta-2); }
.dica { font-size: .875rem; color: var(--tinta-2); margin: 0; }

/* Tabelas */
.tabela-rolagem { overflow-x: auto; }
.tabela { width: 100%; border-collapse: collapse; font-size: .9375rem; }
.tabela th { text-align: left; font-size: .8125rem; font-weight: 600; color: var(--tinta-2); padding: .5rem .75rem; border-bottom: 2px solid var(--linha); white-space: nowrap; }
.tabela td { padding: .75rem; border-bottom: 1px solid #e3e8e6; vertical-align: top; }
.tabela tbody tr:hover { background: #f6f8f7; }
.tabela .num { text-align: right; white-space: nowrap; }
.tabela .objeto { max-width: 34ch; }
.tabela .col-vig { min-width: 180px; }
.tabela .col-vig small { display: block; margin-top: .35rem; }
.tabela tr.inativo td { color: var(--tinta-2); }
.negativo, .zerado { color: var(--vermelho); }
.tabela > :not(.bloco) .tabela { background: var(--papel); }
.conteudo > .tabela-rolagem { background: var(--papel); border: 1px solid var(--linha); border-radius: 10px; }

/* Situação */
.selo { display: inline-block; font-size: .75rem; font-weight: 700; padding: .15rem .55rem; border-radius: 999px; vertical-align: middle; letter-spacing: .01em; }
.selo--vigente { background: var(--verde-claro); color: var(--petroleo-escuro); }
.selo--renovar { background: var(--ambar-claro); color: #7a4f0f; }
.selo--vencido { background: var(--vermelho-claro); color: #7c241c; }
.prazo { font-size: .875rem; font-weight: 600; margin-left: auto; }
.prazo--renovar { color: #8a5a12; }
.prazo--vencido { color: var(--vermelho); }
.faixa { margin: 0 0 1.25rem; padding: .9rem 1.1rem; border-radius: 10px; font-weight: 600; border-left: 5px solid; }
.faixa--renovar { background: var(--ambar-claro); border-color: var(--ambar); color: #5e3d0b; }
.faixa--vencido { background: var(--vermelho-claro); border-color: var(--vermelho); color: #6e2119; }

/* Régua de vigência: o elemento-assinatura */
.vig__trilho, .login__regua { position: relative; height: 14px; background: #e1e7e5; border-radius: 3px; overflow: visible; }
.vig--compacta .vig__trilho { height: 8px; }
.vig__percorrido { position: absolute; inset: 0 auto 0 0; background: var(--petroleo); border-radius: 3px 0 0 3px; }
.vig__janela { position: absolute; top: 0; bottom: 0; background: repeating-linear-gradient(-45deg, rgba(183,121,31,.85) 0 4px, rgba(183,121,31,.35) 4px 8px); border-radius: 0 3px 3px 0; }
.vig--vencido .vig__percorrido { background: #7c8a86; }
.vig--vencido .vig__janela { background: repeating-linear-gradient(-45deg, rgba(163,57,47,.85) 0 4px, rgba(163,57,47,.35) 4px 8px); }
.vig__hoje { position: absolute; top: -5px; bottom: -5px; width: 3px; margin-left: -1.5px; background: var(--tinta); border-radius: 2px; }
.vig--compacta .vig__hoje { top: -3px; bottom: -3px; }
.vig__datas { display: flex; justify-content: space-between; font-size: .8125rem; color: var(--tinta-2); margin-top: .4rem; }

/* Painel */
.fila { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.fila li + li { border-top: 1px solid #e3e8e6; }
.fila__item { display: block; padding: 1rem .25rem; color: inherit; text-decoration: none; }
.fila__item:hover .fila__topo strong { text-decoration: underline; }
.fila__topo { display: flex; align-items: center; gap: .6rem; flex-wrap: wrap; }
.fila__topo strong { font-size: 1.0625rem; }
.fila__objeto { margin: .25rem 0 .75rem; color: var(--tinta-2); }
.fila__meta { margin: .6rem 0 0; font-size: .875rem; color: var(--tinta-2); }

.numeros { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1px; background: var(--linha); border: 1px solid var(--linha); border-radius: 10px; overflow: hidden; margin-bottom: 1.25rem; }
.numeros > div { background: var(--papel); padding: 1rem 1.25rem; display: flex; flex-direction: column; gap: .2rem; }
.numeros span { font-size: .875rem; color: var(--tinta-2); }
.numeros strong { font-size: 1.375rem; font-weight: 700; }
.medidor { height: 6px; background: #e1e7e5; border-radius: 3px; margin-top: .4rem; overflow: hidden; }
.medidor span { display: block; height: 100%; background: var(--petroleo); }

.barras { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .5rem; }
.barras li { display: grid; grid-template-columns: 80px 1fr 130px; align-items: center; gap: .75rem; font-size: .9375rem; }
.barras__mes { color: var(--tinta-2); }
.barras__trilho { height: 12px; background: #eef2f1; border-radius: 3px; overflow: hidden; }
.barras__trilho span { display: block; height: 100%; background: var(--petroleo); border-radius: 3px; }
.barras__valor { text-align: right; }

.detalhes dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 1rem 1.5rem; margin: 0; }
.detalhes dt { font-size: .8125rem; color: var(--tinta-2); }
.detalhes dd { margin: .1rem 0 0; font-weight: 600; }
.detalhes dd small { display: block; font-weight: 400; }

/* Login */
.login { min-height: 100vh; display: grid; grid-template-columns: 1.2fr 1fr; }
.login__intro { background: var(--petroleo-escuro); color: #e5eeeb; padding: clamp(2rem, 7vw, 6rem); display: flex; flex-direction: column; justify-content: center; gap: 1.25rem; }
.login__intro h1 { color: #fff; font-size: clamp(2rem, 4vw, 3rem); max-width: 16ch; }
.login__intro p { max-width: 46ch; color: #b9cec8; font-size: 1.0625rem; margin: 0; }
.login__regua { margin-top: 2.5rem; background: rgba(255,255,255,.12); height: 18px; max-width: 520px; }
.login__regua .vig__percorrido { background: #6fb3a5; }
.login__regua .vig__hoje { background: #fff; }
.login__legenda { display: flex; justify-content: space-between; max-width: 520px; font-size: .8125rem; color: #8fb0a8; }
.login__form { align-self: center; justify-self: center; width: min(380px, 100% - 2rem); display: flex; flex-direction: column; gap: 1rem; padding: 2rem 0; }
.login__form h2 { font-size: 1.5rem; margin: 0 0 .5rem; }

@media (max-width: 820px) {
  .app { grid-template-columns: 1fr; }
  .lateral { position: static; height: auto; padding: 1rem; gap: 1rem; }
  .lateral nav { flex-direction: row; flex-wrap: wrap; }
  .quem { flex-direction: row; justify-content: space-between; }
  .conteudo { padding: 1.5rem 1rem 3rem; }
  .bloco { padding: 1rem; }
  .login { grid-template-columns: 1fr; }
  .login__intro { padding: 2rem 1rem; }
  .barras li { grid-template-columns: 64px 1fr 110px; }
  h1 { font-size: 1.5rem; }
}
@media (prefers-reduced-motion: reduce) { * { transition: none !important; animation: none !important; } }
```


#### `frontend/src/formato.ts`

```ts
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const moeda = (v: number | null | undefined) => brl.format(Number(v ?? 0));

export const data = (iso: string) => { const [a, m, d] = iso.split('-'); return `${d}/${m}/${a}`; };

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mes = (aaaamm: string) => { const [a, m] = aaaamm.split('-'); return `${MESES[Number(m) - 1]}/${a}`; };

export const NATUREZA = { servico: 'Serviço', material: 'Material', permanente: 'Permanente' } as const;

export const SITUACAO = { vigente: 'Vigente', renovar: 'Renovar', vencido: 'Vencido' } as const;

export function prazo(dias: number) {
  if (dias < 0) return `venceu há ${-dias} ${-dias === 1 ? 'dia' : 'dias'}`;
  if (dias === 0) return 'vence hoje';
  return `${dias} ${dias === 1 ? 'dia' : 'dias'} restantes`;
}
```


#### `frontend/src/main.tsx`

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Painel } from './pages/Painel';
import { Processos } from './pages/Processos';
import { ProcessoForm } from './pages/ProcessoForm';
import { ProcessoDetalhe } from './pages/ProcessoDetalhe';
import { Notas } from './pages/Notas';
import { Unidades } from './pages/Unidades';
import { Usuarios } from './pages/Usuarios';
import { Senha } from './pages/Senha';
import './estilo.css';

function Protegido({ children, admin = false }: { children: React.ReactNode; admin?: boolean }) {
  const { usuario, carregando } = useAuth();
  if (carregando) return <p className="carregando">Carregando…</p>;
  if (!usuario) return <Navigate to="/login" replace />;
  if (admin && usuario.perfil !== 'admin') return <Navigate to="/" replace />;
  return <>{children}</>;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Protegido><Layout /></Protegido>}>
            <Route index element={<Painel />} />
            <Route path="processos" element={<Processos />} />
            <Route path="processos/novo" element={<ProcessoForm />} />
            <Route path="processos/:id" element={<ProcessoDetalhe />} />
            <Route path="processos/:id/editar" element={<ProcessoForm />} />
            <Route path="notas" element={<Notas />} />
            <Route path="unidades" element={<Unidades />} />
            <Route path="usuarios" element={<Protegido admin><Usuarios /></Protegido>} />
            <Route path="senha" element={<Senha />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  </React.StrictMode>,
);
```


#### `frontend/src/pages/Login.tsx`

```tsx
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { Erro } from '../components/Aviso';

export function Login() {
  const { usuario, entrar } = useAuth();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  if (usuario) return <Navigate to="/" replace />;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro(null); setEnviando(true);
    try { await entrar(email, senha); } catch (err) { setErro((err as Error).message); } finally { setEnviando(false); }
  }

  return (
    <div className="login">
      <section className="login__intro">
        <h1>Acompanhamento de processos administrativos</h1>
        <p>Contratos, notas fiscais e saldos da Secretaria da Cultura em um só lugar. Os processos entram em alerta três meses antes do fim da vigência.</p>
        <div className="login__regua" aria-hidden="true">
          <span className="vig__percorrido" style={{ width: '62%' }} />
          <span className="vig__janela" style={{ left: '75%', width: '25%' }} />
          <span className="vig__hoje" style={{ left: '62%' }} />
        </div>
        <div className="login__legenda" aria-hidden="true"><span>Início da vigência</span><span>Janela de renovação</span></div>
      </section>
      <form className="login__form" onSubmit={enviar}>
        <h2>Entrar</h2>
        <label>E-mail<input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Senha<input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} required /></label>
        <Erro msg={erro} />
        <button className="btn" disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</button>
        <p className="dica">Não tem acesso? Peça a um administrador para criar seu usuário.</p>
      </form>
    </div>
  );
}
```


#### `frontend/src/pages/NotaForm.tsx`

```tsx
import { useState, type FormEvent } from 'react';
import { api, type Nota, type Natureza, type Processo } from '../api';
import { Erro } from '../components/Aviso';

const mesAtual = () => new Date().toISOString().slice(0, 7);

export function NotaForm({ processos, processoFixo, nota, aoSalvar, aoCancelar }: {
  processos?: Processo[]; processoFixo?: number; nota?: Nota; aoSalvar: () => void; aoCancelar?: () => void;
}) {
  const [f, setF] = useState({
    numero_nota: nota?.numero_nota ?? '', valor_nota: nota ? String(nota.valor_nota) : '',
    mes_competencia: nota?.mes_competencia ?? mesAtual(), mes_referencia: nota?.mes_referencia ?? mesAtual(),
    processo_id: String(nota?.processo_id ?? processoFixo ?? ''), tipo_natureza: (nota?.tipo_natureza ?? 'servico') as Natureza,
  });
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const campo = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null); setSalvando(true);
    try {
      await api(nota ? `/notas/${nota.id}` : '/notas', {
        method: nota ? 'PUT' : 'POST',
        body: { ...f, valor_nota: Number(f.valor_nota), processo_id: Number(f.processo_id) },
      });
      if (!nota) setF({ ...f, numero_nota: '', valor_nota: '' });
      aoSalvar();
    } catch (err) { setErro((err as Error).message); } finally { setSalvando(false); }
  }

  return (
    <form className="formulario formulario--linha" onSubmit={salvar}>
      <div className="grade">
        {!processoFixo && (
          <label className="largo">Processo
            <select required {...campo('processo_id')}>
              <option value="">Selecione</option>
              {processos?.map((p) => <option key={p.id} value={p.id}>{p.numero_processo} · {p.objeto.slice(0, 60)}</option>)}
            </select>
          </label>
        )}
        <label>Nº da nota fiscal<input required {...campo('numero_nota')} /></label>
        <label>Valor da nota<input required type="number" step="0.01" min="0.01" inputMode="decimal" {...campo('valor_nota')} /></label>
        <label>Mês competência<input required type="month" {...campo('mes_competencia')} /></label>
        <label>Mês referência<input required type="month" {...campo('mes_referencia')} /></label>
        <label>Natureza
          <select {...campo('tipo_natureza')}>
            <option value="servico">Serviço</option>
            <option value="material">Material</option>
            <option value="permanente">Permanente</option>
          </select>
        </label>
      </div>
      <Erro msg={erro} />
      <div className="acoes">
        <button className="btn" disabled={salvando}>{salvando ? 'Salvando…' : nota ? 'Salvar nota' : 'Lançar nota'}</button>
        {aoCancelar && <button type="button" className="btn btn--sec" onClick={aoCancelar}>Cancelar</button>}
      </div>
    </form>
  );
}
```


#### `frontend/src/pages/Notas.tsx`

```tsx
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Nota, type Processo } from '../api';
import { mes, moeda, NATUREZA } from '../formato';
import { Erro } from '../components/Aviso';
import { NotaForm } from './NotaForm';

export function Notas() {
  const [notas, setNotas] = useState<Nota[] | null>(null);
  const [processos, setProcessos] = useState<Processo[]>([]);
  const [filtroMes, setFiltroMes] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => {
    api<Nota[]>(`/notas${filtroMes ? `?mes_competencia=${filtroMes}` : ''}`).then(setNotas).catch((e) => setErro(e.message));
  }, [filtroMes]);
  useEffect(carregar, [carregar]);
  useEffect(() => { api<Processo[]>('/processos').then(setProcessos).catch(() => {}); }, []);

  const total = notas?.reduce((s, n) => s + n.valor_nota, 0) ?? 0;

  return (
    <>
      <header className="cabeca"><h1>Notas fiscais</h1></header>
      <section className="bloco">
        <h2>Lançar nota</h2>
        {processos.length === 0
          ? <p className="vazio">Cadastre um processo antes de lançar notas. <Link to="/processos/novo">Cadastrar processo</Link></p>
          : <NotaForm processos={processos} aoSalvar={carregar} />}
      </section>
      <section className="bloco">
        <div className="filtros">
          <label>Competência<input type="month" value={filtroMes} onChange={(e) => setFiltroMes(e.target.value)} /></label>
          {filtroMes && <button className="link" onClick={() => setFiltroMes('')}>Ver todos os meses</button>}
          <p className="total">Total: <strong>{moeda(total)}</strong></p>
        </div>
        <Erro msg={erro} />
        {!notas ? <p className="carregando">Carregando…</p> : notas.length === 0 ? <p className="vazio">Nenhuma nota neste filtro.</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nota</th><th>Processo</th><th>Competência</th><th>Referência</th><th>Natureza</th><th className="num">Valor</th></tr></thead>
              <tbody>
                {notas.map((n) => (
                  <tr key={n.id}>
                    <td>{n.numero_nota}</td>
                    <td><Link to={`/processos/${n.processo_id}`}>{n.numero_processo}</Link></td>
                    <td>{mes(n.mes_competencia)}</td><td>{mes(n.mes_referencia)}</td>
                    <td>{NATUREZA[n.tipo_natureza]}</td><td className="num">{moeda(n.valor_nota)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
```


#### `frontend/src/pages/Painel.tsx`

```tsx
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Painel as TPainel } from '../api';
import { mes, moeda, prazo } from '../formato';
import { Vigencia } from '../components/Vigencia';
import { Selo } from '../components/Selo';
import { Erro } from '../components/Aviso';

export function Painel() {
  const [p, setP] = useState<TPainel | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  useEffect(() => { api<TPainel>('/painel').then(setP).catch((e) => setErro(e.message)); }, []);

  if (erro) return <Erro msg={erro} />;
  if (!p) return <p className="carregando">Carregando…</p>;
  const { resumo } = p;
  const pendentes = p.renovar.length;
  const maxMes = Math.max(1, ...p.por_mes.map((m) => m.total));
  const usado = resumo.valor_total ? (resumo.total_pago / resumo.valor_total) * 100 : 0;

  return (
    <>
      <header className="cabeca">
        <h1>{pendentes === 0 ? 'Nenhum contrato precisa de renovação agora'
          : `${pendentes} ${pendentes === 1 ? 'contrato pede' : 'contratos pedem'} atenção para renovação`}</h1>
        <Link className="btn" to="/processos/novo">Cadastrar processo</Link>
      </header>

      {pendentes > 0 && (
        <section className="bloco">
          <ul className="fila">
            {p.renovar.map((x) => (
              <li key={x.id}>
                <Link to={`/processos/${x.id}`} className="fila__item">
                  <div className="fila__topo">
                    <strong>{x.numero_processo}</strong>
                    <Selo s={x.situacao} />
                    <span className={`prazo prazo--${x.situacao}`}>{prazo(x.dias_restantes)}</span>
                  </div>
                  <p className="fila__objeto">{x.objeto}</p>
                  <Vigencia inicio={x.vigencia_inicio} fim={x.vigencia_fim} situacao={x.situacao} />
                  <p className="fila__meta">Responsável: {x.responsavel} &nbsp;|&nbsp; Saldo {moeda(x.saldo)}</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="numeros">
        <div><span>Processos cadastrados</span><strong>{resumo.total}</strong><small>{resumo.vigentes} {resumo.vigentes === 1 ? 'vigente' : 'vigentes'}, {resumo.a_renovar} a renovar, {resumo.vencidos} {resumo.vencidos === 1 ? 'vencido' : 'vencidos'}</small></div>
        <div><span>Valor contratado</span><strong>{moeda(resumo.valor_total)}</strong></div>
        <div><span>Pago em notas</span><strong>{moeda(resumo.total_pago)}</strong>
          <div className="medidor" aria-label={`${usado.toFixed(1)}% executado`}><span style={{ width: `${usado}%` }} /></div></div>
        <div><span>Saldo total</span><strong>{moeda(resumo.saldo)}</strong></div>
      </section>

      <section className="bloco">
        <h2>Pagamentos por mês de competência</h2>
        {p.por_mes.length === 0 ? <p className="vazio">Nenhuma nota lançada ainda. <Link to="/notas">Lançar nota fiscal</Link></p> : (
          <ol className="barras">
            {p.por_mes.map((m) => (
              <li key={m.mes_competencia}>
                <span className="barras__mes">{mes(m.mes_competencia)}</span>
                <span className="barras__trilho"><span style={{ width: `${(m.total / maxMes) * 100}%` }} /></span>
                <span className="barras__valor">{moeda(m.total)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </>
  );
}
```


#### `frontend/src/pages/ProcessoDetalhe.tsx`

```tsx
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, type Nota, type Processo } from '../api';
import { data, mes, moeda, NATUREZA, prazo } from '../formato';
import { Vigencia } from '../components/Vigencia';
import { Selo } from '../components/Selo';
import { Erro } from '../components/Aviso';
import { NotaForm } from './NotaForm';

export function ProcessoDetalhe() {
  const { id } = useParams();
  const nav = useNavigate();
  const [p, setP] = useState<Processo | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<Nota | null>(null);

  const carregar = useCallback(() => { api<Processo>(`/processos/${id}`).then(setP).catch((e) => setErro(e.message)); }, [id]);
  useEffect(carregar, [carregar]);

  async function excluir() {
    if (!confirm('Excluir este processo e todas as suas notas fiscais?')) return;
    try { await api(`/processos/${id}`, { method: 'DELETE' }); nav('/processos'); } catch (e) { setErro((e as Error).message); }
  }
  async function excluirNota(n: Nota) {
    if (!confirm(`Excluir a nota fiscal ${n.numero_nota}?`)) return;
    try { await api(`/notas/${n.id}`, { method: 'DELETE' }); carregar(); } catch (e) { setErro((e as Error).message); }
  }

  if (!p) return erro ? <Erro msg={erro} /> : <p className="carregando">Carregando…</p>;

  const naturezas = (['servico', 'material', 'permanente'] as const).filter((k) => p[k] > 0);

  return (
    <>
      <header className="cabeca">
        <div>
          <p className="volta"><Link to="/processos">Processos</Link></p>
          <h1>{p.numero_processo} <Selo s={p.situacao} /></h1>
          <p className="sub">{p.objeto}</p>
        </div>
        <div className="acoes">
          <Link className="btn btn--sec" to={`/processos/${p.id}/editar`}>Editar</Link>
          <button className="btn btn--perigo" onClick={excluir}>Excluir</button>
        </div>
      </header>

      {p.situacao !== 'vigente' && (
        <p className={`faixa faixa--${p.situacao}`}>
          {p.situacao === 'renovar'
            ? `A vigência termina em ${data(p.vigencia_fim)} (${prazo(p.dias_restantes)}). Inicie a renovação do contrato.`
            : `A vigência terminou em ${data(p.vigencia_fim)}. Novas notas exigem contrato renovado.`}
        </p>
      )}

      <section className="bloco">
        <Vigencia inicio={p.vigencia_inicio} fim={p.vigencia_fim} situacao={p.situacao} />
      </section>

      <section className="numeros">
        <div><span>Valor do processo</span><strong>{moeda(p.valor_processo)}</strong>
          <small>Secretaria {moeda(p.valor_secretaria)}, fundo {moeda(p.valor_fundo)}</small></div>
        <div><span>Pago em {p.qtd_notas} {p.qtd_notas === 1 ? 'nota' : 'notas'}</span><strong>{moeda(p.total_pago)}</strong></div>
        <div><span>Saldo</span><strong className={p.saldo <= 0 ? 'zerado' : ''}>{moeda(p.saldo)}</strong>
          <div className="medidor"><span style={{ width: `${p.valor_processo ? (p.total_pago / p.valor_processo) * 100 : 0}%` }} /></div></div>
      </section>

      <section className="bloco detalhes">
        <dl>
          <div><dt>Responsável</dt><dd>{p.responsavel}</dd></div>
          <div><dt>Fiscal</dt><dd>{p.fiscal || 'Não informado'}</dd></div>
          <div><dt>Empenho</dt><dd>{p.empenho || 'Não informado'}</dd></div>
          <div><dt>Unidade gestora</dt><dd>{p.ug_codigo ? `${p.ug_codigo} · ${p.ug_nome}` : 'Não vinculada'}</dd></div>
          {naturezas.map((k) => (
            <div key={k}><dt>{NATUREZA[k]}</dt><dd>{moeda(p[k])} <small>saldo {moeda(p[`saldo_${k}`])}</small></dd></div>
          ))}
        </dl>
      </section>

      <section className="bloco">
        <h2>Notas fiscais</h2>
        {editando
          ? <NotaForm key={editando.id} processoFixo={p.id} nota={editando} aoSalvar={() => { setEditando(null); carregar(); }} aoCancelar={() => setEditando(null)} />
          : <NotaForm processoFixo={p.id} aoSalvar={carregar} />}
        <Erro msg={erro} />
        {p.notas!.length === 0 ? <p className="vazio">Nenhuma nota lançada neste processo.</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nota</th><th>Competência</th><th>Referência</th><th>Natureza</th><th className="num">Valor</th><th /></tr></thead>
              <tbody>
                {p.notas!.map((n) => (
                  <tr key={n.id}>
                    <td>{n.numero_nota}</td><td>{mes(n.mes_competencia)}</td><td>{mes(n.mes_referencia)}</td>
                    <td>{NATUREZA[n.tipo_natureza]}</td><td className="num">{moeda(n.valor_nota)}</td>
                    <td className="acoes-linha">
                      <button className="link" onClick={() => setEditando(n)}>Editar</button>
                      <button className="link perigo" onClick={() => excluirNota(n)}>Excluir</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
```


#### `frontend/src/pages/ProcessoForm.tsx`

```tsx
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api, type Processo, type Unidade } from '../api';
import { moeda } from '../formato';
import { Erro } from '../components/Aviso';

const VAZIO = {
  numero_processo: '', vigencia_inicio: '', vigencia_fim: '', objeto: '', responsavel: '', fiscal: '',
  valor_processo: '', valor_secretaria: '', valor_fundo: '', empenho: '', servico: '', material: '', permanente: '',
  unidade_gestora_id: '',
};
type Form = typeof VAZIO;
const num = (v: string) => Number(v || 0);

export function ProcessoForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const [f, setF] = useState<Form>(VAZIO);
  const [ugs, setUgs] = useState<Unidade[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    api<Unidade[]>('/unidades').then(setUgs).catch(() => {});
    if (id) api<Processo>(`/processos/${id}`).then((p) => {
      const g: Record<string, string> = {};
      for (const k of Object.keys(VAZIO)) g[k] = (p as any)[k] == null ? '' : String((p as any)[k]);
      setF(g as Form);
    }).catch((e) => setErro(e.message));
  }, [id]);

  const campo = (k: keyof Form) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const fontes = num(f.valor_secretaria) + num(f.valor_fundo);
  const naturezas = num(f.servico) + num(f.material) + num(f.permanente);
  const valor = num(f.valor_processo);

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null); setSalvando(true);
    const corpo = {
      ...f, fiscal: f.fiscal || null, empenho: f.empenho || null,
      valor_processo: valor, valor_secretaria: num(f.valor_secretaria), valor_fundo: num(f.valor_fundo),
      servico: num(f.servico), material: num(f.material), permanente: num(f.permanente),
      unidade_gestora_id: f.unidade_gestora_id ? Number(f.unidade_gestora_id) : null,
    };
    try {
      const r = await api<{ id: number }>(id ? `/processos/${id}` : '/processos', { method: id ? 'PUT' : 'POST', body: corpo });
      nav(`/processos/${r.id}`);
    } catch (err) { setErro((err as Error).message); setSalvando(false); }
  }

  const din = { type: 'number', step: '0.01', min: '0', inputMode: 'decimal' as const };

  return (
    <>
      <header className="cabeca"><h1>{id ? 'Editar processo' : 'Cadastrar processo'}</h1></header>
      <form className="formulario" onSubmit={salvar}>
        <fieldset>
          <legend>Identificação</legend>
          <div className="grade">
            <label>Número do processo<input required {...campo('numero_processo')} placeholder="2026/0001-CULT" /></label>
            <label>Empenho<input {...campo('empenho')} placeholder="2026NE000001" /></label>
            <label>Início da vigência<input type="date" required {...campo('vigencia_inicio')} /></label>
            <label>Fim da vigência<input type="date" required {...campo('vigencia_fim')} /></label>
            <label className="largo">Objeto<textarea required rows={2} {...campo('objeto')} /></label>
            <label>Responsável<input required {...campo('responsavel')} /></label>
            <label>Fiscal<input {...campo('fiscal')} /></label>
            <label className="largo">Unidade gestora
              <select {...campo('unidade_gestora_id')}>
                <option value="">Sem unidade gestora</option>
                {ugs.map((u) => <option key={u.id} value={u.id}>{u.codigo} · {u.nome}</option>)}
              </select>
            </label>
          </div>
        </fieldset>

        <fieldset>
          <legend>Valores e fontes</legend>
          <div className="grade">
            <label>Valor do processo<input required {...din} {...campo('valor_processo')} /></label>
            <label>Valor da secretaria<input {...din} {...campo('valor_secretaria')} /></label>
            <label>Valor do fundo<input {...din} {...campo('valor_fundo')} /></label>
          </div>
          <p className={`conferencia ${fontes > valor ? 'conferencia--erro' : ''}`}>
            Secretaria + fundo: {moeda(fontes)} de {moeda(valor)}
          </p>
        </fieldset>

        <fieldset>
          <legend>Natureza da despesa</legend>
          <div className="grade">
            <label>Serviço<input {...din} {...campo('servico')} /></label>
            <label>Material<input {...din} {...campo('material')} /></label>
            <label>Permanente<input {...din} {...campo('permanente')} /></label>
          </div>
          <p className={`conferencia ${naturezas > valor ? 'conferencia--erro' : ''}`}>
            Distribuído por natureza: {moeda(naturezas)} de {moeda(valor)}
          </p>
        </fieldset>

        <Erro msg={erro} />
        <div className="acoes">
          <button className="btn" disabled={salvando}>{salvando ? 'Salvando…' : id ? 'Salvar alterações' : 'Cadastrar processo'}</button>
          <Link className="btn btn--sec" to={id ? `/processos/${id}` : '/processos'}>Cancelar</Link>
        </div>
      </form>
    </>
  );
}
```


#### `frontend/src/pages/Processos.tsx`

```tsx
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Processo, type Situacao } from '../api';
import { data, moeda, prazo } from '../formato';
import { Vigencia } from '../components/Vigencia';
import { Selo } from '../components/Selo';
import { Erro } from '../components/Aviso';

export function Processos() {
  const [lista, setLista] = useState<Processo[] | null>(null);
  const [busca, setBusca] = useState('');
  const [situacao, setSituacao] = useState<'' | Situacao>('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const q = new URLSearchParams();
    if (busca) q.set('busca', busca);
    if (situacao) q.set('situacao', situacao);
    const t = setTimeout(() => api<Processo[]>(`/processos?${q}`).then(setLista).catch((e) => setErro(e.message)), 200);
    return () => clearTimeout(t);
  }, [busca, situacao]);

  return (
    <>
      <header className="cabeca">
        <h1>Processos</h1>
        <Link className="btn" to="/processos/novo">Cadastrar processo</Link>
      </header>
      <div className="filtros">
        <input type="search" placeholder="Buscar por número, objeto ou responsável" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar processos" />
        <select value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao | '')} aria-label="Situação">
          <option value="">Todas as situações</option>
          <option value="vigente">Vigentes</option>
          <option value="renovar">A renovar (até 3 meses)</option>
          <option value="vencido">Vencidos</option>
        </select>
      </div>
      <Erro msg={erro} />
      {!lista ? <p className="carregando">Carregando…</p> : lista.length === 0 ? (
        <p className="vazio">Nenhum processo encontrado. <Link to="/processos/novo">Cadastrar o primeiro processo</Link></p>
      ) : (
        <div className="tabela-rolagem">
          <table className="tabela">
            <thead><tr><th>Processo</th><th>Objeto</th><th>Vigência</th><th className="num">Valor</th><th className="num">Saldo</th><th>Situação</th></tr></thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/processos/${p.id}`}><strong>{p.numero_processo}</strong></Link><br /><small>{p.responsavel}</small></td>
                  <td className="objeto">{p.objeto}</td>
                  <td className="col-vig"><Vigencia inicio={p.vigencia_inicio} fim={p.vigencia_fim} situacao={p.situacao} compacta />
                    <small>até {data(p.vigencia_fim)}, {prazo(p.dias_restantes)}</small></td>
                  <td className="num">{moeda(p.valor_processo)}</td>
                  <td className="num">{moeda(p.saldo)}</td>
                  <td><Selo s={p.situacao} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
```


#### `frontend/src/pages/Senha.tsx`

```tsx
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { Erro, Ok } from '../components/Aviso';

export function Senha() {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null); setOk(null);
    try { await api('/auth/senha', { method: 'POST', body: { atual, nova } }); setOk('Senha alterada.'); setAtual(''); setNova(''); }
    catch (err) { setErro((err as Error).message); }
  }

  return (
    <>
      <header className="cabeca"><h1>Minha senha</h1></header>
      <form className="formulario estreito" onSubmit={salvar}>
        <label>Senha atual<input type="password" required autoComplete="current-password" value={atual} onChange={(e) => setAtual(e.target.value)} /></label>
        <label>Nova senha<input type="password" required minLength={6} autoComplete="new-password" value={nova} onChange={(e) => setNova(e.target.value)} /></label>
        <Erro msg={erro} /><Ok msg={ok} />
        <div className="acoes"><button className="btn">Alterar senha</button></div>
      </form>
    </>
  );
}
```


#### `frontend/src/pages/Unidades.tsx`

```tsx
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Unidade } from '../api';
import { moeda } from '../formato';
import { Erro } from '../components/Aviso';

const VAZIO = { codigo: '', nome: '', valor: '' };

export function Unidades() {
  const [lista, setLista] = useState<Unidade[] | null>(null);
  const [f, setF] = useState(VAZIO);
  const [editId, setEditId] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(() => { api<Unidade[]>('/unidades').then(setLista).catch((e) => setErro(e.message)); }, []);
  useEffect(carregar, [carregar]);

  async function salvar(e: FormEvent) {
    e.preventDefault(); setErro(null);
    try {
      await api(editId ? `/unidades/${editId}` : '/unidades', { method: editId ? 'PUT' : 'POST', body: { ...f, valor: Number(f.valor || 0) } });
      setF(VAZIO); setEditId(null); carregar();
    } catch (err) { setErro((err as Error).message); }
  }
  async function excluir(u: Unidade) {
    if (!confirm(`Excluir a unidade gestora ${u.codigo}? Os processos vinculados ficarão sem UG.`)) return;
    try { await api(`/unidades/${u.id}`, { method: 'DELETE' }); carregar(); } catch (err) { setErro((err as Error).message); }
  }
  const campo = (k: keyof typeof VAZIO) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  return (
    <>
      <header className="cabeca"><h1>Unidades gestoras</h1></header>
      <section className="bloco">
        <h2>{editId ? 'Editar unidade gestora' : 'Nova unidade gestora'}</h2>
        <form className="formulario formulario--linha" onSubmit={salvar}>
          <div className="grade">
            <label>Código da UG<input required {...campo('codigo')} placeholder="170101" /></label>
            <label className="largo">Nome da UG<input required {...campo('nome')} /></label>
            <label>Valor<input required type="number" min="0" step="0.01" inputMode="decimal" {...campo('valor')} /></label>
          </div>
          <Erro msg={erro} />
          <div className="acoes">
            <button className="btn">{editId ? 'Salvar alterações' : 'Cadastrar unidade'}</button>
            {editId && <button type="button" className="btn btn--sec" onClick={() => { setEditId(null); setF(VAZIO); }}>Cancelar</button>}
          </div>
        </form>
      </section>
      <section className="bloco">
        {!lista ? <p className="carregando">Carregando…</p> : lista.length === 0 ? <p className="vazio">Nenhuma unidade gestora cadastrada.</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Código</th><th>Nome</th><th className="num">Valor</th><th className="num">Comprometido</th><th className="num">Disponível</th><th /></tr></thead>
              <tbody>
                {lista.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.codigo}</strong></td>
                    <td>{u.nome}<br /><small>{u.qtd_processos} {u.qtd_processos === 1 ? 'processo' : 'processos'}</small></td>
                    <td className="num">{moeda(u.valor)}</td>
                    <td className="num">{moeda(u.comprometido)}</td>
                    <td className={`num ${(u.disponivel ?? 0) < 0 ? 'negativo' : ''}`}>{moeda(u.disponivel)}</td>
                    <td className="acoes-linha">
                      <button className="link" onClick={() => { setEditId(u.id); setF({ codigo: u.codigo, nome: u.nome, valor: String(u.valor) }); }}>Editar</button>
                      <button className="link perigo" onClick={() => excluir(u)}>Excluir</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
```


#### `frontend/src/pages/Usuarios.tsx`

```tsx
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Usuario } from '../api';
import { useAuth } from '../auth';
import { Erro, Ok } from '../components/Aviso';

const VAZIO = { nome: '', email: '', senha: '', perfil: 'usuario' };

export function Usuarios() {
  const { usuario: eu } = useAuth();
  const [lista, setLista] = useState<Usuario[] | null>(null);
  const [f, setF] = useState(VAZIO);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const carregar = useCallback(() => { api<Usuario[]>('/auth/usuarios').then(setLista).catch((e) => setErro(e.message)); }, []);
  useEffect(carregar, [carregar]);
  const campo = (k: keyof typeof VAZIO) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });

  async function criar(e: FormEvent) {
    e.preventDefault(); setErro(null); setOk(null);
    try { const u = await api<Usuario>('/auth/usuarios', { method: 'POST', body: f }); setOk(`Usuário ${u.email} criado.`); setF(VAZIO); carregar(); }
    catch (err) { setErro((err as Error).message); }
  }
  async function alternar(u: Usuario) {
    setErro(null);
    try { await api(`/auth/usuarios/${u.id}`, { method: 'PATCH', body: { ativo: !u.ativo } }); carregar(); }
    catch (err) { setErro((err as Error).message); }
  }

  return (
    <>
      <header className="cabeca"><h1>Usuários</h1></header>
      <section className="bloco">
        <h2>Criar usuário</h2>
        <form className="formulario formulario--linha" onSubmit={criar}>
          <div className="grade">
            <label>Nome<input required minLength={3} {...campo('nome')} /></label>
            <label>E-mail<input required type="email" {...campo('email')} /></label>
            <label>Senha inicial<input required type="password" minLength={6} autoComplete="new-password" {...campo('senha')} /></label>
            <label>Perfil
              <select {...campo('perfil')}><option value="usuario">Usuário</option><option value="admin">Administrador</option></select>
            </label>
          </div>
          <Erro msg={erro} /><Ok msg={ok} />
          <div className="acoes"><button className="btn">Criar usuário</button></div>
        </form>
      </section>
      <section className="bloco">
        {!lista ? <p className="carregando">Carregando…</p> : (
          <div className="tabela-rolagem">
            <table className="tabela">
              <thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th><th>Acesso</th><th /></tr></thead>
              <tbody>
                {lista.map((u) => (
                  <tr key={u.id} className={u.ativo ? '' : 'inativo'}>
                    <td>{u.nome}</td><td>{u.email}</td>
                    <td>{u.perfil === 'admin' ? 'Administrador' : 'Usuário'}</td>
                    <td>{u.ativo ? 'Ativo' : 'Desativado'}</td>
                    <td className="acoes-linha">{u.id !== eu?.id &&
                      <button className={`link ${u.ativo ? 'perigo' : ''}`} onClick={() => alternar(u)}>{u.ativo ? 'Desativar' : 'Reativar'}</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
```


#### `frontend/src/vite-env.d.ts`

```ts
/// <reference types="vite/client" />
```


#### `frontend/tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    "isolatedModules": true
  },
  "include": ["src"]
}
```


#### `frontend/vite.config.ts`

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3333' } },
});
```
