# Acompanhamento de Processos Administrativos — Secretaria da Cultura

Sistema para acompanhar processos/contratos, lançar notas fiscais que abatem o saldo e
alertar **3 meses antes do fim da vigência** para que o gestor faça a renovação.

**Stack:** TypeScript em tudo — API Node/Express + PostgreSQL (`backend/`) e React + Vite (`frontend/`).

## Programa para Windows (sem instalar nada)

`SGP-Cultura.exe` é um arquivo único que já traz as telas, o servidor e o banco de dados (SQLite, que já vem dentro do Node).
Dois cliques e o navegador abre em http://localhost:3333. Os dados ficam no arquivo `dados\banco.db`, criado ao lado do programa;
para fazer cópia de segurança, feche o sistema e copie essa pasta. Um segundo clique com o sistema já aberto só abre o navegador.

Para gerar o executável (precisa de Node 22 e internet, para baixar o `node.exe` da mesma versão):

```bash
npm run install:all
npm run empacotar            # gera distribuicao/SGP-Cultura.exe
```

Sem `DATABASE_URL`, o sistema usa o banco embutido (SQLite, `backend/src/db/schema-sqlite.sql`) também no desenvolvimento,
no arquivo `backend/dados/banco.db` (precisa de Node 22.13 ou mais novo).
Com `DATABASE_URL`, usa o PostgreSQL indicado (`schema.sql`), como antes.

O PGlite, usado antes como banco embutido, falhava no Windows ("PGlite is closed") e foi retirado.
O arquivo antigo `dados\banco.tar.gz` não é lido nem apagado; a versão nova começa com a carga da planilha.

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
| `processos` | número do processo, vigência (início/fim), objeto, responsável, fiscal, gestor e fiscal (usuários), valor do processo, empenho, serviço, material, permanente, status, arquivamento |
| `processo_ugs` | unidades gestoras que pagam o processo e o valor que cabe a cada uma |
| `notas_fiscais` | nº nota fiscal, valor nota, mês competência, mês referência, processo, tipo de natureza, unidade gestora que paga, quem lançou |
| `unidades_gestoras` | unidade gestora (código), nome UG, valor, faz pagamento de processos |
| `andamentos` | andamento do processo: registros automáticos e anotações |
| `usuarios` | nome, e-mail, senha (bcrypt), perfil (administrador/gestor/fiscal), ativo, preferências de aparência |
| `configuracoes` | configurações gerais do administrador (textos, fonte, ordem das seções) |

A view `vw_processos` calcula total pago, saldo geral, saldo por natureza e por unidade gestora, dias restantes e a situação:
`vigente`, `renovar` (fim da vigência em até 3 meses), `vencido` ou `arquivado` (status concluído ou cancelado).

## Carga de processos

- Na primeira vez que o sistema inicia, a planilha `CadastroProcessos.xlsx` (processos, notas fiscais e unidades gestoras, convertida em `backend/src/db/carga-planilha.json`) é gravada automaticamente, só uma vez por banco.
- Essa carga grava tudo, mesmo o que fere as regras, e anota em cada processo, nota e unidade as **pendências** (o que está errado ou faltando). Elas aparecem em destaque nas telas, há o filtro "Só com pendências" em Processos, e somem quando o registro é salvo pelo formulário.
- As notas da planilha não têm ano: ele é deduzido do número da nota (2024…, 2025…, 2026…) ou, sem isso, maio a dezembro = 2025 e janeiro a abril = 2026. Cada nota fica com essa pendência para conferência.
- Depois disso, o administrador pode importar novas planilhas CSV pelo botão **Importar planilha**, em Processos; um processo que já existe (mesmo número) é atualizado.
- Colunas aceitas: numeroProcesso, vigencia (data final), objeto, responsavel, fiscal, valorProcesso, valor_secretaria, valor_fundo, empenho, servico, material, permanente. Os valores podem vir como "R$ 1.234,56" e as datas como dd/mm/aaaa.

## Perfis e acesso aos processos

| Perfil | O que pode fazer |
|---|---|
| **Administrador** | Tudo, em todos os processos: usuários, unidades gestoras, configurações, importação e exclusões. |
| **Gestor** | Cadastra processos (fica como gestor deles) e, nos processos em que é gestor, edita os dados, escolhe o fiscal, lança notas, registra o andamento e arquiva/desarquiva. |
| **Fiscal** | Só nos processos em que é fiscal: lança e corrige notas, vê saldos (geral, por natureza e por UG) e o andamento, e registra observações. Não cadastra nem edita processos. |

Cada um só vê, no painel, em Processos e em Notas, os processos em que é gestor ou fiscal. Uma pessoa pode ser gestora de um processo e fiscal de outro.
Processos da planilha são ligados sozinhos ao usuário cujo nome é igual ao do responsável (gestor) ou do fiscal.

## Unidades gestoras que pagam cada processo

Nem toda unidade gestora paga processos: em **Unidades gestoras**, o administrador marca ou desmarca "Faz pagamento de processos".
No cadastro do processo, o gestor marca quais UGs pagam aquele processo e quanto cabe a cada uma (com uma só UG, ela fica com o valor todo).
Cada nota fiscal só pode ser lançada para uma UG do processo e abate do saldo dela. Uma UG que já pagou notas não pode ser retirada do processo nem ficar abaixo do que pagou.
Processos antigos ganharam as UGs pela divisão Secretaria (770100) / Fundo (207200) da planilha; os que não tinham essa divisão ficam sem UG até o gestor escolher em Editar.

## Status e arquivamento

O gestor ou o administrador define o status do processo: **Em andamento**, **Em renovação**, **Concluído** ou **Cancelado** (o cancelamento exige motivo).
Concluído e cancelado arquivam o processo: ele sai das listas e do painel, não aceita notas nem edições e fica em Processos › Arquivados. Voltar para em andamento ou em renovação desarquiva.
Cada processo tem um **andamento**: cadastro, alterações, notas e arquivamento entram sozinhos, e quem acompanha pode registrar anotações.

## Regras de negócio

- Nota fiscal não pode exceder o saldo do processo nem o saldo da natureza (quando a natureza tem valor distribuído).
- Secretaria + fundo e serviço + material + permanente não podem passar do valor do processo.
- O valor do processo não pode ser reduzido abaixo do total já pago.
- O login usa JWT (8 h); perfil e acesso são conferidos no banco a cada requisição, então uma mudança feita pelo administrador vale na hora.

## Perfis e personalização

| Quem | O que pode fazer |
|---|---|
| **Administrador (gerente)** | Tudo o que gestor e fiscal fazem, em todos os processos, e ainda: criar usuários; corrigir nome, e-mail, perfil e acesso de qualquer um; redefinir a senha de qualquer usuário; cadastrar unidades gestoras; importar planilhas; excluir processos, notas e unidades gestoras; em **Configurações**, mudar os textos do sistema e do login, a fonte, o tamanho do texto, o peso e a caixa dos títulos, e a ordem (e visibilidade) das seções do painel e da página do processo. Vale para todos. |
| **Gestor e fiscal** | O que o perfil permite nos processos que acompanham (veja "Perfis e acesso aos processos"); em **Minha conta**, escolher o tema (claro, escuro ou do sistema) e as cores do layout (principal, barra lateral e fundo), que valem só para ele, e trocar a própria senha. |

As cores escolhidas são ajustadas automaticamente para manter o texto legível (contraste mínimo de 4,5:1).

## API (prefixo `/api`, exige `Authorization: Bearer <token>` exceto login)

| Método | Rota | |
|---|---|---|
| POST | `/auth/login` | entrar |
| GET | `/auth/me` | usuário atual |
| GET/POST | `/auth/usuarios` | listar / criar usuário (admin) |
| GET | `/auth/pessoas` | usuários ativos para escolher gestor e fiscal (admin e gestor) |
| POST | `/auth/senha` | trocar a própria senha |
| PUT | `/auth/preferencias` | tema e cores do próprio usuário |
| PUT | `/auth/usuarios/:id` | corrigir nome, e-mail, perfil e acesso (admin) |
| POST | `/auth/usuarios/:id/senha` | redefinir a senha de um usuário (admin) |
| GET | `/config` | textos, fonte e ordem das seções (público) |
| PUT/DELETE | `/config` | salvar / restaurar padrão (admin) |
| GET/POST | `/processos` | listar (`?busca=&situacao=&status=&pendencias=`) / criar (admin e gestor) |
| GET/PUT/DELETE | `/processos/:id` | detalhe com notas, UGs e andamento / editar (admin e gestor) / excluir (admin) |
| PUT | `/processos/:id/status` | mudar o status; concluído e cancelado arquivam (admin e gestor) |
| POST | `/processos/:id/andamentos` | registrar andamento |
| POST | `/processos/importar` | importar planilha CSV (admin) |
| GET/POST | `/notas` | listar (`?processo_id=&mes_competencia=&unidade=`) / lançar |
| PUT/DELETE | `/notas/:id` | editar / excluir |
| GET/POST | `/unidades` · PUT/DELETE `/unidades/:id` | unidades gestoras (alterações só admin) |
| GET | `/painel` | resumo, saldo por UG, processos a renovar e pagamentos por mês (só os processos que o usuário acompanha) |
