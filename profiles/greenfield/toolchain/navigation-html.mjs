import { parse } from 'parse5';

export function inspectHtml(html) {
  const scripts = [];
  let htmlBase = false;
  const containers = new Map();
  function collect(node) {
    if ('tagName' in node) {
      if (node.tagName === 'template' || node.tagName === 'noscript') return;
      const id = node.attrs.find((a) => a.name === 'id')?.value;
      if (id) containers.set(id, 1 + (containers.get(id) ?? 0));
      if (node.tagName === 'base') htmlBase = true;
      if (node.tagName === 'script' && node.attrs.find((a) => a.name === 'type')?.value === 'module')
        scripts.push(node.attrs.find((a) => a.name === 'src')?.value ?? '');
    }
    if ('childNodes' in node) node.childNodes.forEach(collect);
  }
  collect(parse(html));
  return { scripts, htmlBase, containers };
}
