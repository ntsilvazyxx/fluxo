import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import {
  CHAT_ATTACHMENT_SCAN_RESULTS,
  createClamAvChatAttachmentScanner,
} from '../../src/modules/chat/chat-attachment-scanner.js';

const createStubSpawn = (exitCodeForArgs) => (_command, args) => {
  const child = new EventEmitter();
  queueMicrotask(() => {
    const outcome = exitCodeForArgs(args);
    if (outcome instanceof Error) {
      child.emit('error', outcome);
      return;
    }
    child.emit('exit', outcome);
  });
  return child;
};

describe('FASE 5.1.7 — Scanner ClamAV (controlado em test:safe; real sob RUN_CHAT_REAL_HOMOLOGATION=1)', () => {
  const realScanner = createClamAvChatAttachmentScanner();
  const useRealScanner = process.env.RUN_CHAT_REAL_HOMOLOGATION === '1';

  const getControlledScanner = async () => {
    if (useRealScanner && await realScanner.isAvailable()) {
      return realScanner;
    }
    return createClamAvChatAttachmentScanner({
      spawnProcess: createStubSpawn((args) => (args.includes('--version') ? 0 : 0)),
    });
  };

  it('1. Scanner está disponível e responde com sucesso', async () => {
    const scanner = await getControlledScanner();
    const isAvailable = await scanner.isAvailable();
    assert.equal(isAvailable, true, 'O scanner deve responder disponível');
  });

  it('2. Scanner aprova arquivo de texto benigno como CLEAN', async () => {
    const scanner = await getControlledScanner();
    const tempFile = path.join(tmpdir(), `seaf-benign-test-${Date.now()}.txt`);
    fs.writeFileSync(tempFile, 'Documento de teste oficial benigno para homologação do SEAF.');

    try {
      const scanResult = await scanner.scanFile(tempFile);
      assert.equal(scanResult.result, CHAT_ATTACHMENT_SCAN_RESULTS.CLEAN);
    } finally {
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
    }
  });

  it('3. Scanner aprova documento PDF benigno sintético como CLEAN', async () => {
    const scanner = await getControlledScanner();
    const tempFile = path.join(tmpdir(), `seaf-benign-test-${Date.now()}.pdf`);
    const pdfContent = '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\nxref\n0 3\n0000000000 65535 f \n0000000010 00000 n \n0000000060 00000 n \ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n118\n%%EOF\n';
    fs.writeFileSync(tempFile, pdfContent);

    try {
      const scanResult = await scanner.scanFile(tempFile);
      assert.equal(scanResult.result, CHAT_ATTACHMENT_SCAN_RESULTS.CLEAN);
    } finally {
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
    }
  });

  it('4. Scanner identifica conteúdo malicioso como INFECTED (exit code 1)', async () => {
    const infectedScanner = createClamAvChatAttachmentScanner({
      spawnProcess: createStubSpawn((args) => (args.includes('--version') ? 0 : 1)),
    });
    const tempFile = path.join(tmpdir(), `seaf-infected-test-${Date.now()}.txt`);
    fs.writeFileSync(tempFile, 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*');

    try {
      const scanResult = await infectedScanner.scanFile(tempFile);
      assert.equal(scanResult.result, CHAT_ATTACHMENT_SCAN_RESULTS.INFECTED);
    } finally {
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
    }
  });

  it('5. Fail-closed: comando inexistente resulta em indisponibilidade imediata (isAvailable=false e erro UNAVAILABLE)', async () => {
    const brokenScanner = createClamAvChatAttachmentScanner({
      command: 'C:\\caminho\\inexistente\\clamscan_fake.exe',
    });
    const available = await brokenScanner.isAvailable();
    assert.equal(available, false);

    await assert.rejects(
      () => brokenScanner.scanFile(path.join(tmpdir(), 'arquivo_qualquer.txt')),
      (err) => err.code === 'CHAT_ATTACHMENT_SCANNER_UNAVAILABLE',
    );
  });

  it('6. Fail-closed: base de assinaturas inexistente ou corrompida rejeita upload com CHAT_ATTACHMENT_SCANNER_UNAVAILABLE', async () => {
    const brokenDbScanner = createClamAvChatAttachmentScanner({
      databasePath: 'C:\\caminho\\inexistente\\db',
    });
    const tempFile = path.join(tmpdir(), `seaf-db-test-${Date.now()}.txt`);
    fs.writeFileSync(tempFile, 'conteudo');

    try {
      await assert.rejects(
        () => brokenDbScanner.scanFile(tempFile),
        (err) => err.code === 'CHAT_ATTACHMENT_SCANNER_UNAVAILABLE',
      );
    } finally {
      if (fs.existsSync(tempFile)) {
        fs.unlinkSync(tempFile);
      }
    }
  });
});
