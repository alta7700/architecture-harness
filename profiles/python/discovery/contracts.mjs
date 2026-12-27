import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { digest } from '../node_modules/architecture-harness/dist/core/public.js';

import { precision } from './precision.mjs';
const nextSchema = JSON.parse(readFileSync(new URL('returns.json',import.meta.url))).schema;
const root = import.meta.dirname;
const pin = JSON.parse(readFileSync(join(root,'consumer.json'))).schema;
const service = JSON.parse(readFileSync(join(root,'service.json'))).schema;
const receipt = doc => doc?.components?.schemas?.Receipt;
const published = doc => Object.entries(doc?.paths ?? {}).flatMap(([path, methods]) =>
  Object.keys(methods).map(m => m.toUpperCase() + ' ' + path));

// Deliberately small compatibility domain. Only the flat receipt may evolve.
// Do not send arbitrary OpenAPI, remote references or plugins to the generator.
function supported(doc, baseline) {
  const shape = structuredClone(doc);
  const model = receipt(shape);
  if (model?.type !== 'object' || !Array.isArray(model.required) || !model.properties ||
      !model.required.every(k => Object.hasOwn(model.properties,k))) return false;
  for (const [name,field] of Object.entries(model.properties)) {
    if ((field.format && field.type !== 'string') || !/^[a-z][a-z_0-9]*$/.test(name) || !['integer','string','boolean'].includes(field.type)
        || Object.keys(field).some(k => !['type','title','format','default'].includes(k))
        || (Object.hasOwn(field,'default') && (typeof field.default !== 'string' || !/^[a-z]+$/.test(field.default)))
        || (field.format && field.format !== 'date-time')
        || !/^[A-Za-z0-9 ]+$/.test(field.title)) return false;
  }
  shape.components.schemas.Receipt = receipt(pin);
  return digest(shape) === digest(baseline);
}

// RFC 3339 timestamps in the reference subset require an explicit UTC offset.
// Date.parse alone normalizes impossible calendar dates.
function dateTime(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[Zz]|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match) return false;
  const [,year,month,day,hour,minute,second,offsetHour,offsetMinute] = match.map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [0,31,leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31];
  if (day < 1 || !(day <= days[month]) || hour > 23 || minute > 59 || second > 60 ||
      offsetHour > 23 || offsetMinute > 59) return false;
  return second === 60 ? undefined : true;
}

export function validateReceipt(body, model, fail, gap) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    fail('Expected a JSON receipt object');
    return;
  }
  for (const [key,field] of Object.entries(model.properties)) {
    if (!Object.hasOwn(body,key)) {
      if (model.required.includes(key)) fail('Missing HTTP response field ' + key);
      continue;
    }
    const value = body[key];
    const valid = field.type === 'integer' ? Number.isInteger(value) : typeof value === field.type;
    if (!valid) fail('Invalid HTTP response type for ' + key + ', expected ' + field.type);
    else if (field.type === 'integer' && !Number.isSafeInteger(value)) gap('Unresolved HTTP integer ' + key);
    else if (field.format === 'date-time') {
      const checked = dateTime(value);
      if (checked === undefined) gap('Unresolved leap second for ' + key);
      else if (!checked) fail('Invalid HTTP date-time for ' + key);
    }
  }
}

function compare(previous, doc, fail) {
  for (const key of receipt(previous)?.required ?? []) {
    const model = receipt(doc);
    const before = receipt(previous).properties[key], now = model?.properties?.[key];
    if (!model?.required?.includes(key) || !now || before.type !== now.type || before.format !== now.format)
      fail('Lost response guarantee ' + key);
  }
  for (const operation of published(previous)) {
    const [verb,path]=operation.split(' ');
    const old = previous.paths[path][verb.toLowerCase()];
    const next = doc?.paths?.[path]?.[verb.toLowerCase()];
    if (old && !next) fail('Missing published ' + operation);
    if (old && next) {
      for (const key of ['operationId','parameters','requestBody','responses'])
        if (digest([old[key]]) !== digest([next[key]])) fail('Changed operation contract ' + key);
    }
  }
  for (const key of Object.keys(previous.components.schemas).filter(k=>k!=='Receipt'))
      if (digest([previous.components?.schemas?.[key]]) !== digest([doc.components?.schemas?.[key]]))
        fail('Changed schema ' + key);
}

export function contracts(plan, before, after) {
  const gaps = [], findings = [], variants = {}, covered = [];
  const generated = new Map();
  const baseline=plan.service ? service : pin;
  const expected=Object.values(plan.intent.inputs);
  for (const name of plan.variants) {
    const gap = reason => gaps.push(name + ': ' + reason);
    const fail = reason => findings.push({ rule:'EVD-01', severity:'error', location:name,
      reason, id:'EVD-01:' + digest([name,reason]) });
    const live = after.observations[name];
    const composed = after.inventory[name];
    const routes = live?.traces[0]?.registrations ?? composed?.registrations ?? [];
    const doc = live?.export.body ?? composed?.schema;
    const previous = before.observations[name]?.export.body;
    const record = variants[name] = { published: published(doc), routes: [], schemaSha256:digest(doc ?? null) };
    if (!composed || !live || !previous) gap('missing composition, live response or base');
    if (live && composed && (digest(composed.schema) !== digest(doc) ||
        digest(composed.registrations) !== digest(routes))) fail('Composition and HTTP export disagree');
    if (live && live.traces.some(t => digest(t.registrations) !== digest(routes)))
      fail('Registration changed across requests');
    const seen = new Set();
    for (const route of routes) {
      const op = route.operation;
      if (!op || seen.has(op)) {
        gap('unsupported or ambiguous registration ' + (op ?? route.unsupported));
        continue;
      }
      seen.add(op);
      const owner = route.endpoint.path.match(/^[\w]+\/modules\/(\w+)\//)?.[1] ?? null;
      const exercised = live?.traces.slice(1).filter(t => t.operation === op &&
        t.calls.some(c => digest(c) === digest(route.endpoint))).length ?? 0;
      const exposure = route.published ? 'published' : 'hidden';
      record.routes.push({ operation:op, owner, exposure, exercised, required:true });
      if (!owner) gap('unresolved owner ' + op);
      if (!exercised) gap('missing invocation ' + op);
      if (after.fixture && (!route.published || !expected.some(i=>i.operation===op && i.owner===owner)))
        fail('Outside planned exposure: ' + exposure + ' ' + op);
      if (route.published !== record.published.includes(op)) fail('Registration and export differ for ' + op);
    }
    for (const op of record.published)
      if (!seen.has(op)) fail('Published without registration ' + op);
    for (const {operation} of expected) if (after.fixture && !seen.has(operation)) gap('missing mandatory registration ' + operation);
    if (!live) continue;
    if (live.export.status !== 200 || live.response.status !== 201) fail('Unexpected HTTP result');
    for (const {operation} of expected) {
      const bound = routes.find(r=>r.operation===operation)?.bindings ?? {};
      if(live.traces.filter(t=>t.operation===operation &&
        Object.values(bound).some(h=>t.calls.some(c=>digest(h)===digest(c)))).length!==2)
        gap('missing real consumer execution '+operation);
    }
    if (plan.service) {
      const item={ ...live.response.body, returned_at:null, title:null };
      const expectedPage={items:[item],total:1};
      for(const response of [live.listing,live.list?.wire]) {
        if(!response) gap('missing list response');
        else if(response.status!==200 || digest(response.body)!==digest(expectedPage))
          fail('Unexpected authenticated page');
      }
      if(!live.list?.caller || live.list.caller.status!==200 || live.list.caller.total!==1 ||
          live.list.caller.title!==null) gap('missing verified list caller');
    }
    if (!live.caller) gap('missing real consumer execution');
    else if (live.caller.status !== 201 || live.caller.id !== live.response.body?.loan_id ||
        live.caller.reader !== 'ada') fail('Consumer received a different receipt');
    if (!live.wire) gap('Missing consumer wire response');
    const invalid = new Set();
    for (const response of [live.response,live.wire]) {
      if (response?.status !== 201) continue;
      validateReceipt(response.body,receipt(pin),reason => invalid.add(reason),gap);
      if (supported(doc,baseline)) {
        // Preserve the independent reference guarantees even on a narrower export.
        const current = receipt(doc);
        const extra = Object.fromEntries(Object.entries(current.properties)
          .filter(([key,spec]) => digest([spec]) !== digest([receipt(pin).properties[key]])));
        validateReceipt(response.body,{ ...current, properties:extra },reason => invalid.add(reason),gap);
      }
    }
    invalid.forEach(fail);
    compare(baseline,doc,fail);
    if (previous && supported(previous,baseline) && digest(previous) !== digest(pin)) compare(previous,doc,fail);
    if (!supported(previous,baseline)) gap('unsupported base OpenAPI shape');
    const returning=!!plan.intent.transition;
    if(returning) {
      const receipt={operation:'return',loan_id:String(live.response.body.loan_id),reader:'ada',copy_id:'book'};
      for (const result of [live.direct,live.return?.wire])
        if(result?.status!==200 || digest(result.body)!==digest(receipt)) fail('Wrong return wire receipt');
      if(live.return?.caller?.status!==200 || live.return.caller.id!==receipt.loan_id ||
          digest(live.return.caller.receipt)!==digest(receipt)) fail('Wrong typed return');
      const path=plan.intent.inputs.return.operation.split(' ')[1].replace('{loanId}',receipt.loan_id);
      if(live.traces.filter(t=>t.wirePath===path).length!==2) gap('Missing exact return path');
      if (!live.precision || live.precision.length!==16) gap('Missing exact ID observations');
      else try { precision(live.precision,plan.intent.inputs); } catch { fail('Incorrect ID or adjacent loan effect'); }
    }
    if (returning ? digest(doc)!==digest(nextSchema) : !supported(doc,baseline)) {
      gap('unsupported OpenAPI shape');
      continue;
    }
    try {
      if (!generated.has(record.schemaSha256)) {
        const result = JSON.parse(execFileSync(process.execPath,[join(root,'client.mjs'),'check',returning?'returns':plan.service?'service':'consumer'],{
          cwd:root, input:JSON.stringify(doc), timeout:45000, stdio:'pipe', env:{PATH:process.env.PATH}
        }));
        generated.set(record.schemaSha256,result);
      }
      record.client = generated.get(record.schemaSha256);
      if (record.client.stale.length) fail('Stale generated client: ' + record.client.stale.join(', '));
      if (record.client.exit !== 0) fail('Consumer typecheck failed');
      covered.push(name);
    } catch {
      gap('missing Hey API generation or TypeScript result');
    }
  }
  for (const item of Object.values(variants))
    for (const r of item.routes) r.configurationOnly = Object.values(variants)
      .some(v => !v.routes.some(other => other.operation === r.operation));
  return { gaps, findings, covered, variants };
}
