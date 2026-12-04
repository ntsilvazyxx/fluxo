import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { execFileSync, spawnSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import path from 'node:path';
import os from 'node:os';
import { createServer, connect } from 'node:tls';
import { fileURLToPath, URL } from 'node:url';
import { describe, it } from 'node:test';
import { HML_DB_DIRECTORY } from '../../src/config/hml.js';
import { acquireMigrationLock, connectionOptions, readPlan, runDatabaseMigration, verifyApproval,
  verifyGrants, verifyHistory, verifySession } from '../../../scripts/hml-migration-policy.mjs';

const database = 'seaf_gestao_hml_test';
const fixtureUrl = 'mysql://seaf_hml_ddl_test:fixture-only@127.0.0.1:3307/' + database;
const migrationRoot = new URL('../../prisma/migrations/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('../../../scripts/hml-migration-manifest.json', import.meta.url)));
const code = (value) => ({ code:value });

function signedFixture(context, grants) {
    const keypairs = ['technical','operational'].map(()=>generateKeyPairSync('ed25519'));
    const pem=i=>keypairs[i].publicKey.export({format:'pem',type:'spki'});
    const trust={technical:pem(0),operational:pem(1)};
    const now=Date.now();
    const fields={...context,ticket:'TEST-001',from:new Date(now-1000).toISOString(),until:new Date(now+5000).toISOString(),
      structure:'0'.repeat(64),triggers:'1'.repeat(64),grants,
      tlsEvidence:'TLS-FIXTURE',recoveryEvidence:'RECOVERY-FIXTURE',operator:'fixture',
      technicalApprover:'fixture-technical',operationalApprover:'fixture-operational'};
    const body=Buffer.from(JSON.stringify(fields));
    const envelope={payload:body.toString('base64'),technical:sign(null,body,keypairs[0].privateKey).toString('base64'),
      operational:sign(null,body,keypairs[1].privateKey).toString('base64')};
    return {envelope,trust,now,fields,pem};
}

describe('Executor HML — barreiras antes de DDL', () => {
  it('rejeita 3306, banco original, banco desconhecido, outra conta e loopback sem TLS', () => {
    const environment = { DB_TRANSPORT:'tls' };
    for (const url of [fixtureUrl.replace('3307','3306'), fixtureUrl.replace(database,'seaf_gestao_dev'),
      fixtureUrl.replace(database,'desconhecido'), fixtureUrl.replace('127.0.0.1','localhost'),
      fixtureUrl.replace('seaf_hml_ddl_test','seaf_hml_test')]) {
      assert.throws(() => connectionOptions(url,database,environment), code('DESTINO_TLS'));
    }
    assert.throws(() => connectionOptions(fixtureUrl,'desconhecido',environment), code('DESTINO'));
    assert.throws(() => connectionOptions(fixtureUrl,database,{DB_TRANSPORT:'loopback'}), code('DESTINO_TLS'));
  });

  it('confere a ordem, os 14 hashes e os limites dos corpos dos triggers', () => {
    const plan = readPlan(manifest,migrationRoot);
    assert.deepEqual(plan.map(file=>file.statements.length),[68,41,14,2,2,6,1,1,1,53,2,3,3,1]);
    const compound = plan[1].statements.find(sql=>sql.startsWith('CREATE TRIGGER'));
    assert.match(compound,/BEGIN[\s\S]*END;$/);
    assert.throws(() => readPlan([...manifest].reverse(),migrationRoot),code('ORDEM'));
    assert.throws(() => readPlan(manifest.map((file,i)=>i ? file : {...file,sha256:'0'.repeat(64)}),migrationRoot),code('HASH'));
  });

  it('exige duas assinaturas independentes, vigentes e vinculadas ao destino', () => {
    const context={database,mode:'Executar',port:3307};
    const {envelope,trust,now,fields,pem}=signedFixture(context,['CREATE ON seaf\\_gestao\\_hml\\_test.*']);
    assert.equal(verifyApproval(envelope,trust,context,now).ticket,fields.ticket);
    assert.throws(()=>verifyApproval(null,trust,context,now),code('APROVACAO_PENDENTE'));
    assert.throws(()=>verifyApproval(envelope,{...trust,operational:pem(0)},context,now),code('AUTORIDADES'));
    assert.throws(()=>verifyApproval({...envelope,operational:envelope.technical},trust,context,now),code('ASSINATURAS'));
    assert.throws(()=>verifyApproval(envelope,trust,{...context,port:3306},now),code('ESCOPO_APROVACAO'));
    assert.throws(()=>verifyApproval(envelope,trust,context,now+6000),code('ESCOPO_APROVACAO'));
  });

  it('recusa privilégios globais, DROP expansivo, schema indevido e conta sem REQUIRE SSL', () => {
    const usage='GRANT USAGE ON *.* TO fixture REQUIRE SSL';
    const grant='GRANT CREATE ON `seaf\\_gestao\\_hml\\_test`.* TO fixture';
    const expected=['CREATE ON seaf\\_gestao\\_hml\\_test.*'];
    const rows=(...values)=>values.map((Grant)=>({Grant}));
    verifyGrants(rows(usage,grant),database,expected);
    for(const denied of ['GRANT SUPER ON *.* TO fixture',grant.replace('CREATE','DROP'),grant.replace('hml','dev')]) {
      assert.throws(()=>verifyGrants(rows(usage,denied),database,expected),code('PRIVILEGIOS'));
    }
    assert.throws(()=>verifyGrants(rows(usage.replace(' REQUIRE SSL',''),grant),database,expected),code('PRIVILEGIOS_TLS'));
  });

  it('recusa histórico incompleto, lock concorrente, identidade diferente e sessão sem TLS', async () => {
    const plan=readPlan(manifest,migrationRoot);
    assert.throws(()=>verifyHistory([{finished_at:null}],plan),code('HISTORICO'));
    assert.throws(()=>verifyHistory(plan.map(file=>({migration_name:file.name,finished_at:new Date(),checksum:'bad'})),plan,true),code('HISTORICO'));
    await assert.rejects(acquireMigrationLock({query:async()=>[{acquired:0}]},database),code('CONCORRENCIA'));
    const fields={db:database,principal:'seaf_hml_ddl_test@127.0.0.1',port:3307,instanceId:330700,
      bindAddress:'127.0.0.1',dataDirectory:HML_DB_DIRECTORY,version:'10.11.16-MariaDB',binlog:0,connectionId:4};
    await assert.rejects(verifySession({query:async()=>[{...fields,instanceId:3306}]},database),code('IDENTIDADE'));
    await assert.rejects(verifySession({query:async sql=>sql.startsWith('SELECT')?[fields]:[]},database),code('SESSAO_TLS'));
  });

  it('para na primeira falha e conserva a evidência de início sem registrar conclusão', async () => {
    const fields={db:database,principal:'seaf_hml_ddl_test@127.0.0.1',port:3307,instanceId:330700,
      bindAddress:'127.0.0.1',dataDirectory:HML_DB_DIRECTORY,version:'10.11.16-MariaDB',binlog:0,connectionId:4};
    const grant='CREATE ON seaf\\_gestao\\_hml\\_test.*';
    const events=[];
    const sqlCalls=[];
    const connection={async query(sql){
      sqlCalls.push(sql);
      if(sql.includes('CURRENT_USER() AS principal')) return [fields];
      if(sql.startsWith('SHOW SESSION')) return [{Variable_name:'Ssl_cipher',Value:'test-cipher'},{Variable_name:'Ssl_version',Value:'TLSv1.3'}];
      if(sql==='SHOW DATABASES') return [{Database:database},{Database:'information_schema'}];
      if(sql.startsWith('SHOW GRANTS')) return [{Grant:'GRANT USAGE ON *.* TO fixture REQUIRE SSL'},{Grant:'GRANT '+grant+' TO fixture'}];
      if(sql.includes('GET_LOCK')) return [{acquired:1}];
      if(sql.includes('IS_USED_LOCK')) return [{id:4}];
      if(sql.includes('information_schema.TABLES')) return [];
      if(sql==='STEP ONE') throw new Error('sintético');
      return {};
    }};
    const plan=[{name:'fixture',sha256:'0'.repeat(64),statements:['STEP ONE','STEP TWO']}];
    const context={database,mode:'Executar'};
    const {envelope,trust,now}=signedFixture(context,[grant]);
    await assert.rejects(runDatabaseMigration({connection,database,plan,approval:{},mode:'Executar',
      audit:event=>events.push(event)}),code('APROVACAO_PENDENTE'));
    assert.equal(sqlCalls.length,0);
    const approval=verifyApproval(envelope,trust,context,now);
    await assert.rejects(runDatabaseMigration({connection,database,plan,approval,mode:'Executar',
      audit:event=>events.push(event)}),/sintético/);
    assert.ok(events.some(event=>event.state==='statement-start'));
    assert.ok(events.every(event=>event.state!=='migration-ok'));
    assert.ok(sqlCalls.some(sql=>sql.includes('RELEASE_LOCK')));
    assert.ok(!sqlCalls.includes('STEP TWO'));
    assert.ok(sqlCalls.every(sql=>!sql.startsWith('UPDATE _prisma_migrations')));
  });

  it('CLI real recusa execução antes de ler credencial ou conectar quando a confiança não foi registrada', () => {
    const entry=new URL('../../../scripts/hml-migration.mjs',import.meta.url);
    const result=spawnSync(process.execPath,[fileURLToPath(entry),'--mode','Executar','--database',database],
      {input:'{"password":"fixture-must-not-appear"}',encoding:'utf8'});
    assert.equal(result.status,1);
    assert.match(result.stderr,/APROVACAO_PENDENTE/);
    assert.doesNotMatch(result.stderr,/fixture-must-not-appear/);
  });
});

it('TLS local valida CA e SAN e rejeita certificado vencido, inválido, não confiável e de outro IP', async t => {
  const windowsOpenSSL='C:/xampp/apache/bin/openssl.exe';
  const openssl=process.env.OPENSSL_BIN ?? (existsSync(windowsOpenSSL) ? windowsOpenSSL : 'openssl');
  const directory=mkdtempSync(path.join(os.tmpdir(),'fluxo-hml-test-tls-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const config=path.join(directory,'openssl.cnf');
  writeFileSync(config,'[req]\ndistinguished_name=dn\n[dn]\n');
  const run=(...args)=>execFileSync(openssl,args,{cwd:directory,env:{...process.env,OPENSSL_CONF:config},stdio:'pipe',windowsHide:true});
  for(const ca of ['trusted','untrusted']) {
    run('req','-x509','-newkey','rsa:2048','-nodes','-subj','/CN='+ca,'-days','2','-addext','basicConstraints=critical,CA:TRUE','-keyout',ca+'.key','-out',ca+'.pem');
  }
  run('req','-new','-newkey','rsa:2048','-nodes','-subj','/CN=HML example','-keyout','leaf.key','-out','leaf.csr');
  for(const [i,name,ip] of [[1,'valid','127.0.0.1'],[2,'wrong','127.0.0.2']]) {
    writeFileSync(path.join(directory,'san.cnf'),'subjectAltName=IP:'+ip+'\n');
    run('x509','-req','-in','leaf.csr','-CA','trusted.pem','-CAkey','trusted.key','-set_serial',String(i),'-days','2','-extfile','san.cnf','-out',name+'.pem');
  }
  writeFileSync(path.join(directory,'index.txt'),'');
  writeFileSync(path.join(directory,'serial.txt'),'10\n');
  writeFileSync(path.join(directory,'san.cnf'),'subjectAltName=IP:127.0.0.1\n');
  writeFileSync(path.join(directory,'ca.cnf'),[
    '[ca]','default_ca=fixture_ca','[fixture_ca]','certificate=trusted.pem','private_key=trusted.key',
    'database=index.txt','new_certs_dir=.','serial=serial.txt','default_md=sha256','policy=fixture_policy',
    '[fixture_policy]','commonName=supplied',
  ].join('\n'));
  run('ca','-batch','-config','ca.cnf','-in','leaf.csr','-out','expired.pem','-notext',
    '-startdate','20200101000000Z','-enddate','20200102000000Z','-extfile','san.cnf');
  const attempt=async (name,ca)=>{
    const server=createServer({key:readFileSync(path.join(directory,'leaf.key')),cert:readFileSync(path.join(directory,name+'.pem'))},
      socket=>socket.end());
    const listening=once(server,'listening');
    server.listen(0,'127.0.0.1');
    await listening;
    try {
      const options=connectionOptions(fixtureUrl,database,{DB_TRANSPORT:'tls',DB_TLS_CA_FILE:path.join(directory,ca+'.pem')});
      const socket=connect({...options.ssl,host:'127.0.0.1',port:server.address().port});
      try { await once(socket,'secureConnect'); return socket.getProtocol(); }
      finally { socket.destroy(); }
    } finally { await new Promise(resolve=>server.close(resolve)); }
  };
  const valid = readFileSync(path.join(directory,'valid.pem'),'utf8');
  const corrupt = Buffer.from(valid.replace(/-----[^-]+-----|\s/g,''),'base64');
  corrupt[corrupt.length-1] ^= 1;
  writeFileSync(path.join(directory,'bad-signature.pem'),
    '-----BEGIN CERTIFICATE-----\n'+corrupt.toString('base64').match(/.{1,64}/g).join('\n')+'\n-----END CERTIFICATE-----\n');
  await assert.rejects(attempt('bad-signature','trusted'),code('CERT_SIGNATURE_FAILURE'));
  assert.match(await attempt('valid','trusted'),/^TLSv1\.[23]$/);
  await assert.rejects(attempt('wrong','trusted'),code('ERR_TLS_CERT_ALTNAME_INVALID'));
  await assert.rejects(attempt('expired','trusted'),code('CERT_HAS_EXPIRED'));
  await assert.rejects(attempt('valid','untrusted'),code('UNABLE_TO_VERIFY_LEAF_SIGNATURE'));
  writeFileSync(path.join(directory,'invalid.pem'),'not a certificate');
  await assert.rejects(attempt('valid','invalid'),code('DB_CA_INVALID'));
});
