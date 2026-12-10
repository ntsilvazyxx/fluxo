import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_PRISMA_CLI_ADVISORY_URL,
  evaluateAuditReport,
  runCiAudit,
} from '../../../scripts/ci-audit.mjs';

describe('scripts/ci-audit fail-closed behavior', () => {
  it('permite exclusivamente a cadeia Prisma CLI do advisory GHSA-7589-6fvf-x4pw', () => {
    const result = evaluateAuditReport({
      vulnerabilities: {
        effect: {
          severity: 'high',
          range: '<=3.22.0',
          via: [
            {
              name: 'effect',
              url: ALLOWED_PRISMA_CLI_ADVISORY_URL,
              range: '<=3.22.0',
            },
          ],
        },
        '@prisma/config': {
          severity: 'high',
          range: '>=6.13.0-dev.1',
          via: ['effect'],
        },
        prisma: {
          severity: 'high',
          range: '>=6.13.0-dev.1',
          via: ['@prisma/config'],
        },
      },
    });

    assert.equal(result.ok, true);
    assert.equal(result.blocking.length, 0);
    assert.equal(result.waived.length, 3);
  });

  it('bloqueia nova vulnerabilidade nos mesmos pacotes (nao ignora por nome do pacote)', () => {
    const result = evaluateAuditReport({
      vulnerabilities: {
        prisma: {
          severity: 'critical',
          range: '>=6.13.0-dev.1',
          via: [
            {
              name: 'prisma',
              url: 'https://github.com/advisories/GHSA-0000-0000-0000',
              range: '>=6.13.0-dev.1',
            },
          ],
        },
      },
    });

    assert.equal(result.ok, false);
    assert.equal(result.blocking.length, 1);
    assert.equal(result.blocking[0].pkgName, 'prisma');
  });

  it('bloqueia quando effect possui faixa de versao diferente da excecao', () => {
    const result = evaluateAuditReport({
      vulnerabilities: {
        effect: {
          severity: 'high',
          range: '<=4.0.0',
          via: [
            {
              name: 'effect',
              url: ALLOWED_PRISMA_CLI_ADVISORY_URL,
              range: '<=4.0.0',
            },
          ],
        },
      },
    });

    assert.equal(result.ok, false);
    assert.equal(result.blocking.length, 1);
  });

  it('bloqueia qualquer vulnerabilidade high ou critical em dependencias de producao', () => {
    const result = evaluateAuditReport({
      vulnerabilities: {
        'cross-spawn': {
          severity: 'critical',
          range: '7.0.0 - 7.1.0',
          via: [{ name: 'cross-spawn', url: 'https://github.com/advisories/GHSA-ghv9-86vm-4v8m', range: '7.0.0 - 7.1.0' }],
        },
      },
    });

    assert.equal(result.ok, false);
    assert.equal(result.blocking[0].pkgName, 'cross-spawn');
  });

  it('falha fechado em erro de comunicacao, JSON invalido ou resposta de erro do npm audit', () => {
    assert.throws(() => runCiAudit(() => ({ error: new Error('ENETUNREACH') })), /Falha ao executar npm audit/);
    assert.throws(() => runCiAudit(() => ({ stdout: 'not-json', stderr: 'network timeout' })), /Saida JSON invalida/);
    assert.throws(() => evaluateAuditReport({ error: { summary: 'Audit endpoint unreachable' } }), /Falha retornada pelo npm audit/);
    assert.throws(() => evaluateAuditReport({}), /campo vulnerabilities ausente/);
  });
});
