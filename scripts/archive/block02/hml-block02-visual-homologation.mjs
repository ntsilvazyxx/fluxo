import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const credentials = JSON.parse(fs.readFileSync('.artifacts/hml-mariadb/tls-staging/SDD-HML-00-acessos-aplicacao.json', 'utf8'));
const out = path.resolve('.artifacts/hml-mariadb/block02-visual');
fs.mkdirSync(out, { recursive: true });
const report = { baseUrl: 'http://localhost:5174', database: 'seaf_hml_ref_block02', checks: [] };

async function loginPage(page, profile) {
  await page.goto('http://localhost:5174/login', { waitUntil: 'networkidle' });
  await page.getByRole('textbox', { name: 'E-mail' }).fill(credentials[profile].email);
  await page.getByLabel('Senha').fill(credentials[profile].password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForTimeout(5000);
  const url = page.url();
  if (!/\/kanban/.test(url)) {
    const text = await page.locator('body').innerText();
    await page.screenshot({ path: path.join(out, `${profile.toLowerCase()}-login-result.png`), fullPage: true });
    throw new Error(`Login visual ${profile} não redirecionou. URL=${url}. Texto=${text.slice(0,500)}`);
  }
}

const browser = await chromium.launch({
  headless: true,
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
});
try {
  for (const profile of ['ADMIN_MASTER', 'SECRETARY', 'MANAGER', 'TECHNICIAN']) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    await loginPage(page, profile);
    await page.screenshot({ path: path.join(out, `${profile.toLowerCase()}-desktop-kanban.png`), fullPage: true });
    assert((await page.url()).includes('/kanban'));
    report.checks.push({ name: `login visual ${profile} desktop`, passed: true });

    if (profile === 'SECRETARY') {
      await page.goto('http://localhost:5174/processos-e-prazos');
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: path.join(out, 'secretary-desktop-processos-e-prazos.png'), fullPage: true });
      await page.goto('http://localhost:5174/diligencias');
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: path.join(out, 'secretary-desktop-diligencias.png'), fullPage: true });
      await page.goto('http://localhost:5174/deliberacoes');
      await page.waitForLoadState('networkidle');
      await page.screenshot({ path: path.join(out, 'secretary-desktop-deliberacoes.png'), fullPage: true });
      report.checks.push({ name: 'telas administrativas Secretário visualizadas', passed: true });
    }

    if (profile === 'MANAGER') {
      const taskLink = page.locator('a[href*="/kanban/tarefas/"]').first();
      if (await taskLink.count()) {
        await taskLink.click();
        await page.waitForLoadState('networkidle');
        await page.screenshot({ path: path.join(out, 'manager-desktop-detalhe-administrativo.png'), fullPage: true });
        report.checks.push({ name: 'detalhe com painéis administrativos visualizado', passed: true });
      }
    }
    await context.close();
  }

  const mobileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mobile = await mobileContext.newPage();
  await loginPage(mobile, 'MANAGER');
  await mobile.screenshot({ path: path.join(out, 'manager-mobile-kanban.png'), fullPage: true });
  await mobile.goto('http://localhost:5174/diligencias');
  await mobile.waitForLoadState('networkidle');
  await mobile.screenshot({ path: path.join(out, 'manager-mobile-diligencias.png'), fullPage: true });
  const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(overflow, false);
  report.checks.push({ name: 'mobile 390px sem overflow horizontal', passed: true });
  await mobileContext.close();

  fs.writeFileSync(path.join(out, 'homologacao.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600 });
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
