#!/usr/bin/env node
/**
 * Controllo statico di coerenza del frontend (zero token LLM).
 *
 * Modalità predefinita: consultiva (esce sempre con 0), con due gruppi:
 * - Errori: regole dure (niente confirm/alert/prompt del browser; <Azione> sempre con etichetta)
 * - Avvisi: punti da controllare (colori hex scritti a mano, più di un btn-primary nella stessa vista,
 *           segmentati .seg con più di 3 opzioni)
 *
 * Passare --strict per uscire con codice 1 in presenza di Errori.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, '../src');
const strict = process.argv.includes('--strict');

const errori = [];
const avvisi = [];

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'prova') continue;
      out.push(...walk(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function rel(file) {
  return path.relative(path.resolve(__dirname, '..'), file).replace(/\\/g, '/');
}

function lineOf(text, index) {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (text.charCodeAt(i) === 10) line++;
  }
  return line;
}

function stripComments(code) {
  return code
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const files = walk(srcRoot).filter(
  (f) => (f.endsWith('.svelte') || f.endsWith('.ts')) && !f.endsWith('.test.ts')
);

/**
 * Conta il massimo numero di occorrenze di `btn-primary` contemporaneamente visibili nel template,
 * distinguendo i rami mutuamente esclusivi `{#if ...}{:else if ...}{:else}...{/if}` (max tra rami, somma in sequenza).
 */
function maxBtnPrimaryVisibili(template) {
  const tokenRe = /\{#if\b[^}]*\}|\{:else(?:\s+if\b[^}]*)?\}|\{\/if\}|\bbtn-primary\b/g;
  // Ogni frame sulla pila rappresenta un blocco: { rami: [ { count, lines } ] }
  const stack = [{ rami: [{ count: 0, lines: [] }] }];
  let t;
  while ((t = tokenRe.exec(template)) !== null) {
    const tok = t[0];
    if (tok === 'btn-primary') {
      const cur = stack[stack.length - 1].rami.at(-1);
      cur.count++;
      cur.lines.push(lineOf(template, t.index));
    } else if (tok.startsWith('{#if')) {
      stack.push({ rami: [{ count: 0, lines: [] }] });
    } else if (tok.startsWith('{:else')) {
      if (stack.length > 1) stack[stack.length - 1].rami.push({ count: 0, lines: [] });
    } else if (tok === '{/if}') {
      if (stack.length > 1) {
        const blocco = stack.pop();
        const peggiore = blocco.rami.reduce((best, r) => (r.count > best.count ? r : best), { count: 0, lines: [] });
        const parent = stack[stack.length - 1].rami.at(-1);
        parent.count += peggiore.count;
        parent.lines.push(...peggiore.lines);
      }
    }
  }
  while (stack.length > 1) {
    const blocco = stack.pop();
    const peggiore = blocco.rami.reduce((best, r) => (r.count > best.count ? r : best), { count: 0, lines: [] });
    const parent = stack[stack.length - 1].rami.at(-1);
    parent.count += peggiore.count;
    parent.lines.push(...peggiore.lines);
  }
  return stack[0].rami[0];
}

for (const file of files) {
  const raw = fs.readFileSync(file, 'utf8');
  const clean = stripComments(raw);
  const relPath = rel(file);
  const isSvelte = file.endsWith('.svelte');
  const isDemo = relPath.startsWith('src/demo/');
  const isRoute = relPath.startsWith('src/routes/') || relPath.startsWith('src/famiglie/');

  // 1. ERRORE: window.confirm / confirm / alert / prompt del browser
  const dialogRe = /\b(?:window\.)?(confirm|alert|prompt)\s*\(/g;
  let m;
  while ((m = dialogRe.exec(clean)) !== null) {
    // Evita metodi di oggetti come `qualcosa.confirm(` o definizioni `function confirm(`
    const before = clean.slice(Math.max(0, m.index - 20), m.index);
    if (/(?:\.\s*|function\s+|async\s+)$/.test(before) && !before.endsWith('window.')) continue;
    errori.push(`${relPath}:${lineOf(clean, m.index)} — chiamata a ${m[1]}() del browser (usare conferma a due tocchi o MessaggioBlocco)`);
  }

  if (!isSvelte) continue;

  // Markup del solo template (esclude <script> e <style>, così generics TS come $state<Azione> non scattano)
  const template = clean
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, (x) => x.replace(/[^\n]/g, ' '))
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, (x) => x.replace(/[^\n]/g, ' '));

  // 2. ERRORE: <Azione ...> senza etichetta
  const azioneRe = /<Azione\b([\s\S]*?)(?:\/>|>)/g;
  while ((m = azioneRe.exec(template)) !== null) {
    const attrs = m[1];
    if (!/\betichetta\s*=|\{\s*etichetta\s*\}|\{\.\.\./.test(attrs)) {
      errori.push(`${relPath}:${lineOf(template, m.index)} — <Azione> senza prop etichetta`);
    }
  }

  // 3. AVVISO: colori hex scritti a mano nei blocchi <style> (fuori da app.css e demo)
  if (!isDemo) {
    const styleRe = /<style\b[^>]*>([\s\S]*?)<\/style>/g;
    while ((m = styleRe.exec(clean)) !== null) {
      const styleBody = m[1];
      const baseOffset = m.index + m[0].indexOf(styleBody);
      const hexRe = /(?<![a-zA-Z0-9_-])#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g;
      let hm;
      while ((hm = hexRe.exec(styleBody)) !== null) {
        avvisi.push(`${relPath}:${lineOf(clean, baseOffset + hm.index)} — colore scritto a mano ${hm[0]} (usare un token del design system)`);
      }
    }
  }

  // 4. AVVISO: più di un btn-primary contemporaneamente visibile nella stessa schermata (routes / famiglie)
  if (isRoute) {
    const { count, lines } = maxBtnPrimaryVisibili(template);
    if (count > 1) {
      avvisi.push(`${relPath} — ${count} occorrenze di btn-primary contemporaneamente visibili (righe ${lines.join(', ')})`);
    }
  }

  // 5. AVVISO: selettore segmentato (.seg) con più di 3 pulsanti
  const segStartRe = /<([a-zA-Z0-9_-]+)\b[^>]*class\s*=\s*"[^"]*\bseg\b[^"]*"[^>]*>/g;
  while ((m = segStartRe.exec(template)) !== null) {
    const tag = m[1];
    const startIdx = m.index + m[0].length;
    const closeIdx = template.indexOf(`</${tag}>`, startIdx);
    if (closeIdx === -1) continue;
    const inner = template.slice(startIdx, closeIdx);
    // Salta se contiene {#each ...} (numero dinamico non noto staticamente)
    if (/\{#each\b/.test(inner)) continue;
    const buttons = (inner.match(/<button\b/g) || []).length;
    if (buttons > 3) {
      avvisi.push(`${relPath}:${lineOf(template, m.index)} — selettore .seg con ${buttons} opzioni (regola: massimo 3)`);
    }
  }
}

console.log(`Coerenza statica: ${files.length} file controllati · ${errori.length} errori · ${avvisi.length} avvisi`);

if (errori.length > 0) {
  console.log('\n[Errori — regole dure]');
  for (const e of errori) console.log(`  - ${e}`);
}

if (avvisi.length > 0) {
  console.log('\n[Avvisi — da verificare]');
  for (const a of avvisi) console.log(`  - ${a}`);
}

if (strict && errori.length > 0) {
  process.exit(1);
}
