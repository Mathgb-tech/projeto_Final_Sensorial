import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [mode, ...extra] = process.argv.slice(2);
const serve = mode === '--serve';
const args = [serve ? 'serve' : 'build'];
if (!serve) {
  const configuredUrl = process.env.API_BASE_URL?.trim();
  const api = URL.parse(configuredUrl ?? '');
  if (api?.protocol !== 'https:' || api.username || api.password || api.search || api.hash
      || api.pathname !== '/' || ![api.origin, api.origin + '/'].includes(configuredUrl)) {
    console.error('Defina API_BASE_URL com a origem HTTPS da API, sem o caminho /api.');
    process.exit(1);
  }
  args.push('--configuration=production', '--define', 'SENSORIAL_API_URL=' + JSON.stringify(api.origin + '/api'));
}

args.push('--define', 'SENSORIAL_MAPTILER_API_KEY=' + JSON.stringify(process.env.MAPTILER_API_KEY?.trim() ?? ''));
if (serve) args.push(...extra);

const angularCli = fileURLToPath(new URL('../node_modules/@angular/cli/bin/ng.js', import.meta.url));
const result = spawnSync(process.execPath, [angularCli, ...args], { stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
