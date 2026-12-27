import { isDeepStrictEqual } from 'node:util';

export function pointer(doc, fragment) {
  if (!fragment.startsWith('#/')) throw Error('Unsupported or external reference ' + fragment);
  let current = doc;
  for (const segment of fragment.slice(2).split('/')) {
    if (/~(?![01])/.test(segment)) throw Error('Invalid JSON pointer ' + fragment);
    const key = segment.replaceAll('~1', '/').replaceAll('~0', '~');
    if (!current || !Object.hasOwn(current, key)) throw Error('Unresolved reference ' + fragment);
    current = current[key];
  }
  return current;
}
export function expand(value, doc, stack = new Set()) {
  if (!value || typeof value !== 'object') return value;
  if (Object.hasOwn(value, '$ref')) {
    if (Object.keys(value).length !== 1 || typeof value.$ref !== 'string' || stack.has(value.$ref))
      throw Error('Unsupported reference ' + value.$ref);
    return expand(pointer(doc, value.$ref), doc, new Set(stack).add(value.$ref));
  }
  if (Array.isArray(value)) return value.map((v) => expand(v, doc, stack));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expand(v, doc, stack)]));
}
const verbs = new Set(['get', 'head', 'post', 'patch', 'delete', 'put', 'options', 'trace']);
const schemaKeys = new Set([
  'type',
  'properties',
  'required',
  'items',
  'additionalProperties',
  'enum',
  'const',
  'minItems',
  'maxItems',
  'minLength',
  'maxLength',
  'pattern',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'format',
  'description',
  'title',
  'example',
  'examples',
  'default',
  'readOnly',
  'writeOnly',
  'deprecated'
]);
function schema(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.type !== 'string')
    throw Error('Unsupported or absent schema type');
  if (!['object', 'array', 'string', 'integer', 'number', 'boolean', 'null'].includes(value.type))
    throw Error('Unsupported schema type ' + value.type);
  const unknown = Object.keys(value).filter((k) => !schemaKeys.has(k));
  if (unknown.length) throw Error('Unsupported schema keywords: ' + unknown.join(', '));
  for (const key of ['minItems', 'maxItems']) {
    if (
      Object.hasOwn(value, key) &&
      (value.type !== 'array' || !Number.isSafeInteger(value[key]) || value[key] < 0)
    )
      throw Error('Invalid array bound ' + key);
  }
  if (value.type === 'array' && (!value.items || value.minItems > value.maxItems))
    throw Error('Missing array items or contradictory bounds');
  const result = {};
  for (const [k, v] of Object.entries(value)) {
    if (['description', 'title', 'example', 'examples', 'default', 'deprecated'].includes(k)) continue;
    if (k === 'properties') result[k] = Object.fromEntries(Object.entries(v).map(([n, p]) => [n, schema(p)]));
    else if (k === 'items') result[k] = schema(v);
    else if (k === 'additionalProperties' && typeof v !== 'boolean')
      throw Error('Unsupported additional property schema');
    else if (k === 'enum' || k === 'required') result[k] = [...v].sort();
    else result[k] = v;
  }
  return result;
}
function content(entry) {
  if (!entry?.content || Object.keys(entry.content).length !== 1 || !entry.content['application/json'])
    throw Error('Unsupported or absent response media type');
  return schema(entry.content['application/json'].schema);
}
function operations(doc, gaps) {
  if (doc.openapi !== '3.1.0' || !doc.paths) throw Error('Unsupported OpenAPI input');
  const result = new Map();
  for (const [path, methods] of Object.entries(doc.paths)) {
    if (!methods || typeof methods !== 'object' || Array.isArray(methods) || Object.hasOwn(methods, '$ref')) {
      gaps.push({ location: path, reason: 'Invalid OpenAPI path item' });
      for (const verb of verbs) result.set(verb.toUpperCase() + ' ' + path, null);
      continue;
    }
    for (const [method, raw] of Object.entries(methods)) {
      const key = method.toUpperCase() + ' ' + path;
      try {
        if (!verbs.has(method)) throw Error('Unsupported path operation: ' + method);
        const op = expand(raw, doc);
        result.set(key, {
          name: op.operationId,
          params: (op.parameters ?? [])
            .map((p) => ({
              name: p.name,
              in: p.in,
              required: !!p.required,
              schema: schema(p.schema)
            }))
            .sort((a, b) => (a.in + a.name).localeCompare(b.in + b.name)),
          body: op.requestBody && { required: !!op.requestBody.required, schema: content(op.requestBody) },
          responses: Object.fromEntries(
            Object.entries(op.responses).map(([status, r]) => [status, content(r)])
          )
        });
      } catch (error) {
        result.set(key, null);
        gaps.push({ location: key, reason: error.message });
      }
    }
  }
  return result;
}
function obligations(doc, gaps) {
  const result = [];
  for (const [name, value] of Object.entries(doc.operations ?? {})) {
    try {
      const op = expand(value, doc);
      if (op.mediaType !== 'application/json') throw Error('Unknown approved request media type');
      const params = Object.entries(op.params?.properties ?? {})
        .map(([key, v]) => ({
          name: key,
          in: 'path',
          required: op.params.required.includes(key),
          schema: schema(v)
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      result.push([
        op.method.toUpperCase() + ' ' + op.path,
        {
          name,
          params,
          body: op.body && { required: true, schema: schema(op.body) },
          responses: Object.fromEntries(
            Object.entries(op.responses).map(([status, v]) => [status, schema(v)])
          )
        }
      ]);
    } catch (error) {
      gaps.push({ location: name, reason: error.message });
    }
  }
  return result;
}
export function compareContracts(actual, baseline, feature, inventory) {
  const gaps = [...inventory.gaps],
    blocking = [];
  try {
    const current = operations(actual, gaps);
    const registered = new Set(inventory.routes.map((r) => r.key));
    for (const route of inventory.routes)
      if (!current.has(route.key))
        gaps.push({
          location: route.location,
          reason: 'Registered operation missing from rendered contract: ' + route.key
        });
    for (const [name, value] of current)
      if (value && !registered.has(name))
        gaps.push({ location: name, reason: 'Rendered operation missing from registration inventory' });
    for (const [key, expected] of [...operations(baseline, gaps), ...obligations(feature, gaps)]) {
      const observed = current.get(key);
      if (!expected || observed === null) continue;
      if (!observed) {
        if (!registered.has(key)) blocking.push({ location: key, reason: 'Required operation was removed' });
        continue;
      }
      for (const field of ['name', 'params', 'body'])
        if (!isDeepStrictEqual(observed[field], expected[field]))
          blocking.push({ location: key, reason: 'Changed public ' + field });
      for (const [status, s] of Object.entries(expected.responses))
        if (!isDeepStrictEqual(observed.responses[status], s))
          blocking.push({
            location: key + ' ' + status,
            reason: 'Missing or changed public response guarantee'
          });
    }
  } catch (error) {
    gaps.push({ location: 'OpenAPI', reason: error.message });
  }
  return { blocking, gaps };
}
