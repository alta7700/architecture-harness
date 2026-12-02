import type { TestContext } from 'node:test';
import { chromium } from 'playwright';

export async function launchBrowser(t: TestContext) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  return browser;
}
