#!/bin/sh
# Pass the absolute path of the temporary npm installation described in A10.
set -eu
install_dir=${1:?expected temporary npm prefix}
probe_dir=$(mktemp -d "$install_dir/probe.XXXXXX")
cd "$probe_dir"
mkdir -p api web
cat > package.json <<'JSON'
{"name":"example","private":true,"workspaces":["api","web"]}
JSON
cat > api/package.json <<'JSON'
{"name":"example-api","devDependencies":{"typescript":"5.9.3"}}
JSON
cat > web/package.json <<'JSON'
{"name":"example-web","dependencies":{"react":"19.2.0"},"devDependencies":{"@react-router/dev":"8.5.1"}}
JSON
cat > api/index.ts <<'TS'
export const read = (n: number) => { console.log(n); debugger; return n; };
TS
cat > web/index.tsx <<'TSX'
export const Panel = (p: {label: string}) => { console.log(p.label); alert(p.label); return <p>{p.label}</p>; };
TSX
cat > profile.mjs <<'JS'
export default { rules: { 'no-console': 'warn' } };
JS
cat > eslint.config.mjs <<'JS'
import parser from '@typescript-eslint/parser';
import profile from './profile.mjs';
export default [
  { files: ['**/*.{ts,tsx}'], languageOptions: { parser }, rules: { 'no-debugger': 'error' } },
  profile,
  { files: ['web/**/*.tsx'], rules: { 'no-console': 'off', 'no-alert': 'error' } },
];
JS
cp eslint.config.mjs project-before.txt
inspect() {
  for file in api/index.ts web/index.tsx; do
    "$install_dir/node_modules/.bin/eslint" --print-config "$file" > effective.json
    node -e "const r=require('./effective.json').rules;console.log(process.argv[1],['no-debugger','no-console','no-alert'].map(k=>r[k]?.[0]??'-').join('/'))" "$file"
  done
  result=0
  "$install_dir/node_modules/.bin/eslint" -f json api/index.ts web/index.tsx > lint.json || result=$?
  [ "$result" -eq 1 ]
  node -e "for(const f of require('./lint.json'))console.log(f.filePath.split('/').slice(-2).join('/'), f.messages.map(m=>[m.ruleId,m.severity]).sort())"
}
inspect
cat > profile.mjs <<'JS'
export default { rules: { 'no-console': 'error' } };
JS
cmp project-before.txt eslint.config.mjs
inspect
detect() {
  result=0
  "$install_dir/node_modules/.bin/knip" --debug --no-progress > detect.log 2>&1 || result=$?
  [ "$result" -eq 1 ]
  awk '/^\[(api|web)\] Enabled plugins$/ {print; getline; print}' detect.log
}
detect
cat > web/package.json <<'JSON'
{"name":"example-web","dependencies":{"react":"19.2.0"}}
JSON
detect
