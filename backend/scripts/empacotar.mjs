// Gera o programa único "SGP-Cultura.exe" (Windows), com telas e banco de dados embutidos.
// Uso: npm run empacotar            -> Windows (padrão)
//      npm run empacotar -- linux   -> Linux (usado para testar aqui)
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync, createWriteStream } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { readFile } from 'node:fs/promises';

const alvo = process.argv[2] ?? 'windows';
const backend = join(dirname(fileURLToPath(import.meta.url)), '..');
const raiz = join(backend, '..');
const saida = join(raiz, 'distribuicao');
const obra = join(saida, 'obra');
const run = (cmd, args, cwd = raiz) => execFileSync(cmd, args, { cwd, stdio: 'inherit' });

rmSync(obra, { recursive: true, force: true });
mkdirSync(obra, { recursive: true });

console.log('1/4 Compilando as telas…');
run('npm', ['--prefix', 'frontend', 'run', 'build']);

console.log('2/4 Juntando o servidor num arquivo só…');
await build({
  entryPoints: [join(backend, 'src/index.ts')],
  bundle: true, platform: 'node', target: 'node22', format: 'cjs',
  outfile: join(obra, 'sgp.cjs'),
  external: ['pg-native'],
  // o pacote do banco usa import.meta.url e import() dinâmico, que não existem num executável CommonJS
  define: { 'import.meta.url': '__sgpUrl' },
  banner: { js: "const __sgpUrl = require('node:url').pathToFileURL(__filename).href;\nconst __sgpImport = async (m) => require(m);" },
  plugins: [{
    name: 'pglite-sem-import-dinamico',
    setup(b) {
      b.onLoad({ filter: /@electric-sql[\\/]pglite[\\/]dist[\\/].*\.js$/ }, async (a) => ({
        contents: (await readFile(a.path, 'utf8')).replace(/\bimport\((?=["'](?!\.))/g, '__sgpImport('), loader: 'js',
      }));
    },
  }],
  logLevel: 'warning',
});

console.log('3/4 Preparando os recursos embutidos…');
const pglite = join(backend, 'node_modules/@electric-sql/pglite/dist');
const assets = {
  'schema.sql': join(backend, 'src/db/schema.sql'),
  'carga-planilha.json': join(backend, 'src/db/carga-planilha.json'),
  'pglite.wasm': join(pglite, 'pglite.wasm'),
  'pglite.data': join(pglite, 'pglite.data'),
};
const telas = join(raiz, 'frontend/dist');
const andar = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? andar(join(d, f)) : [join(d, f)]));
for (const f of andar(telas)) assets[`web/${relative(telas, f).split('\\').join('/')}`] = f;
writeFileSync(join(obra, 'sea-config.json'), JSON.stringify({
  main: join(obra, 'sgp.cjs'), output: join(obra, 'sgp.blob'),
  disableExperimentalSEAWarning: true, useCodeCache: false, assets,
}, null, 1));
run(process.execPath, ['--experimental-sea-config', join(obra, 'sea-config.json')]);

console.log('4/4 Montando o executável…');
// O executável precisa ser exatamente da mesma versão do Node que gerou o blob.
let base;
if (alvo === 'windows') {
  base = join(saida, `node-${process.version}-win-x64.exe`);
  if (!existsSync(base)) {
    const url = `https://nodejs.org/dist/${process.version}/win-x64/node.exe`;
    console.log(`   baixando ${url}`);
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Falha ao baixar o Node para Windows (${r.status}).`);
    await pipeline(r.body, createWriteStream(base));
  }
} else base = process.execPath;

const exe = join(saida, alvo === 'windows' ? 'SGP-Cultura.exe' : 'sgp-cultura');
copyFileSync(base, exe);
run(process.execPath, [join(backend, 'node_modules/postject/dist/cli.js'), exe, 'NODE_SEA_BLOB', join(obra, 'sgp.blob'),
  '--sentinel-fuse', 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2', '--overwrite']);
rmSync(obra, { recursive: true, force: true });
console.log(`Pronto: ${exe} (${(statSync(exe).size / 1048576).toFixed(0)} MB)`);
