import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

/**
 * Excecao temporaria e estrita para o advisory GHSA-7589-6fvf-x4pw na cadeia
 * da Prisma CLI (`prisma@7.10.1` -> `@prisma/config@7.10.1` -> `effect@3.20.0`).
 *
 * Justificativa:
 * - A aplicacao em runtime utiliza apenas `@prisma/client` e `@prisma/adapter-mariadb`,
 *   sem importar `@prisma/config` ou `effect`.
 * - `@prisma/client@7.10.1` declara `prisma` como peerDependency, fazendo o
 *   `npm audit --omit=dev` incluir a CLI na auditoria de producao.
 * - O `npm audit fix --force` faria downgrade para `prisma@6.12.0`, incompatível
 *   com Prisma 7 (`prisma.config.js` e `@prisma/adapter-mariadb`).
 *
 * Risco residual:
 * - ReDoS em `Schema.TemplateLiteral` do pacote `effect` caso a CLI/configuracao
 *   do Prisma processe schemas/entradas maliciosas em tempo de build/manutencao.
 * - Pacotes `effect`, `@prisma/config` e `prisma` permanecem presentes em
 *   `node_modules` quando instalados com peerDependencies, porem nao sao
 *   carregados pelo servidor Express em runtime.
 *
 * Criterio de remocao:
 * - Remover esta excecao assim que uma versao compativel da serie Prisma 7/8
 *   atualizar `@prisma/config` para `effect > 3.22.0` e for homologada no projeto.
 */
export const ALLOWED_PRISMA_CLI_ADVISORY_URL = 'https://github.com/advisories/GHSA-7589-6fvf-x4pw';
export const ALLOWED_PRISMA_CLI_RANGES = new Map([
  ['effect', '<=3.22.0'],
  ['@prisma/config', '>=6.13.0-dev.1'],
  ['prisma', '>=6.13.0-dev.1'],
]);
const BLOCKING_SEVERITIES = new Set(['high', 'critical']);

export function isWaivedPrismaCliChain(pkgName, vuln) {
  const expectedRange = ALLOWED_PRISMA_CLI_RANGES.get(pkgName);
  if (!expectedRange) return false;
  if (vuln?.range !== expectedRange) return false;

  const via = Array.isArray(vuln?.via) ? vuln.via : [];
  if (via.length === 0) return false;

  return via.every((entry) => {
    if (typeof entry === 'string') {
      return ALLOWED_PRISMA_CLI_RANGES.has(entry);
    }
    return (
      entry?.name === 'effect' &&
      entry?.url === ALLOWED_PRISMA_CLI_ADVISORY_URL &&
      entry?.range === '<=3.22.0'
    );
  });
}

export function evaluateAuditReport(report) {
  if (!report || typeof report !== 'object' || Array.isArray(report)) {
    throw new Error('Relatorio de auditoria invalido: objeto JSON esperado.');
  }
  if (report.error) {
    const message = report.error.summary || report.error.detail || report.error.code || 'erro desconhecido';
    throw new Error(`Falha retornada pelo npm audit: ${message}`);
  }
  if (!report.vulnerabilities || typeof report.vulnerabilities !== 'object' || Array.isArray(report.vulnerabilities)) {
    throw new Error('Relatorio de auditoria invalido: campo vulnerabilities ausente.');
  }

  const blocking = [];
  const waived = [];

  for (const [pkgName, vuln] of Object.entries(report.vulnerabilities)) {
    if (!vuln || typeof vuln !== 'object') {
      throw new Error(`Entrada de vulnerabilidade invalida para ${pkgName}.`);
    }
    const severity = String(vuln.severity || '').toLowerCase();
    if (!BLOCKING_SEVERITIES.has(severity)) {
      continue;
    }

    if (isWaivedPrismaCliChain(pkgName, vuln)) {
      waived.push({ pkgName, severity, range: vuln.range });
    } else {
      blocking.push({ pkgName, severity, range: vuln.range, via: vuln.via });
    }
  }

  return { ok: blocking.length === 0, blocking, waived };
}

export function runCiAudit(execAudit = null) {
  const auditResult = execAudit
    ? execAudit()
    : process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/c', 'npm', 'audit', '--omit=dev', '--package-lock-only', '--json'], { encoding: 'utf8' })
      : spawnSync('npm', ['audit', '--omit=dev', '--package-lock-only', '--json'], { encoding: 'utf8' });

  if (!auditResult || auditResult.error) {
    throw new Error(`Falha ao executar npm audit: ${auditResult?.error?.message || 'erro desconhecido'}`);
  }

  let report;
  try {
    report = JSON.parse(auditResult.stdout || '');
  } catch (error) {
    const stderr = auditResult.stderr ? ` (${String(auditResult.stderr).trim()})` : '';
    throw new Error(`Saida JSON invalida do npm audit: ${error.message}${stderr}`);
  }

  return evaluateAuditReport(report);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    const result = runCiAudit();
    if (result.waived.length > 0) {
      console.log(
        `[ci-audit] Excecao documentada (Prisma CLI / @prisma/config, sem impacto em runtime de @prisma/client): ${result.waived
          .map((item) => `${item.pkgName}@${item.range} (${item.severity})`)
          .join(', ')} [${ALLOWED_PRISMA_CLI_ADVISORY_URL}]`,
      );
    }
    if (!result.ok) {
      console.error('[ci-audit] Vulnerabilidades bloqueantes (high/critical) em dependencias de producao:');
      for (const item of result.blocking) {
        console.error(` - ${item.pkgName} (${item.severity}, ${item.range})`);
      }
      process.exit(1);
    }
    console.log('[ci-audit] Nenhuma vulnerabilidade high/critical bloqueante em dependencias de producao.');
  } catch (error) {
    console.error(`[ci-audit] BLOQUEADO (fail-closed): ${error.message}`);
    process.exit(1);
  }
}
