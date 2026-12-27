import { dirname } from 'node:path';
import { digest, inside, safePath } from '../core/public.js';
import type { Policy } from '../core/public.js';

import type { NavigationContract, NavigationDocument } from '../core/public.js';
const label = (v: unknown) => typeof v === 'string' && v.trim() === v && v.length > 0 && v.length <= 120;
const id = (v: unknown) => typeof v === 'string' && /^[a-z][a-z0-9-]*$/.test(v);
const path = (v: unknown) =>
  typeof v === 'string' && /^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(?:\.[\w-]+)?$/.test(v);
const doc = (v: NavigationDocument | undefined) =>
  v && Number.isInteger(v.status) && v.status >= 100 && v.status < 600 && v.type === 'text/html';

function unknownDocument(value: NavigationContract['unknown'] | undefined) {
  if (value?.type === 'text/plain') return value.status === 404 && !Object.hasOwn(value, 'heading');
  return doc(value) && label(value?.heading);
}

export function navigationContract(policy: Policy) {
  const c = policy.greenfield?.navigation;
  if (c === undefined) return;
  const react = policy.greenfield?.workspaces.find((w) => w.role === 'react');
  if (
    !c ||
    !react ||
    c.version !== 1 ||
    c.workspace !== dirname(react.manifest) ||
    ![c.entry, c.routes].every((p) => safePath(p) && inside(p, react.root)) ||
    !safePath(c.build) ||
    !inside(c.build, c.workspace) ||
    !safePath(c.host) ||
    !id(c.target) ||
    !path(c.mount) ||
    !path(c.sentinel) ||
    c.sentinel.startsWith(c.mount + '/') ||
    c.sentinel === c.mount ||
    !doc(c.document) ||
    !unknownDocument(c.unknown) ||
    !c.missingAsset ||
    !Number.isInteger(c.missingAsset.status) ||
    c.missingAsset.status < 400 ||
    c.missingAsset.status > 599 ||
    !/^[a-z]+\/[a-z0-9.+-]+$/.test(c.missingAsset.type) ||
    c.missingAsset.type === 'text/html' ||
    ![c.unknown.path, c.missingAsset.path].every((p) => path(p) && p.startsWith(c.mount + '/')) ||
    !Array.isArray(c.pages) ||
    c.pages.length < 2 ||
    c.pages.some((p) => !id(p.id) || !path(p.path) || !label(p.link) || !label(p.heading)) ||
    ['id', 'path', 'link', 'heading'].some(
      (k) => new Set(c.pages.map((p) => p[k as keyof typeof p])).size !== c.pages.length
    ) ||
    !c.pages.some((p) => p.id === c.index) ||
    new Set([...c.pages.map((p) => c.mount + p.path), c.unknown.path, c.missingAsset.path]).size !==
      c.pages.length + 2 ||
    (c.session &&
      (!doc(c.session) ||
        ![c.session.heading, c.session.user, c.session.password, c.session.submit].every(label)))
  )
    throw Error('Invalid adopted React navigation contract');
  return { contract: c, contractSha256: digest(c), workspace: c.workspace, sourceRoot: react.root };
}
