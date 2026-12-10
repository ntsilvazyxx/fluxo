import { spawnSync } from 'node:child_process';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
export const serverPaths = [
  'backend',
  'frontend/package.json',
  'scripts',
  'package.json',
  'package-lock.json',
  '.env.example',
  '.env.production.example',
  '.env.vm.example',
  'docs/DEPLOYMENT-RUNBOOK.md',
  'docs/MARIADB-TLS-S07.md',
  'docs/deploy/INSTALACAO-VM.md',
  'docs/deploy/MANUTENCAO-VM.md',
];

function run(command, args, { cwd = root, env = process.env, capture = false } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args[0]} falhou (${result.status ?? result.signal}).`);
  }
  return capture ? result.stdout.trim() : undefined;
}

export function validateFiles(directory, base = directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    const name = relative(base, path).split(sep).join('/');
    const privateName = /^(?:\.env(?:$|\.)|\.seaf-local\.env$|\.seaf-pids\.json$)/i.test(entry.name)
      && !/^\.env(?:\.[a-z]+)?\.example$/i.test(entry.name);
    const privateFormat = /\.(?:pem|key|pfx|p12|zip|rar|7z|bak|dump|sqlite3?)$/i.test(entry.name);
    const migration = /^(?:server\/)?backend\/prisma\/(?:migrations|hml-candidates|hml-pending)\/[^/]+\/migration\.sql$/i;
    const privateSql = /\.sql(?:\.|$)/i.test(entry.name) && !migration.test(name);
    const privateDirectory = /^(?:storage|uploads|node_modules|\.artifacts|\.git)$/i.test(entry.name);
    if (privateName || privateFormat || privateSql || privateDirectory || entry.isSymbolicLink()) {
      throw new Error(`Arquivo ou diretorio privado ou inesperado: ${name}`);
    }
    if (entry.isDirectory()) validateFiles(path, base);
  }
}

function buildClient(source) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(?:VITE_|NODE_ENV$)/i.test(name)),
  );
  console.log('Instalando dependencias do commit e compilando o frontend...');
  run('cmd.exe', ['/d', '/s', '/c', 'npm.cmd ci --include=dev'], { cwd: source, env });
  env.VITE_API_URL = '/api/v1';
  run('cmd.exe', ['/d', '/s', '/c', 'npm.cmd run build --workspace frontend'], { cwd: source, env });

  const dist = join(source, 'frontend', 'dist');
  const assets = join(dist, 'assets');
  const files = readdirSync(assets);
  const bundle = files.filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync(join(assets, name), 'utf8'));
  if (!existsSync(join(dist, 'index.html'))
    || !files.some((name) => /^logomarca-seaf-original-.*\.png$/.test(name))
    || !bundle.some((content) => content.includes('/api/v1'))
    || bundle.some((content) => /localhost:(?:3001|3010)\/api/i.test(content))) {
    throw new Error('Build do frontend incompleto ou com URL local da API.');
  }
  return dist;
}

function configureWindowsVm(server) {
  const template = join(server, '.env.vm.example');
  const port = 3010;
  const url = `https://fluxo.instituicao.local:${port}`;
  const settings = {
    PORT: port,
    TRUST_PROXY: '0',
    APP_BASE_URL: url,
    CORS_ORIGINS: url,
    DB_TLS_CA_FILE: 'C:/Fluxo/tls/mariadb-ca.pem',
    IMAGE_STORAGE_PATH: 'C:/Fluxo/data/images',
    ATTACHMENT_STORAGE_PATH: 'C:/Fluxo/data/attachments',
    CHAT_ATTACHMENT_STORAGE_PATH: 'C:/Fluxo/data/chat-attachments',
    CLAMSCAN_PATH: 'C:/ClamAV/clamscan.exe',
    CLAMAV_DB_PATH: 'C:/Fluxo/clamav/database',
  };
  const content = readFileSync(template, 'utf8').replace(/^([A-Z][A-Z0-9_]*)=[^\r\n]*/gm, (line, name) => (
    Object.hasOwn(settings, name) ? `${name}=${settings[name]}` : line
  ));
  writeFileSync(template, content, 'utf8');
}

function publish(packageDir, output, filename) {
  mkdirSync(output, { recursive: true });
  const stage = mkdtempSync(join(output, '.fluxo-'));
  try {
    // Both moves stay on the release volume. File.Move refuses to replace an existing file.
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', [
      "$ErrorActionPreference = 'Stop'",
      'Add-Type -AssemblyName System.IO.Compression.FileSystem',
      '$stagedZip = Join-Path $env:FLUXO_RELEASE_STAGE $env:FLUXO_RELEASE_FILENAME',
      '$zip = Join-Path $env:FLUXO_RELEASE_OUTPUT $env:FLUXO_RELEASE_FILENAME',
      '[IO.Compression.ZipFile]::CreateFromDirectory($env:FLUXO_RELEASE_PACKAGE, $stagedZip)',
      "Get-FileHash -LiteralPath $stagedZip -Algorithm SHA256 | Select-Object -ExpandProperty Hash | Set-Content -LiteralPath ($stagedZip + '.sha256') -Encoding ASCII",
      "[IO.File]::Move(($stagedZip + '.sha256'), ($zip + '.sha256'))",
      "try { [IO.File]::Move($stagedZip, $zip) } catch { [IO.File]::Delete($zip + '.sha256'); throw }",
    ].join('; ')], {
      env: {
        ...process.env,
        FLUXO_RELEASE_STAGE: stage,
        FLUXO_RELEASE_FILENAME: filename,
        FLUXO_RELEASE_OUTPUT: output,
        FLUXO_RELEASE_PACKAGE: packageDir,
      },
    });
  } finally {
    removeStage(output, stage);
  }
}

function removeStage(parent, stage) {
  const name = relative(resolve(parent), resolve(stage));
  if (!name.startsWith('.') || name.startsWith('..') || name.includes(sep) || isAbsolute(name)) {
    throw new Error(`Diretorio temporario inesperado: ${stage}`);
  }
  rmSync(stage, { recursive: true, force: true, maxRetries: 3 });
}

export function assertNodeAndNpmVersions(nodeVersion = process.versions.node, npmVersion = null) {
  const [major, minor] = String(nodeVersion).split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 12)) {
    throw new Error('Use Node.js 22.12 ou superior.');
  }
  const rawNpm = npmVersion ?? run('cmd.exe', ['/d', '/s', '/c', 'npm.cmd --version'], { capture: true });
  const npmMajor = Number(String(rawNpm).trim().split('.')[0]);
  if (!Number.isFinite(npmMajor) || npmMajor < 10) {
    throw new Error('Use npm 10.0.0 ou superior.');
  }
}

export function createRelease() {
  assertNodeAndNpmVersions();

  const commit = run('git.exe', ['rev-parse', '--verify', 'HEAD'], { capture: true });
  if (run('git.exe', ['status', '--porcelain=v1', '--untracked-files=no'], { capture: true })) {
    throw new Error('Existem alteracoes rastreadas nao commitadas. Consolide a versao antes de gerar a release.');
  }

  const output = join(root, 'release');
  const filename = `FLUXO-Windows-${commit.slice(0, 12)}.zip`;
  const archive = join(output, filename);
  if (existsSync(archive) || existsSync(`${archive}.sha256`)) {
    throw new Error('Ja existe um ZIP ou checksum para este commit.');
  }

  const stage = mkdtempSync(join(tmpdir(), '.fluxo-release-'));
  try {
    const source = join(stage, 'source');
    const packageDir = join(stage, 'package');
    const server = join(packageDir, 'server');

    // A separate index keeps the checkout tied to the captured commit and its attributes.
    console.log(`Preparando release do commit ${commit}...`);
    mkdirSync(source);
    const env = { ...process.env, GIT_INDEX_FILE: join(stage, 'index'), GIT_WORK_TREE: source };
    run('git.exe', ['-c', 'core.autocrlf=false', 'read-tree', commit], { env });
    run('git.exe', ['-c', 'core.autocrlf=false', '-c', 'core.symlinks=true', 'checkout-index', '--all'], { env });
    validateFiles(source);

    cpSync(buildClient(source), join(packageDir, 'client'), { recursive: true });
    for (const name of serverPaths) {
      cpSync(join(source, name), join(server, name), { recursive: true });
    }
    configureWindowsVm(server);
    for (const name of ['start.bat', 'stop.bat']) {
      cpSync(join(source, 'scripts', 'windows', name), join(packageDir, name));
    }

    writeFileSync(join(packageDir, 'RELEASE-WINDOWS.txt'), [
      'FLUXO - SEAF | Release para VM Windows',
      `Commit: ${commit}`,
      '',
      'Requisitos: Node.js >=22.12, npm >=10, MariaDB 10.11, TLS e ClamAV.',
      'Na VM, extraia o ZIP em uma pasta como C:\\Fluxo\\app.',
      'Em server, crie um .env proprio a partir do modelo Windows .env.vm.example.',
      'Configure NODE_ENV=production, o banco, TLS, os scanners e o armazenamento persistente.',
      'Mantenha os dados, certificados e a base de assinaturas do ClamAV fora da pasta da release.',
      'Crie .seaf-task-files-volume em ATTACHMENT_STORAGE_PATH com o valor de TASK_FILE_VOLUME_ID.',
      'Em DATABASE_URL, use a identidade do servidor MariaDB presente no certificado dele.',
      'Em server, execute npm ci --include=dev e npm run prisma:generate.',
      'A instalacao usa o registro npm ou o cache disponivel na VM.',
      'Aplique as migracoes apenas pelo procedimento autorizado do S07.',
      'Leia server/docs/DEPLOYMENT-RUNBOOK.md e server/docs/MARIADB-TLS-S07.md.',
      'Execute start.bat para servir client e a API em /api/v1 na mesma porta (PORT).',
      'Em producao, defina RELEASE_TLS_CERT e RELEASE_TLS_KEY em server/.env.',
      'Use caminhos para o certificado PEM e a chave PEM existentes no destino.',
      'A escuta padrao e 127.0.0.1. Defina RELEASE_WEB_HOST para publicar em outro endereco.',
      'Para acesso de outra maquina, configure o DNS, o certificado e a regra de entrada da porta no firewall da VM.',
      'Use a mesma URL HTTPS, incluindo a porta se diferente de 443, em APP_BASE_URL e CORS_ORIGINS.',
      'Execute stop.bat para encerrar a instancia. Consulte os logs em .fluxo-runtime.',
      'Valide /api/v1/health e /api/v1/health/ready na URL anunciada por start.bat.',
      'Com um proxy HTTPS ja configurado, use npm run start --workspace backend em server.',
      'Nesse caso, sirva client pelo proxy e encaminhe /api/v1/ ao backend.',
      '',
      'Nota de seguranca (Prisma CLI):',
      '- prisma@7.10.1 / @prisma/config@7.10.1 incluem effect@3.20.0 (GHSA-7589-6fvf-x4pw).',
      '- Uso restrito a CLI de build/migracao; nao carregado por @prisma/client em runtime.',
      '',
    ].join('\r\n'), 'utf8');

    validateFiles(packageDir);
    console.log('Gerando ZIP e checksum SHA-256...');
    publish(packageDir, output, filename);
  } finally {
    removeStage(tmpdir(), stage);
  }

  console.log(`Release criada: "${archive}"`);
  console.log(`SHA-256: "${archive}.sha256"`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    createRelease();
  } catch (error) {
    console.error(`Falha ao gerar release. ${error.message}`);
    process.exitCode = 1;
  }
}
