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
