import assert from 'node:assert/strict';
import test from 'node:test';
import { assembleLibrary } from '../../../apps/api/src/app/bootstrap/library.ts';
import { createHttpApp } from '../../../apps/api/src/app/http.ts';
import { databaseFixture } from '../../support/database.ts';
import { serveTestApp } from '../../support/server.ts';
import { launchBrowser } from '../../support/browser.ts';
test('the built React screen accepts two physical copies and shows both after reload', async (t) => {
  const db = await databaseFixture(t);
  const shelf = await db.shelf(2);
  const origin = await serveTestApp(t, createHttpApp(assembleLibrary(db.pool)));
  const browser = await launchBrowser(t);
  const page = await browser.newPage({ viewport: { width: 1180, height: 800 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(origin);
  const ids: string[] = [];
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: 'Принять экземпляр' }).click();
    const dialog = page.getByRole('dialog', { name: 'Приём экземпляра' });
    await dialog.getByLabel('Книга').selectOption('BK-101');
    await dialog.getByLabel('Полка').selectOption(shelf);
    const response = page.waitForResponse(
      (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/v1/copies'
    );
    await dialog.getByRole('button', { name: 'Принять', exact: true }).click();
    const created = await response;
    assert.equal(created.status(), 201);
    const { copyId } = await created.json();
    ids.push(copyId);
    await page.getByText(copyId, { exact: true }).waitFor();
  }
  assert.notEqual(ids[0], ids[1]);
  await page.reload();
  for (const id of ids) {
    const card = page.getByRole('listitem').filter({ has: page.getByText(id, { exact: true }) });
    await card.getByRole('heading', { name: 'Атлас тихих морей' }).waitFor();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: /C-03/ }).click();
  await page.getByRole('heading', { name: 'Город и архитектура' }).waitFor();
  await page.getByText(/из 4 мест/).waitFor();
  assert.equal(await page.getByText(ids[0], { exact: true }).count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(errors, []);
});
