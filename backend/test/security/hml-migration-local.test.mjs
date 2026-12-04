import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import process from 'node:process';
import { it } from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { HML_DATABASE, HML_TEST_DATABASE, HML_DB_DIRECTORY } from '../../src/config/hml.js';
import { hash, readPlan, readStructureFingerprints } from '../../../scripts/hml-migration-policy.mjs';
import { runLocalBatch, validateLocalApproval, validateTestEvidence } from '../../../scripts/hml-migration-local.mjs';

const context = { version: 'B-1.0.1', host: '127.0.0.1', port: 3307, serverId: 330700 };
const database = HML_TEST_DATABASE;
const grant = 'CREATE ON seaf\\_gestao\\_hml\\_test.*';
const manifest = JSON.parse(readFileSync(new URL('../../../scripts/hml-migration-manifest.json', import.meta.url)));
const plan = readPlan(manifest, new URL('../../prisma/migrations/', import.meta.url));
const syntheticDecision = (structure, triggers) => ({
  ...context, status: 'aprovado', ticket: 'FIXTURE-B',
  dba: { name: 'DBA fixture', decision: 'aprovado', reference: 'fixture técnico' },
  operation: { name: 'Operação fixture', decision: 'aprovado', reference: 'fixture operacional' },
  operator: 'fixture operador', tlsEvidence: 'fixture TLS', recovery: 'fixture recuperação',
  from: new Date(Date.now() - 60_000).toISOString(), until: new Date(Date.now() + 60_000).toISOString(),
  databases: [HML_TEST_DATABASE, HML_DATABASE], structureSha256: structure ?? '0'.repeat(64),
  targets: {
    [HML_TEST_DATABASE]: { account: 'seaf_hml_ddl_test', grants: [grant], triggersSha256: triggers ?? '1'.repeat(64) },
    [HML_DATABASE]: { account: 'seaf_hml_ddl_app', grants: ['CREATE ON seaf\\_gestao\\_hml.*'], triggersSha256: '1'.repeat(64) },
  },
});

function simulatedDatabase({ failStatement, lock = 1, grantRows, principal = 'seaf_hml_ddl_test@127.0.0.1' } = {}) {
  const fakeServer = {
    db: database, principal, port: 3307, instanceId: 330700,
    bindAddress: '127.0.0.1', dataDirectory: HML_DB_DIRECTORY, version: '10.11.16-MariaDB', binlog: 0, connectionId: 4,
  };
  let historyTable = false;
  const rows = [];
  const executed = [];
  const calls = [];
  const connection = { async query(sql, args = []) {
    calls.push(sql);
    if (sql.includes('CURRENT_USER() AS principal')) return [fakeServer];
    if (sql.startsWith('SHOW SESSION')) return [{Variable_name:'Ssl_cipher',Value:'fixture'}, {Variable_name:'Ssl_version',Value:'TLSv1.3'}];
    if (sql === 'SHOW DATABASES') return [{Database: database}, {Database:'information_schema'}];
    if (sql.startsWith('SHOW GRANTS')) return grantRows ?? [{Grant:'GRANT USAGE ON *.* TO fixture REQUIRE SSL'}, {Grant:'GRANT '+grant+' TO fixture'}];
    if (sql.includes('GET_LOCK')) return [{acquired:lock}];
    if (sql.includes('IS_USED_LOCK')) return [{id:4}];
    if (sql.includes('RELEASE_LOCK')) return [{released:1}];
    if (sql.includes('information_schema.SCHEMATA')) return [{charset:'utf8mb4',collation:'utf8mb4_unicode_ci'}];
    if (sql.includes('information_schema.TRIGGERS')) return [{DEFINER:fakeServer.principal, TRIGGER_NAME:'fixture_trigger'}];
    if (sql.startsWith('SELECT TABLE_NAME AS name')) return historyTable ? [{name:'_prisma_migrations'}] : [];
    if (sql.includes('FROM information_schema.')) return [];
    if (sql.includes('FROM _prisma_migrations')) return rows;
    if (sql.startsWith('CREATE TABLE _prisma_migrations')) { historyTable=true; return {}; }
    if (sql.startsWith('INSERT INTO _prisma_migrations')) {
      rows.push({ id:args[0], migration_name:args[1], checksum:args[2], rolled_back_at:null });
      return {};
    }
    if (sql.startsWith('UPDATE _prisma_migrations')) {
      Object.assign(rows.find(row=>row.id===args[1]),{finished_at:new Date(),applied_steps_count:args[0]});
      return {affectedRows:1};
    }
    if (sql === failStatement) throw new Error('Falha de banco simulada');
    executed.push(sql);
    return {};
  } };
  return { connection, rows, executed, calls };
}

it('B planeja os 14 hashes e 198 instruções reais com o conector fixado', () => {
  const path = fileURLToPath(new URL('../../../scripts/hml-migration-local.mjs', import.meta.url));
  const output = execFileSync(process.execPath,[path,'--mode','Planejar','--database',database],{encoding:'utf8'});
  const observed = JSON.parse(output);
  assert.equal(observed.version,'B-1.0.1');
  assert.deepEqual(observed.referenceTables,[
    'calendar_versions', 'chat_attachment_uploads', 'chat_conversations', 'chat_messages',
    'chat_participants', 'outbox_events', 'roles', 'task_assignments', 'task_cycles',
    'task_requests', 'tasks', 'teams', 'users', 'work_calendars',
  ]);
  assert.equal(observed.connector,'mariadb@3.5.4');
  assert.equal(observed.instructions,198);
  assert.deepEqual(observed.migrations.map(m=>m.sha256),manifest.map(m=>m.sha256));
});

it('B recusa registro inexistente, aceites incompletos, prazo encerrado e destinos divergentes', () => {
  assert.throws(()=>validateLocalApproval(null,context,database,'Aplicar'),{code:'APROVACAO_PENDENTE'});
  assert.throws(()=>validateLocalApproval({...syntheticDecision(),operation:null},context,database,'Aplicar'),{code:'APROVACAO_PENDENTE'});
  assert.throws(()=>validateLocalApproval({...syntheticDecision(),until:'2000-01-01T00:00:00Z'},context,database,'Aplicar'),{code:'JANELA'});
  assert.throws(()=>validateLocalApproval({...syntheticDecision(),port:3306},context,database,'Aplicar'),{code:'ESCOPO_APROVACAO'});
  assert.throws(()=>validateLocalApproval({...syntheticDecision(),databases:[database,'seaf_gestao_dev']},context,database,'Aplicar'),{code:'ESCOPO_APROVACAO'});
  assert.throws(()=>validateLocalApproval(syntheticDecision(),context,HML_DATABASE,'Aplicar'),{code:'ACEITE_TESTE'});
});

it('B exige evidências de verificação e integração do mesmo teste antes do banco principal', () => {
  const record = syntheticDecision();
  const result = Buffer.from(JSON.stringify({...context,ticket:record.ticket,database,migrations:14,
    structure:record.structureSha256,triggers:record.targets[database].triggersSha256}));
  const integration = Buffer.from('Integração concluída.');
  record.testAcceptance = { status:'aceito', reference:'fixture aceite', verificationSha256:hash(result), integrationSha256:hash(integration) };
  const approval = validateLocalApproval(record,context,HML_DATABASE,'Aplicar');
  validateTestEvidence(record,context,result,integration,approval);
  assert.throws(()=>validateTestEvidence(record,context,result,Buffer.from('Integração falhou.'),approval),{code:'ACEITE_TESTE'});
  assert.throws(()=>validateTestEvidence(record,context,Buffer.from('{}'),integration,approval),{code:'ACEITE_TESTE'});
});

it('B registra 198 instruções e 14 conclusões e recusa reaplicar histórico existente', async () => {
  const {connection,executed,rows} = simulatedDatabase();
  // Deterministic metadata: information_schema.TABLES queries return only selected fixture sections.
  const fingerprints = await readStructureFingerprints(connection,database);
  const approval = validateLocalApproval(syntheticDecision(fingerprints.structure,fingerprints.triggers),context,database,'Aplicar');
  const log = [];
  const parameters = {connection,plan,approval,audit:event=>log.push(event)};
  assert.deepEqual(await runLocalBatch(parameters),{migrations:14});
  assert.deepEqual(executed,plan.flatMap(file=>file.statements));
  assert.equal(rows.filter(row=>row.finished_at).length,14);
  assert.equal(log.filter(event=>event.state==='statement-ok').length,198);
  await assert.rejects(runLocalBatch(parameters),{code:'HISTORICO'});
});

it('B para na primeira falha sem confirmar o histórico e rejeita concorrência', async () => {
  const first=plan[0].statements[0];
  const mocked=simulatedDatabase({failStatement:first});
  const approval=validateLocalApproval(syntheticDecision(),context,database,'Aplicar');
  const log=[];
  await assert.rejects(runLocalBatch({connection:mocked.connection,plan,approval,audit:event=>log.push(event)}),/Falha de banco simulada/);
  assert.equal(mocked.rows.length,1);
  assert.equal(mocked.rows[0].finished_at,undefined);
  assert.equal(mocked.executed.length,0);
  assert.ok(mocked.calls.some(sql=>sql.includes('RELEASE_LOCK')));
  assert.ok(log.every(event=>event.state!=='migration-ok'));
  const busy=simulatedDatabase({lock:0});
  await assert.rejects(runLocalBatch({connection:busy.connection,plan,approval,audit:()=>{}}),{code:'CONCORRENCIA'});
  assert.equal(busy.rows.length,0);
});

const sslGrant = 'GRANT USAGE ON *.* TO fixture REQUIRE SSL';
const references = 'REFERENCES ON seaf_gestao_hml_test.roles';
const sqlGrants = (...entries) => entries.map(Grant => ({Grant}));
const signed = (...grants) => {
  const record = syntheticDecision();
  record.targets[database].grants = [grant, ...grants];
  return record;
};

it('B aceita REFERENCES em tabelas do manifesto e com privilégios ordinários no mesmo grant', async () => {
  const combined = 'CREATE,REFERENCES ON seaf_gestao_hml_test.chat_messages';
  const {connection} = simulatedDatabase({grantRows: sqlGrants(
    sslGrant, 'GRANT '+grant+' TO fixture',
    'GRANT REFERENCES ON `seaf_gestao_hml_test`.`roles` TO fixture',
    'GRANT REFERENCES, CREATE ON `seaf_gestao_hml_test`.`chat_messages` TO fixture',
  )});
  const approval = validateLocalApproval(signed(references,combined),context,database,'Diagnosticar');
  assert.deepEqual(await runLocalBatch({connection,plan,approval,audit:()=>{}}),{
    migrations: 0, tlsVersion: 'TLSv1.3', tlsCipher: 'fixture',
  });
});

it('B rejeita REFERENCES fora do manifesto, globais, amplos, em outro schema ou excessivos antes de gravar', async () => {
  for (const [observed, approved] of [
    ['REFERENCES ON seaf_gestao_hml_test.audit_events', 'REFERENCES ON seaf_gestao_hml_test.audit_events'],
    ['REFERENCES ON *.*', 'REFERENCES ON *.*'],
    ['REFERENCES ON seaf\\_gestao\\_hml\\_test.*', 'REFERENCES ON seaf\\_gestao\\_hml\\_test.*'],
    ['REFERENCES ON seaf_gestao_hml.roles', 'REFERENCES ON seaf_gestao_hml.roles'],
    ['REFERENCES ON seaf_gestao_dev.roles', 'REFERENCES ON seaf_gestao_dev.roles'],
    ['REFERENCES, DELETE ON seaf_gestao_hml_test.roles', 'DELETE,REFERENCES ON seaf_gestao_hml_test.roles'],
    ['REFERENCES, CREATE ON seaf_gestao_hml_test.roles', references],
    [references, 'REFERENCES ON seaf_gestao_hml_test.users'],
  ]) {
    const {connection,calls} = simulatedDatabase({grantRows: sqlGrants(sslGrant, 'GRANT '+grant+' TO fixture', 'GRANT '+observed+' TO fixture')});
    const approval = validateLocalApproval(signed(approved),context,database,'Aplicar');
    await assert.rejects(runLocalBatch({connection,plan,approval,audit:()=>{}}),{code:'PRIVILEGIOS'});
    assert.ok(!calls.some(sql=>sql.includes('GET_LOCK') || sql.startsWith('CREATE TABLE')));
  }
});

it('B exige aprovação exata, conta temporária, REQUIRE SSL e janela vigente para REFERENCES', async () => {
  const withoutReferences = sqlGrants(sslGrant, 'GRANT '+grant+' TO fixture');
  const valid = sqlGrants(sslGrant, 'GRANT '+grant+' TO fixture', 'GRANT '+references+' TO fixture');
  const approval = validateLocalApproval(signed(references),context,database,'Diagnosticar');
  for (const [fixture, expected] of [
    [{grantRows:withoutReferences}, 'PRIVILEGIOS'],
    [{grantRows:sqlGrants(...valid.map(row=>row.Grant), 'GRANT '+references+' TO fixture WITH GRANT OPTION')}, 'PRIVILEGIOS'],
    [{grantRows:sqlGrants(valid[0].Grant.replace(' REQUIRE SSL',''), valid[1].Grant, valid[2].Grant)}, 'PRIVILEGIOS_TLS'],
    [{grantRows:valid, principal:'seaf_hml_ddl_app@127.0.0.1'}, 'IDENTIDADE'],
  ]) {
    const {connection} = simulatedDatabase(fixture);
    await assert.rejects(runLocalBatch({connection,plan,approval,audit:()=>{}}),{code:expected});
  }
  const past = signed(references);
  past.from = '2000-01-01T00:00:00Z';
  past.until = '2000-01-01T01:00:00Z';
  const expired = validateLocalApproval(past,context,database,'Diagnosticar',Date.parse(past.from));
  const {connection,calls} = simulatedDatabase({grantRows:valid});
  await assert.rejects(runLocalBatch({connection,plan,approval:expired,audit:()=>{}}),{code:'JANELA'});
  assert.deepEqual(calls,[]);
  assert.throws(()=>validateLocalApproval({...signed(references),version:'B-1.0.0'},context,database,'Diagnosticar'),{code:'ESCOPO_APROVACAO'});
});
