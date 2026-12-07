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
import { config } from './routes/config.js';

const app = express();
app.use(cors());
app.use(express.json());

app.use('/api/auth', auth);
app.use('/api/processos', autenticar, processos);
app.use('/api/notas', autenticar, notas);
app.use('/api/unidades', autenticar, unidades);
app.use('/api/painel', autenticar, painel);
app.use('/api/config', config);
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
