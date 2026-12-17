import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';

function run(command, args) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: 'inherit', shell: false });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${command} exited with code ${code ?? 'unknown'}`));
    });
  });
}

const powershell = isWindows ? 'powershell.exe' : 'pwsh';
await run(powershell, [
  '-NoProfile',
  '-ExecutionPolicy',
  'Bypass',
  '-File',
  resolve(root, 'scripts', 'start-local-mysql.ps1'),
]);

const npm = isWindows ? 'npm.cmd' : 'npm';
const services = spawn(npm, ['run', 'dev:services'], {
  cwd: root,
  stdio: 'inherit',
  // Windows needs a shell to launch npm.cmd; Unix still works with npm.
  shell: isWindows,
});

const shutdown = () => {
  if (!services.killed) services.kill('SIGINT');
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

services.once('error', (error) => {
  console.error('Unable to start the API and frontend:', error.message);
  process.exitCode = 1;
});
services.once('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0));
});
