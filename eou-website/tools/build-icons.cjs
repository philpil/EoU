const fs = require('node:fs');
const path = require('node:path');
let lucide;
try { lucide = require('lucide'); }
catch (error) {
  if (!process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES) throw error;
  lucide = require(path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'lucide'));
}
const names = ['menu', 'x', 'heart', 'compass', 'play', 'image', 'arrow-right', 'arrow-left', 'paw-print', 'gem', 'house', 'globe', 'flame', 'waves', 'sprout', 'zap', 'mountain', 'snowflake', 'feather', 'moon', 'map', 'plus', 'search', 'expand', 'swords', 'mail', 'arrow-up-right', 'external-link'];
const directory = path.join(__dirname, '../wordpress/echoes-of-unity/assets/icons');
fs.mkdirSync(directory, { recursive: true });
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');
for (const name of names) {
  const key = name.split('-').map(part => part[0].toUpperCase() + part.slice(1)).join('');
  const nodes = lucide.icons[key];
  if (!nodes) throw new Error(`Unknown Lucide icon ${name}`);
  const children = nodes.map(([tag, attributes]) => `<${tag} ${Object.entries(attributes).map(([key, value]) => `${key}="${escape(value)}"`).join(' ')}/>`).join('');
  fs.writeFileSync(path.join(directory, `${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${children}</svg>\n`);
}
console.log(`Built ${names.length} Lucide icons.`);
