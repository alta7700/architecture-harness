#!/usr/bin/env node
// Disposable acceptance adapter. The live service owns the migration and release state.
import { readFileSync } from 'node:fs';
const action = process.argv[2];
const input = JSON.parse(readFileSync(0, 'utf8'));
const base = process.env.HARNESS_TRIAL_URL;
if (!base?.startsWith('http://127.0.0.1:')) throw Error('A loopback rehearsal service is required');
if (action === 'publish') {
  input.bytes = readFileSync(input.archive).toString('base64');
  delete input.archive;
}
const publicRoute = action === 'observe' ? 'version' : action === 'smoke' ? 'features' : null;
const url = publicRoute ? base + '/' + input.target + '/' + publicRoute : base + '/control/' + action;
const result = await fetch(url, publicRoute ? {} : { method: 'POST', body: JSON.stringify(input) });
if (!result.ok) throw Error(await result.text());
const reply = await result.json();
if (action === 'smoke' && reply.runtime === 'workshop') {
  if (
    reply.deviceCreatedStatus !== 201 ||
    ![409, 422].includes(reply.duplicateDeviceStatus) ||
    reply.persistedDeviceStatus !== 'active' ||
    ![200, 404].includes(reply.queueInfoStatus)
  ) {
    throw Error('Workshop public operations failed');
  }
}
console.log(JSON.stringify(reply));
