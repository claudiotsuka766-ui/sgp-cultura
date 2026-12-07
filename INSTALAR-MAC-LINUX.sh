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
