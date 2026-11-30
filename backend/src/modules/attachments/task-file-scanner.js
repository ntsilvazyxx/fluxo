import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { AppError } from '../../shared/errors/app-error.js';

const failure = (code = 'TASK_FILE_SCAN_UNAVAILABLE') =>
  new AppError(503, code, 'Não foi possível verificar o anexo com segurança.');

export function createTaskFileScanner({
  command,
  databasePath,
  spawnProcess = spawn,
} = {}) {
  return {
    scan(filePath, { timeoutMs, maxBytes, signal }) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(failure());
        const windowsCommand = 'C:\\Program Files\\ClamAV\\clamscan.exe';
        const windowsDatabase = 'C:\\ProgramData\\ClamAV\\db';
        const executable = command ?? (process.env.CLAMSCAN_PATH ||
          (process.platform === 'win32' && existsSync(windowsCommand) ? windowsCommand : 'clamscan'));
        const signatures = databasePath ?? (process.env.CLAMAV_DB_PATH ||
          (process.platform === 'win32' && existsSync(windowsDatabase) ? windowsDatabase : undefined));
        const args = [
          '--stdout', '--alert-exceeds-max=yes', '--alert-encrypted=yes',
          `--max-filesize=${maxBytes}`, `--max-scansize=${Math.max(maxBytes, 64 * 1024 * 1024)}`,
          ...(signatures ? [`--database=${signatures}`] : []),
          filePath,
        ];
        let child;
        try {
          child = spawnProcess(executable, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        } catch {
          reject(failure());
          return;
        }
        let stdout = '';
        let stderr = false;
        let error;
        const stop = (cause) => {
          error ??= cause;
          child.kill('SIGKILL');
        };
        const abort = () => stop(failure());
        const timer = setTimeout(() => stop(failure('TASK_FILE_SCAN_TIMEOUT')), timeoutMs);
        signal?.addEventListener('abort', abort, { once: true });
        const dispose = () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', abort);
        };
        child.stdout.on('data', (chunk) => {
          if (stdout.length + chunk.length > 32_768) stop(failure());
          else stdout += chunk.toString();
        });
        child.stderr.on('data', () => { stderr = true; });
        child.once('error', () => { dispose(); reject(error ?? failure()); });
        child.once('close', (code) => {
          dispose();
          if (error) return reject(error);
          if (code === 1) return reject(new AppError(422, 'TASK_FILE_SCAN_BLOCKED', 'O arquivo foi bloqueado pela verificação de segurança.'));
          const lines = stdout.split(/\r?\n/);
          const conclusive = lines.includes(`${filePath}: OK`) &&
            /^Scanned files:\s+1\s*$/m.test(stdout) &&
            /^Infected files:\s+0\s*$/m.test(stdout) &&
            !/\b(?:error|warning|skipp?ed)\b/i.test(lines.filter((line) => line !== `${filePath}: OK`).join('\n'));
          if (code !== 0 || stderr || !conclusive) return reject(failure('TASK_FILE_SCAN_INCONCLUSIVE'));
          resolve({ result: 'CLEAN' });
        });
      });
    },
  };
}
