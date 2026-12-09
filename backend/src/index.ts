import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { exec } from 'node:child_process';
import { createServer } from 'node:http';
import { migrate } from './db/migrate.js';
import { autenticar } from './middleware/auth.js';
import { tratarErros } from './middleware/erros.js';
import { auth } from './routes/auth.js';
import { processos } from './routes/processos.js';
import { notas } from './routes/notas.js';
import { unidades } from './routes/unidades.js';
import { painel } from './routes/painel.js';
import { config } from './routes/config.js';
import { lerTela, noExecutavel, pastaTelas, registrarErro } from './recursos.js';

const app = express();
app.use(cors());
app.use(express.json());

// A API só responde depois que o banco estiver pronto
let liberar!: () => void;
let falhaInicio: string | null = null;
const pronto = new Promise<void>((r) => { liberar = r; });
app.use('/api', (_req, res, next) => {
  if (falhaInicio) return res.status(503).json({ erro: `O banco de dados não iniciou: ${falhaInicio}` });
  pronto.then(() => (falhaInicio ? res.status(503).json({ erro: `O banco de dados não iniciou: ${falhaInicio}` }) : next()));
});

app.use('/api/auth', auth);
app.use('/api/processos', autenticar, processos);
app.use('/api/notas', autenticar, notas);
app.use('/api/unidades', autenticar, unidades);
app.use('/api/painel', autenticar, painel);
app.use('/api/config', config);
app.use('/api', (_req, res) => { res.status(404).json({ erro: 'Rota não encontrada.' }); });

// Telas compiladas: de dentro do executável ou da pasta frontend/dist
if (noExecutavel) {
  app.get(/^(?!\/api).*/, (req, res) => {
    const arq = lerTela(req.path) ? req.path : '/index.html';
    res.type(extname(arq) || 'html').send(lerTela(arq));
  });
} else if (pastaTelas && existsSync(pastaTelas)) {
  const telas = pastaTelas;
  app.use(express.static(telas));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(join(telas, 'index.html')));
}

app.use(tratarErros);

const porta = Number(process.env.PORT ?? 3333);
const endereco = `http://localhost:${porta}`;

/** No programa único, abre o navegador sozinho (no Windows, com o comando "start"). */
function abrirNavegador() {
  if (!noExecutavel || process.env.SGP_NAO_ABRIR) return;
  const cmd = process.platform === 'win32' ? `start "" "${endereco}"` : process.platform === 'darwin' ? `open ${endereco}` : `xdg-open ${endereco}`;
  exec(cmd, () => {});
}

// Primeiro ocupa a porta: se o sistema já estiver aberto, só abre o navegador e sai, sem tocar no banco.
const servidor = createServer(app);
servidor.on('error', (e: NodeJS.ErrnoException) => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log(`O sistema já está aberto em ${endereco}.`);
  abrirNavegador();
  setTimeout(() => process.exit(0), 3000);
});
servidor.listen(porta, () => {
  if (noExecutavel) console.log('SGP Cultura: preparando o banco de dados, aguarde…');
  migrate()
    .then(() => {
      liberar();
      console.log(`Sistema aberto em ${endereco}`);
      if (noExecutavel) console.log('Mantenha esta janela aberta enquanto usa o sistema. Para encerrar, feche-a.');
      abrirNavegador();
    })
    .catch((e) => {
      console.error('Não foi possível iniciar o sistema:');
      registrarErro(e);
      if (!noExecutavel) process.exit(1);
      // No programa único, fica aberto para mostrar o motivo no navegador e na janela.
      falhaInicio = e?.message ?? String(e);
      liberar();
      abrirNavegador();
    });
});
