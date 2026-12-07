import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const configuredUrl = process.env.API_BASE_URL?.trim();
const api = URL.parse(configuredUrl ?? '');

if (api?.protocol !== 'https:' || api.username || api.password || api.search || api.hash
    || api.pathname !== '/' || ![api.origin, api.origin + '/'].includes(configuredUrl)) {
  console.error('Defina API_BASE_URL com a origem HTTPS da API, sem o caminho /api.');
  process.exit(1);
}

const angularCli = fileURLToPath(new URL('../node_modules/@angular/cli/bin/ng.js', import.meta.url));
const build = spawnSync(process.execPath, [
  angularCli, 'build', '--configuration=production', '--define', 'SENSORIAL_API_URL=' + JSON.stringify(api.origin + '/api'),
], { stdio: 'inherit' });

if (build.error) console.error(build.error.message);
process.exitCode = build.status ?? 1;
