import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import type { Page } from 'playwright';
import { assembleLibrary } from '../../apps/api/src/app/bootstrap/library.ts';
import { createHttpApp } from '../../apps/api/src/app/http.ts';
import { launchBrowser } from './browser.ts';
import { databaseFixture } from './database.ts';
import { serveTestApp } from './server.ts';

type Operations = ReturnType<typeof assembleLibrary>;
export async function moveDesk(t: TestContext, instrument?: (storage: Operations['storage']) => void) {
  const db = await databaseFixture(t);
  const modules = assembleLibrary(db.pool);
  const third = await db.shelf(2);
  const source = await db.shelf(4),
    destination = await db.shelf(3),
    full = await db.shelf(1);
  async function accept(shelfId: string, bookId: string) {
    const intake = await modules.storage.acceptCopy(bookId, shelfId);
    assert.ok(intake.accepted);
    return intake.copy.copyId;
  }
  const selected = await accept(source, 'BK-101');
  const sibling = await accept(source, 'BK-101');
  const unrelated = await accept(full, 'BK-102');
  instrument?.(modules.storage);
  const origin = await serveTestApp(t, createHttpApp(modules));
  const browser = await launchBrowser(t);
  const page = await browser.newPage();
  page.setDefaultTimeout(7500);
  const posts: { copyId: string; expectedSourceShelfId: string; destinationShelfId: string }[] = [];
  page.on('request', (request) => {
    const match = /^\/v1\/copies\/([^/]+)\/move$/.exec(new URL(request.url()).pathname);
    if (request.method() === 'POST' && match) posts.push({ copyId: match[1], ...request.postDataJSON() });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  return { origin, page, posts, selected, sibling, unrelated, source, destination, full, third };
}

export function shelfButton(page: Page, shelfId: string) {
  return page
    .getByRole('navigation')
    .getByRole('button')
    .filter({ has: page.getByText(shelfId, { exact: true }).first() });
}

export async function assertCards(page: Page, shelfId: string, copies: string[]) {
  // A shelf query has completed once its occupancy matches the expected count.
  await shelfButton(page, shelfId).click();
  await page.getByRole('heading', { name: shelfId, exact: true }).waitFor();
  await page.getByText(new RegExp('^' + copies.length + ' из [0-9]+ мест$')).waitFor();
  const actual = await page
    .getByRole('list', { name: 'Экземпляры на полке' })
    .getByRole('listitem')
    .locator('.copy-id')
    .allTextContents();
  assert.deepEqual(actual.sort(), [...copies].sort());
}

export async function prepareMove(page: Page, copyId: string, destination: string) {
  const card = page.getByRole('listitem').filter({ has: page.getByText(copyId, { exact: true }) });
  await card.getByRole('button', { name: 'Перенести', exact: true }).click();
  await page.getByRole('combobox', { name: /^Куда перенести/ }).selectOption(destination);
}

export async function sendMove(page: Page, copyId: string, status: number) {
  const reply = page.waitForResponse(
    (r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/v1/copies/' + copyId + '/move'
  );
  await page.getByRole('button', { name: 'Подтвердить перенос' }).click();
  const response = await reply;
  assert.equal(response.status(), status);
  return response.json();
}
