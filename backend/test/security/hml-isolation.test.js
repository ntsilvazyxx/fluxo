import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HML_DB_DIRECTORY, hmlStoragePath, validateHmlTarget, verifyHmlIdentity } from '../../src/config/hml.js';
import { createAuthController } from '../../src/modules/auth/auth.controller.js';
import { createEmailSender } from '../../src/modules/outbox/outbox.sender.js';

const environment = { FLUXO_ENV: 'HML', DB_TRANSPORT: 'loopback', NODE_ENV: 'test' };
const validUrl = 'mysql://seaf_hml_test:fixture-only@127.0.0.1:3307/seaf_gestao_hml_test';
const tableRow = { db: 'seaf_gestao_hml_test', principal: 'seaf_hml_test@127.0.0.1', port: 3307, version: '10.11.16-MariaDB', instanceId: 330700, bindAddress: '127.0.0.1', dataDirectory: HML_DB_DIRECTORY };

describe('Isolamento local da homologação', () => {
  it('seleciona apenas a conta, servidor e schema destinados aos testes', () => {
    assert.equal(validateHmlTarget(validUrl, 'test', environment).database, tableRow.db);
    for (const candidate of [
      validUrl.replace('seaf_gestao_hml_test', 'seaf_gestao_dev'),
      validUrl.replace('seaf_gestao_hml_test', 'seaf_gestao_hml'),
      validUrl.replace('seaf_hml_test:', 'seaf_hml_app:'),
      validUrl.replace('127.0.0.1', 'localhost'),
      validUrl.replace('3307', '3306'),
    ]) assert.throws(() => validateHmlTarget(candidate, 'test', environment), /destino exclusivo/);
    assert.throws(() => validateHmlTarget(validUrl, 'test', { ...environment, FLUXO_ENV: '' }), /FLUXO_ENV/);
  });

  it('aceita a mesma conta de testes sobre TLS e exige TLS no clone descartável', () => {
    const tls = { ...environment, DB_TRANSPORT: 'tls' };
    assert.equal(validateHmlTarget(validUrl, 'test', tls).database, tableRow.db);
    assert.throws(() => validateHmlTarget(validUrl.replace(':3307/', ':3306/'), 'test', tls), /destino exclusivo/);
    const clone = validUrl.replace('seaf_hml_test:', 'seaf_hml_ref_app_v2:').replace(/seaf_gestao_hml_test$/, 'seaf_hml_ref_block02');
    const discard = { ...environment, HML_DISCARDABLE_REF: '1' };
    assert.throws(() => validateHmlTarget(clone, 'test', discard), /exige TLS/);
    assert.equal(validateHmlTarget(clone, 'test', { ...discard, DB_TRANSPORT: 'tls' }).database, 'seaf_hml_ref_block02');
  });

  it('recusa schemas extras mesmo quando SHOW GRANTS contém somente concessões diretas restritas', async () => {
    const grant = 'GRANT SELECT, INSERT, UPDATE, DELETE ON `seaf\\_gestao\\_hml\\_test`.* TO account';
    const client = (schemas, grants = [grant], server = tableRow) => ({
      async $queryRaw([sql]) {
        if (sql.includes('SELECT DATABASE()')) return [server];
        if (sql === 'SHOW DATABASES') return schemas.map(Database => ({ Database }));
        if (sql === 'SHOW GRANTS FOR CURRENT_USER') return grants.map(Grant => ({ Grant }));
        throw new Error('Consulta inesperada');
      },
    });
    const allowed = [tableRow.db, 'information_schema'];
    assert.deepEqual(await verifyHmlIdentity(client(allowed), 'test'), tableRow);
    await assert.rejects(verifyHmlIdentity(client(allowed, [grant], { ...tableRow, instanceId: 3306 }), 'test'), /instância MariaDB dedicada/);
    await assert.rejects(verifyHmlIdentity(client([...allowed, 'test']), 'test'), /outro schema/);
    await assert.rejects(verifyHmlIdentity(client(allowed, [grant.replace('DELETE', 'TRIGGER')]), 'test'), /a conta deve ter apenas/);
  });

  it('grava e lê somente o refresh cookie HML no controlador', async () => {
    const inputs = [];
    const session = { refreshToken: 'fixture-refresh', timing: { absoluteExpiresAt: Date.now() + 60_000 } };
    const controller = createAuthController({
      service: { async refresh(token) { inputs.push(token); return session; } },
      config: { hml: true, cookieSecure: false, nodeEnv: 'development' },
    });
    const response = {
      set() {},
      cookie(name, value, options) { inputs.push(name, value, options.httpOnly, options.sameSite); },
      status() { return this; },
      json() {},
    };
    await controller.refresh({ cookies: { seaf_refresh: 'original', seaf_hml_refresh: 'fixture' }, get() {} }, response);
    assert.deepEqual(inputs, ['fixture', 'seaf_hml_refresh', 'fixture-refresh', true, 'strict']);
  });

  it('simula e-mail sem acionar SMTP e reserva armazenamento abaixo do worktree', async () => {
    const sender = createEmailSender({
      config: { mailEnabled: false },
      transport: { async sendMail() { assert.fail('SMTP acionado'); } },
    });
    const result = await sender.send({ to: 'tecnico@fluxo.example.test', subject: 'HML', body: 'Fixture' });
    assert.equal(result.sentAt, null);
    assert.equal(sender.testMode, true);
    assert.notEqual(hmlStoragePath('images'), hmlStoragePath('attachments'));
    assert.match(hmlStoragePath('chat-attachments'), /[\\/]\.artifacts[\\/]hml-storage[\\/]chat-attachments$/);
  });
});
