#!/usr/bin/env node
// ft_journey MCP — pont entre le vault Obsidian « Knowledge » et le site Starlight ft_journey.
// Transport stdio : utilisable par Claude Code, OpenCode et WebStorm (AI Assistant / Junie).

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFrontmatter } from './frontmatter.js';
import { registerAuthoring } from './authoring.js';
import { registerVaultWriting } from './vault-writing.js';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VAULT = path.resolve(
  process.env.FT_VAULT_PATH ?? path.join(process.env.HOME, 'Workspace/notes/Knowledge'),
);
const SITE = path.resolve(process.env.FT_SITE_PATH ?? path.join(HERE, '..'));
const DOCS = path.join(SITE, 'src/content/docs');
const ASSETS = path.join(SITE, 'src/assets/vault');
const IGNORED_DIRS = new Set(['.obsidian', '.trash', '.git', 'node_modules', '99_System']);

// ---------- utilitaires ----------

function inside(root, rel) {
  const abs = path.resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + path.sep))
    throw new Error(`Chemin hors de ${root} : ${rel}`);
  return abs;
}

async function walk(dir, filter, out = []) {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.') || IGNORED_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) await walk(p, filter, out);
    else if (filter(e.name)) out.push(p);
  }
  return out;
}

const isMd = (n) => n.endsWith('.md');

export function slugify(s) {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'note'
  );
}

async function readNote(rel) {
  const abs = inside(VAULT, rel);
  const raw = await fs.readFile(abs, 'utf8');
  const { data, content } = parseFrontmatter(raw.replace(/^\uFEFF?\s*(?=---)/, '')); // tolère lignes vides avant le frontmatter
  return { abs, rel: path.relative(VAULT, abs), data: { ...data }, content, raw };
}

async function findVaultFile(name) {
  const base = path.basename(name);
  const files = await walk(VAULT, (n) => n === base || n === base + '.md');
  return files[0];
}

// Index des notes déjà publiées : chemin vault -> URL du site
async function publishedIndex() {
  const files = await walk(DOCS, (n) => /\.mdx?$/.test(n));
  const idx = [];
  for (const f of files) {
    const { data } = parseFrontmatter(await fs.readFile(f, 'utf8'));
    const rel = path.relative(DOCS, f).replace(/\.mdx?$/, '');
    const url = '/' + (rel === 'index' ? '' : rel.replace(/\/index$/, '') + '/');
    const entry = { file: path.relative(SITE, f), url, title: data.title };
    if (data.vault_source) {
      entry.mode = 'miroir';
      entry.source = data.vault_source;
    } else if (data.ft_sources) {
      entry.mode = 'redigee';
      entry.sources = [].concat(data.ft_sources);
    } else entry.mode = 'manuelle';
    const srcs = entry.source ? [entry.source] : (entry.sources ?? []);
    if (srcs.length) {
      const pageTime = (await fs.stat(f)).mtimeMs;
      for (const s of srcs) {
        const t = await fs.stat(path.join(VAULT, s)).then(
          (st) => st.mtimeMs,
          () => null,
        );
        if (t === null) (entry.missing_sources ??= []).push(s);
        else if (t > pageTime) entry.stale = true;
      }
    }
    idx.push(entry);
  }
  return idx;
}

// ---------- conversion Obsidian -> Starlight ----------

const CALLOUTS = {
  note: 'note',
  info: 'note',
  abstract: 'note',
  summary: 'note',
  tldr: 'note',
  todo: 'note',
  example: 'note',
  quote: 'note',
  cite: 'note',
  tip: 'tip',
  hint: 'tip',
  important: 'tip',
  success: 'tip',
  check: 'tip',
  done: 'tip',
  warning: 'caution',
  caution: 'caution',
  attention: 'caution',
  question: 'caution',
  help: 'caution',
  faq: 'caution',
  danger: 'danger',
  error: 'danger',
  bug: 'danger',
  failure: 'danger',
  fail: 'danger',
  missing: 'danger',
};

function protectCode(md) {
  const blocks = [];
  const text = md
    .replace(
      /^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm,
      (m) => `\u0000CODE${blocks.push(m) - 1}\u0000`,
    )
    .replace(/`[^`\n]+`/g, (m) => `\u0000CODE${blocks.push(m) - 1}\u0000`);
  return { text, restore: (s) => s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => blocks[i]) };
}

export async function convert(note, { docFile, copyAssets }) {
  const warnings = [];
  const assets = [];
  const index = await publishedIndex();
  const bySource = new Map();
  // les pages rédigées d'abord, les miroirs ensuite (prioritaires)
  for (const p of index)
    for (const s of p.sources ?? []) bySource.set(path.basename(s, '.md').toLowerCase(), p.url);
  for (const p of index)
    if (p.source) bySource.set(path.basename(p.source, '.md').toLowerCase(), p.url);

  let body = note.content;
  // Blocs spécifiques Obsidian (dataview, tasks, kanban…) : non rendables sur le web
  body = body.replace(
    /^```(dataview|dataviewjs|tasks|kanban|excalidraw)[^\n]*\n[\s\S]*?^```[ \t]*$/gm,
    (_, lang) => {
      warnings.push(`Bloc \`${lang}\` supprimé (non rendable hors Obsidian).`);
      return '';
    },
  );

  const { text, restore } = protectCode(body);
  body = text;

  body = body.replace(/%%[\s\S]*?%%/g, ''); // commentaires Obsidian
  body = body.replace(/<%[\s\S]*?%>/g, ''); // Templater
  body = body.replace(/==([^=\n]+)==/g, '<mark>$1</mark>');

  // Titre H1 redondant (Starlight affiche déjà le titre)
  const title = String(
    note.data.title ?? note.data.fonction ?? note.data.projet ?? path.basename(note.rel, '.md'),
  );
  body = body.replace(/^\s*#\s+(.+)\n/, (m, h) =>
    h
      .replace(/[^\p{L}\p{N}_ ]/gu, '')
      .trim()
      .toLowerCase()
      .includes(title.toLowerCase())
      ? ''
      : m,
  );

  // Embeds : ![[image.png|300]] / ![[note]]
  const docDir = path.dirname(docFile);
  const embedRe = /!\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?]]/g;
  for (const m of [...body.matchAll(embedRe)]) {
    const [full, target, alias] = m;
    let replacement = '';
    if (/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(target)) {
      const src = await findVaultFile(target);
      if (!src) {
        warnings.push(`Image introuvable : ${target}`);
      } else {
        const dest = path.join(
          ASSETS,
          slugify(path.basename(target, path.extname(target))) + path.extname(target).toLowerCase(),
        );
        assets.push({ from: path.relative(VAULT, src), to: path.relative(SITE, dest) });
        if (copyAssets) {
          await fs.mkdir(ASSETS, { recursive: true });
          await fs.copyFile(src, dest);
        }
        const alt =
          alias && !/^\d+(x\d+)?$/.test(alias)
            ? alias
            : path.basename(target, path.extname(target));
        replacement = `![${alt}](${path.relative(docDir, dest).split(path.sep).join('/')})`;
      }
    } else if (/\.pdf$/i.test(target)) {
      warnings.push(`PDF non publié : ${target}`);
      replacement = `*(PDF : ${path.basename(target)})*`;
    } else {
      warnings.push(`Transclusion de note non supportée : ${target} (remplacée par un lien)`);
      replacement = `[[${target}]]`;
    }
    body = body.replace(full, replacement);
  }

  // Wikilinks : [[Note#section|alias]]
  body = body.replace(/\[\[([^\]|#]+)(#[^\]|]*)?(?:\|([^\]]*))?]]/g, (_, target, anchor, alias) => {
    const label = alias ?? (anchor ? `${target}${anchor.replace('#', ' › ')}` : target);
    const url = bySource.get(path.basename(target.trim()).toLowerCase());
    if (url) return `[${label}](${url}${anchor ? '#' + slugify(anchor.slice(1)) : ''})`;
    warnings.push(`Lien vers une note non publiée : ${target} (texte simple)`);
    return label;
  });

  // Callouts > [!type] Titre  ->  :::type[Titre]
  const lines = body.split('\n');
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^>\s*\[!(\w+)][+-]?\s*(.*)$/);
    if (!m) {
      out.push(lines[i]);
      continue;
    }
    const kind = CALLOUTS[m[1].toLowerCase()] ?? 'note';
    out.push(m[2] ? `:::${kind}[${m[2]}]` : `:::${kind}`);
    while (i + 1 < lines.length && lines[i + 1].startsWith('>'))
      out.push(lines[++i].replace(/^>\s?/, ''));
    out.push(':::');
  }
  body =
    restore(out.join('\n'))
      .replace(/\n{3,}/g, '\n\n')
      .trim() + '\n';

  const fm = { title };
  if (note.data.description) fm.description = String(note.data.description);
  fm.vault_source = note.rel;
  const yaml = Object.entries(fm)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join('\n');
  return {
    body,
    markdown: `---\n${yaml}\n---\n\n${body}`,
    warnings: [...new Set(warnings)],
    assets,
  };
}

function targetFile(section, slug) {
  const rel = path.join(section.split('/').map(slugify).join('/'), slugify(slug) + '.md');
  return inside(DOCS, rel);
}

// ---------- serveur MCP ----------

const server = new McpServer(
  { name: 'ft_journey', version: '1.0.0' },
  {
    instructions:
      `Pont entre le vault Obsidian (${VAULT}) et le site Starlight ft_journey (${SITE}).\n` +
      "Deux modes : (1) miroir rapide d'une note : preview_publish → publish_note ; (2) page rédigée complète : page_guide → read_note des sources → write_page → check_site. " +
      'Sections du site : voir list_sections (sidebar autogénérée par dossier de src/content/docs). ' +
      "Écriture dans le vault uniquement via create_note / fill_note et à la demande explicite de l'utilisateur (prompt remplir_note). Le vault est la source, le site est la sortie.",
  },
);

const text = (obj) => ({
  content: [{ type: 'text', text: typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2) }],
});

server.registerTool(
  'list_notes',
  {
    description:
      'Liste les notes Markdown du vault (chemin, titre, type, tags, statut). Filtre optionnel par dossier, tag ou type.',
    inputSchema: {
      folder: z.string().optional(),
      tag: z.string().optional(),
      type: z.string().optional(),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ folder, tag, type }) => {
    const files = await walk(folder ? inside(VAULT, folder) : VAULT, isMd);
    const index = await publishedIndex();
    const published = new Set(index.map((p) => p.source));
    const notes = [];
    for (const f of files) {
      const rel = path.relative(VAULT, f);
      let data = {};
      try {
        data = parseFrontmatter(
          (await fs.readFile(f, 'utf8')).replace(/^\uFEFF?\s*(?=---)/, ''),
        ).data;
      } catch {}
      const tags = [].concat(data.tags ?? []).map(String);
      if (tag && !tags.some((t) => t === tag || t.startsWith(tag + '/'))) continue;
      if (type && data.type !== type) continue;
      notes.push({
        path: rel,
        type: data.type,
        statut: data.statut,
        tags,
        published: published.has(rel),
      });
    }
    return text(notes);
  },
);

server.registerTool(
  'search_notes',
  {
    description:
      'Recherche plein texte (insensible à la casse) dans les notes du vault. Retourne les extraits correspondants.',
    inputSchema: {
      query: z.string().min(1),
      limit: z.number().int().positive().max(100).default(20),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ query, limit }) => {
    const q = query.toLowerCase();
    const hits = [];
    for (const f of await walk(VAULT, isMd)) {
      const lines = (await fs.readFile(f, 'utf8')).split('\n');
      const rel = path.relative(VAULT, f);
      const matches = lines.flatMap((l, i) =>
        l.toLowerCase().includes(q) ? [`${i + 1}: ${l.trim().slice(0, 200)}`] : [],
      );
      if (matches.length || rel.toLowerCase().includes(q))
        hits.push({ path: rel, matches: matches.slice(0, 5) });
      if (hits.length >= limit) break;
    }
    return text(hits);
  },
);

server.registerTool(
  'read_note',
  {
    description: 'Lit une note du vault (chemin relatif au vault) : frontmatter + contenu brut.',
    inputSchema: { path: z.string() },
    annotations: { readOnlyHint: true },
  },
  async ({ path: rel }) => {
    const n = await readNote(rel);
    return text({ path: n.rel, frontmatter: n.data, content: n.content });
  },
);

server.registerTool(
  'list_sections',
  {
    description:
      'Liste les sections (dossiers de src/content/docs) et les pages déjà publiées sur le site.',
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => {
    const dirs = (await fs.readdir(DOCS, { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    return text({ sections: dirs, pages: await publishedIndex() });
  },
);

const publishInput = {
  path: z
    .string()
    .describe(
      'Chemin de la note dans le vault, ex. "04_Knowledge/Programmation/C/Functions/ft_itoa.md"',
    ),
  section: z
    .string()
    .describe(
      'Dossier cible dans src/content/docs, ex. "c", "42", "debogage", "linux", "guide", "ressources"',
    ),
  slug: z
    .string()
    .optional()
    .describe('Nom du fichier publié (par défaut : nom de la note slugifié)'),
  description: z
    .string()
    .optional()
    .describe('Description SEO de la page (sinon celle du frontmatter)'),
};

server.registerTool(
  'preview_publish',
  {
    description:
      'Convertit une note Obsidian au format Starlight SANS rien écrire. Retourne le Markdown final, le fichier cible, les images à copier et les avertissements.',
    inputSchema: publishInput,
    annotations: { readOnlyHint: true },
  },
  async ({ path: rel, section, slug, description }) => {
    const note = await readNote(rel);
    if (description) note.data.description = description;
    const docFile = targetFile(section, slug ?? path.basename(rel, '.md'));
    const r = await convert(note, { docFile, copyAssets: false });
    return text({ target: path.relative(SITE, docFile), ...r });
  },
);

server.registerTool(
  'publish_note',
  {
    description:
      "Publie une note du vault dans le site Starlight (écrit src/content/docs/<section>/<slug>.md et copie les images dans src/assets/vault). Le vault n'est jamais modifié.",
    inputSchema: { ...publishInput, overwrite: z.boolean().default(false) },
    annotations: { destructiveHint: false },
  },
  async ({ path: rel, section, slug, description, overwrite }) => {
    const note = await readNote(rel);
    if (description) note.data.description = description;
    const docFile = targetFile(section, slug ?? path.basename(rel, '.md'));
    const exists = await fs.access(docFile).then(
      () => true,
      () => false,
    );
    if (exists && !overwrite) {
      const { data } = parseFrontmatter(await fs.readFile(docFile, 'utf8'));
      if (data.vault_source !== note.rel)
        throw new Error(
          `${path.relative(SITE, docFile)} existe déjà (source : ${data.vault_source ?? 'inconnue'}). Passe overwrite=true pour écraser.`,
        );
    }
    const r = await convert(note, { docFile, copyAssets: true });
    await fs.mkdir(path.dirname(docFile), { recursive: true });
    await fs.writeFile(docFile, r.markdown);
    return text({ written: path.relative(SITE, docFile), assets: r.assets, warnings: r.warnings });
  },
);

server.registerTool(
  'unpublish',
  {
    description:
      'Supprime une page publiée du site (chemin relatif à src/content/docs, ex. "c/ft_itoa.md"). Ne touche pas au vault.',
    inputSchema: { file: z.string() },
    annotations: { destructiveHint: true },
  },
  async ({ file }) => {
    const abs = inside(DOCS, file);
    const { data } = parseFrontmatter(await fs.readFile(abs, 'utf8'));
    if (!data.vault_source && !data.ft_sources)
      throw new Error("Cette page n'a pas été créée via ft_journey ; suppression refusée.");
    await fs.unlink(abs);
    return text(`Supprimé : ${path.relative(SITE, abs)}`);
  },
);

server.registerTool(
  'sync_published',
  {
    description:
      'Republie toutes les pages issues du vault (frontmatter vault_source) pour refléter les dernières modifications des notes.',
    inputSchema: {},
  },
  async () => {
    const results = [];
    for (const p of await publishedIndex()) {
      if (p.mode !== 'miroir') continue;
      const docFile = path.join(SITE, p.file);
      try {
        const note = await readNote(p.source);
        const { data: old } = parseFrontmatter(await fs.readFile(docFile, 'utf8'));
        if (old.description && !note.data.description) note.data.description = old.description;
        const r = await convert(note, { docFile, copyAssets: true });
        await fs.writeFile(docFile, r.markdown);
        results.push({ file: p.file, ok: true, warnings: r.warnings });
      } catch (e) {
        results.push({ file: p.file, ok: false, error: e.message });
      }
    }
    return text(results);
  },
);

registerAuthoring(server, { VAULT, SITE, DOCS, inside, slugify, convert, text });
registerVaultWriting(server, { VAULT, inside, text });

await server.connect(new StdioServerTransport());
