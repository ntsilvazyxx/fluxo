import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  assertNodeAndNpmVersions,
  serverPaths,
  validateFiles,
} from '../../../scripts/windows-release.mjs';

describe('scripts/windows-release security and portability', () => {
  it('rejeita arquivos e diretorios privados ou sensiveis no pacote', () => {
    const forbiddenFiles = [
      '.env',
      '.env.local',
      '.seaf-local.env',
      '.seaf-pids.json',
      'certs/ca.pem',
      'certs/server.key',
      'backup.sql',
      'backup.dump',
      'data.sqlite3',
    ];

    for (const rel of forbiddenFiles) {
      const dir = mkdtempSync(join(tmpdir(), 'fluxo-rel-test-'));
      try {
        const target = join(dir, rel);
        mkdirSync(join(target, '..'), { recursive: true });
        writeFileSync(target, 'dummy');
        assert.throws(() => validateFiles(dir), /Arquivo ou diretorio privado ou inesperado/);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }

    for (const forbiddenDir of ['storage', 'uploads', 'node_modules', '.artifacts', '.git']) {
      const dir = mkdtempSync(join(tmpdir(), 'fluxo-rel-dir-'));
      try {
        mkdirSync(join(dir, forbiddenDir), { recursive: true });
        assert.throws(() => validateFiles(dir), /Arquivo ou diretorio privado ou inesperado/);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('permite modelos .env.*.example e migration.sql versionados', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fluxo-rel-ok-'));
    try {
      writeFileSync(join(dir, '.env.example'), 'PORT=3001');
      writeFileSync(join(dir, '.env.production.example'), 'PORT=3001');
      writeFileSync(join(dir, '.env.vm.example'), 'PORT=3001');
      mkdirSync(join(dir, 'backend/prisma/migrations/20261207150000_test'), { recursive: true });
      writeFileSync(join(dir, 'backend/prisma/migrations/20261207150000_test/migration.sql'), 'SELECT 1;');

      assert.doesNotThrow(() => validateFiles(dir));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('valida versoes minimas de Node.js (>=22.12) e npm (>=10)', () => {
    assert.doesNotThrow(() => assertNodeAndNpmVersions('22.12.0', '10.0.0'));
    assert.doesNotThrow(() => assertNodeAndNpmVersions('26.13.0', '11.20.0'));
    assert.throws(() => assertNodeAndNpmVersions('22.11.0', '10.9.0'), /Node\.js 22\.12/);
    assert.throws(() => assertNodeAndNpmVersions('22.12.0', '9.9.0'), /npm 10\.0\.0/);
  });

  it('inclui runbooks de deploy, modelos de ambiente e estrutura backend/scripts', () => {
    assert.ok(serverPaths.includes('backend'));
    assert.ok(serverPaths.includes('scripts'));
    assert.ok(serverPaths.includes('.env.vm.example'));
    assert.ok(serverPaths.includes('docs/deploy/INSTALACAO-VM.md'));
    assert.ok(serverPaths.includes('docs/deploy/MANUTENCAO-VM.md'));
  });
});
