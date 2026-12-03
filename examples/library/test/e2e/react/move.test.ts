/// <reference lib="es2024.promise" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { assertCards, moveDesk, prepareMove, sendMove, shelfButton } from '../../support/move-browser.ts';
import { witness } from '../../support/witness.ts';

test('Chromium moves the chosen copy, explains a full shelf and displays its sibling', async (t) => {
  const f = await moveDesk(t);
  const { page, source, destination, selected, sibling, unrelated, full } = f;
  await page.goto(f.origin + '/?shelf=' + source);
  await prepareMove(page, selected, full);
  assert.deepEqual(await sendMove(page, selected, 409), { code: 'SHELF_FULL' });
  await page.getByText(/нет свободных мест/).waitFor();
  await assertCards(page, source, [selected, sibling]);
  await assertCards(page, full, [unrelated]);
  await assertCards(page, source, [selected, sibling]);
  await prepareMove(page, selected, destination);
  const dialog = page.getByRole('dialog');
  await dialog.getByText(selected, { exact: true }).waitFor();
  await dialog.getByText(source, { exact: true }).waitFor();
  const sourceRead = page.waitForRequest((r) => new URL(r.url()).pathname === '/v1/shelves/' + source);
  const destinationRead = page.waitForRequest(
    (r) => new URL(r.url()).pathname === '/v1/shelves/' + destination
  );
  assert.deepEqual(await sendMove(page, selected, 200), { copyId: selected, shelfId: destination });
  await Promise.all([sourceRead, destinationRead]);
  await page.getByText('Экземпляр ' + selected + ' перенесён на полку ' + destination + '.').waitFor();
  await assertCards(page, destination, [selected]);
  await assertCards(page, source, [sibling]);
  await assertCards(page, full, [unrelated]);
  assert.deepEqual(f.posts, [
    { copyId: selected, expectedSourceShelfId: source, destinationShelfId: full },
    { copyId: selected, expectedSourceShelfId: source, destinationShelfId: destination }
  ]);
});

test('a stale card gets the stale-view message even when its intended destination is full', async (t) => {
  const f = await moveDesk(t);
  const { page, source, destination, selected, sibling, unrelated, full } = f;
  await page.goto(f.origin + '/?shelf=' + source);
  await prepareMove(page, selected, full);
  // A different librarian acts after the first librarian has observed the source.
  const newer = await page.request.post(f.origin + '/v1/copies/' + selected + '/move', {
    data: { expectedSourceShelfId: source, destinationShelfId: destination }
  });
  assert.equal(newer.status(), 200);
  assert.deepEqual(await sendMove(page, selected, 409), { code: 'COPY_MOVED' });
  await page.getByText(/Экземпляр уже перемещён/).waitFor();
  await assertCards(page, source, [sibling]);
  await assertCards(page, destination, [selected]);
  await assertCards(page, full, [unrelated]);
  assert.deepEqual(f.posts, [{ copyId: selected, expectedSourceShelfId: source, destinationShelfId: full }]);
});

test('reload during an unacknowledged move reconciles both shelves before an intentional second move', async (t) => {
  const committed = Promise.withResolvers<void>();
  const acknowledge = Promise.withResolvers<void>();
  const f = await moveDesk(t, (storage) => {
    const move = storage.moveCopy;
    let first = true;
    storage.moveCopy = async (...input) => {
      const result = await move(...input);
      if (first && result.accepted) {
        first = false;
        committed.resolve();
        await acknowledge.promise;
      }
      return result;
    };
  });
  const { page, source, destination, selected, sibling, unrelated, full } = f;
  try {
    await page.goto(f.origin + '/?shelf=' + source);
    await prepareMove(page, selected, destination);
    await page.getByRole('button', { name: 'Подтвердить перенос' }).click();
    await witness(committed.promise, 'real move commit before responding to Chromium');
    const pending = 'Перенос ' + selected + ' с ' + source + ' на ' + destination + ' не подтверждён.';
    let mode: 'failed' | 'both' | 'neither' | 'real' = 'failed';
    const freshReads = new Set<string>();
    await page.route('**/v1/shelves/*', async (route) => {
      const id = new URL(route.request().url()).pathname.split('/').pop()!;
      freshReads.add(id);
      if (mode === 'failed' && id === destination)
        return route.fulfill({ status: 500, json: { code: 'SERVICE_UNAVAILABLE' } });
      if ((mode === 'both' && id === source) || (mode === 'neither' && id === destination)) {
        const response = await route.fetch();
        const shelf = await response.json();
        if (mode === 'both') shelf.copies.push({ copyId: selected, bookId: 'BK-101' });
        else shelf.copies = shelf.copies.filter((copy: { copyId: string }) => copy.copyId !== selected);
        return route.fulfill({ response, json: shelf });
      }
      return route.continue();
    });
    await page.reload();
    await page.getByText(pending, { exact: false }).waitFor();
    await page.getByText(/Не удалось сверить полки/).waitFor();
    assert.deepEqual([...freshReads].sort(), [source, destination].sort());
    assert.equal(f.posts.length, 1);
    acknowledge.resolve();

    for (const contradictory of ['both', 'neither'] as const) {
      mode = contradictory;
      freshReads.clear();
      // Wait for this retry's completed GET, even if the previous retry showed the same warning.
      const reply = page.waitForResponse((r) => new URL(r.url()).pathname === '/v1/shelves/' + destination);
      await page.getByRole('button', { name: 'Обновить полки' }).click();
      await reply;
      await page.getByText(/Положение экземпляра неоднозначно/).waitFor();
      assert.deepEqual([...freshReads].sort(), [source, destination].sort());
      assert.equal(f.posts.length, 1);
    }
    mode = 'real';
    await page.getByRole('button', { name: 'Обновить полки' }).click();
    await page
      .getByText('По свежим данным экземпляр ' + selected + ' находится на полке ' + destination + '.')
      .waitFor();
    await assertCards(page, source, [sibling]);
    await assertCards(page, full, [unrelated]);
    await assertCards(page, destination, [selected]);
    assert.equal(f.posts.length, 1);
    await prepareMove(page, selected, source);
    assert.deepEqual(await sendMove(page, selected, 200), { copyId: selected, shelfId: source });
    assert.deepEqual(f.posts, [
      { copyId: selected, expectedSourceShelfId: source, destinationShelfId: destination },
      { copyId: selected, expectedSourceShelfId: destination, destinationShelfId: source }
    ]);
    await assertCards(page, source, [selected, sibling]);
    await assertCards(page, destination, []);
  } finally {
    acknowledge.resolve();
  }
});

test('a fresh third shelf can locate the copy after unconfirmed placement on neither requested shelf', async (t) => {
  const f = await moveDesk(t);
  const { page, selected, source, destination, third } = f;
  await page.goto(f.origin + '/?shelf=' + source);
  await prepareMove(page, selected, destination);
  await page.route(
    '**/v1/copies/*/move',
    async (route) => {
      const result = await route.fetch();
      assert.equal(result.status(), 200);
      const later = await page.request.post(f.origin + '/v1/copies/' + selected + '/move', {
        data: { expectedSourceShelfId: destination, destinationShelfId: third }
      });
      assert.equal(later.status(), 200);
      return route.fulfill({ status: 500, json: { code: 'SERVICE_UNAVAILABLE' } });
    },
    { times: 1 }
  );
  await sendMove(page, selected, 500);
  await page.getByText(/Положение экземпляра неоднозначно/).waitFor();
  await shelfButton(page, third).click();
  await page
    .getByText('По свежим данным экземпляр ' + selected + ' находится на полке ' + third + '.')
    .waitFor();
  assert.equal(f.posts.length, 1);
  await prepareMove(page, selected, destination);
  assert.deepEqual(await sendMove(page, selected, 200), { copyId: selected, shelfId: destination });
  assert.deepEqual(f.posts[1], {
    copyId: selected,
    expectedSourceShelfId: third,
    destinationShelfId: destination
  });
});

test('a tab that cannot persist its pending move sends no request', async (t) => {
  const f = await moveDesk(t);
  const { page, selected, source, destination } = f;
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage unavailable', 'QuotaExceededError');
    };
  });
  await page.goto(f.origin + '/?shelf=' + source);
  await prepareMove(page, selected, destination);
  await page.getByRole('button', { name: 'Подтвердить перенос' }).click();
  await page.getByText(/Перенос не отправлен/).waitFor();
  assert.deepEqual(f.posts, []);
  await page.getByRole('button', { name: 'Закрыть' }).click();
  await assertCards(page, source, [selected, f.sibling]);
  await assertCards(page, destination, []);
});

test('returning to a shelf cannot reuse a card before the new shelf read completes', async (t) => {
  const f = await moveDesk(t);
  const { page, source, destination, selected, sibling } = f;
  await page.goto(f.origin + '/?shelf=' + source);
  await assertCards(page, source, [selected, sibling]);
  const release = Promise.withResolvers<void>();
  function waitForRead(id: string) {
    return page.waitForRequest((r) => new URL(r.url()).pathname === '/v1/shelves/' + id);
  }
  await page.route('**/v1/shelves/*', async (route) => {
    await release.promise;
    await route.continue().catch(() => undefined);
  });
  try {
    await Promise.all([waitForRead(destination), shelfButton(page, destination).click()]);
    await Promise.all([waitForRead(source), shelfButton(page, source).click()]);
    assert.equal(await page.getByRole('button', { name: 'Перенести', exact: true }).count(), 0);
    assert.deepEqual(f.posts, []);
  } finally {
    release.resolve();
  }
  await prepareMove(page, selected, destination);
  await sendMove(page, selected, 200);
  assert.deepEqual(f.posts, [
    { copyId: selected, expectedSourceShelfId: source, destinationShelfId: destination }
  ]);
});
