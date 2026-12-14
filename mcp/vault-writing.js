// Écriture dans le vault Obsidian : créer une note depuis un template (Templater/QuickAdd) et la remplir.

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import YAML from 'yaml';
import { z } from 'zod';

const BACKUPS = path.join(
  process.env.XDG_STATE_HOME ?? path.join(os.homedir(), '.local/state'),
  'ft_journey/backups',
);
const FORBIDDEN = ['.obsidian', '.trash', '99_System'];

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

// Sous-ensemble des formats moment.js utilisés par Templater / QuickAdd
export function formatDate(d, fmt = 'YYYY-MM-DD') {
  const p = (n) => String(n).padStart(2, '0');
  const tokens = {
    YYYY: d.getFullYear(),
    MMMM: MOIS[d.getMonth()],
    MM: p(d.getMonth() + 1),
    M: d.getMonth() + 1,
    dddd: JOURS[d.getDay()],
    DD: p(d.getDate()),
    D: d.getDate(),
    HH: p(d.getHours()),
    mm: p(d.getMinutes()),
    ss: p(d.getSeconds()),
  };
  return fmt.replace(
    /\[([^\]]*)]|YYYY|MMMM|MM|M|dddd|DD|D|HH|mm|ss/g,
    (t, lit) => lit ?? tokens[t],
  );
}

function render(template, title, now = new Date()) {
  const warnings = [];
  const titleDate = /^\d{4}-\d{2}-\d{2}$/.test(title) ? new Date(title + 'T12:00:00') : null;
  let out = template.replace(/^﻿?\s+(?=---)/, ''); // le frontmatter doit être en 1re ligne pour Obsidian
  out = out
    .replace(/\{\{(TITLE|VALUE|NAME)}}/gi, title)
    .replace(/\{\{DATE(?::([^}]+))?}}/gi, (_, f) => formatDate(now, f || 'YYYY-MM-DD'));
  out = out.replace(/<%[-_]?\s*([\s\S]*?)\s*[-_]?%>/g, (m, expr) => {
    const dn = expr.match(
      /^tp\.date\.now\(\s*["']([^"']*)["']\s*(?:,\s*(-?\d+)\s*)?(?:,\s*(tp\.file\.title)[^)]*)?\)$/,
    );
    if (dn) {
      const base = new Date(dn[3] && titleDate ? titleDate : now);
      base.setDate(base.getDate() + Number(dn[2] ?? 0));
      return formatDate(base, dn[1]);
    }
    if (expr === 'tp.file.title') return title;
    if (/^tp\.file\.(creation_date|last_modified_date)\(\s*["']?([^"')]*)["']?\s*\)$/.test(expr))
      return formatDate(now, expr.match(/\(\s*["']?([^"')]*)/)[1] || 'YYYY-MM-DD HH:mm');
    if (expr === 'tp.file.cursor()' || /^tp\.file\.cursor\(\d*\)$/.test(expr)) return '';
    warnings.push(`Expression Templater non interprétée, laissée telle quelle : ${m}`);
    return m;
  });
  return { text: out, warnings };
}

const norm = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

function splitFrontmatter(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
  return m ? { fm: m[1], body: text.slice(m[0].length) } : { fm: null, body: text };
}

function applyFrontmatter(text, fields) {
  if (!fields || !Object.keys(fields).length) return text;
  const { fm, body } = splitFrontmatter(text);
  const doc = YAML.parseDocument(fm ?? '');
  for (const [k, v] of Object.entries(fields)) v === null ? doc.delete(k) : doc.set(k, v);
  return `---\n${doc.toString({ lineWidth: 0 }).trimEnd()}\n---\n${body}`;
}

// Liste les titres hors blocs de code
function headings(lines) {
  const hs = [];
  let fence = null;
  lines.forEach((l, i) => {
    const f = l.match(/^(```|~~~)/);
    if (f) fence = fence === f[1] ? null : (fence ?? f[1]);
    const h = !fence && l.match(/^(#{1,6})\s+(.*)$/);
    if (h) hs.push({ i, level: h[1].length, text: h[2], key: norm(h[2]) });
  });
  return hs;
}

export function listSections(text) {
  return headings(splitFrontmatter(text).body.split('\n')).map(
    (h) => '#'.repeat(h.level) + ' ' + h.text,
  );
}

function applySections(text, sections, mode) {
  if (!sections || !Object.keys(sections).length) return { text, unmatched: [] };
  const { fm, body } = splitFrontmatter(text);
  let lines = body.split('\n');
  const unmatched = [];
  for (const [name, content] of Object.entries(sections)) {
    const key = norm(name.replace(/^#+\s*/, ''));
    const hs = headings(lines);
    const h =
      hs.find((x) => x.key === key) ??
      hs.find(
        (x) => x.key.includes(key) || (key.length > 3 && key.includes(x.key) && x.key.length > 3),
      );
    if (!h) {
      unmatched.push(name);
      continue;
    }
    const next = hs.find((x) => x.i > h.i && x.level <= h.level);
    const end = next ? next.i : lines.length;
    // retire les repères vides du template (« - », « 1. », « - Temps : »…) avant de compléter
    const current = lines
      .slice(h.i + 1, end)
      .filter((l) => !/^\s*(?:[-*]|\d+\.)\s*$/.test(l))
      .join('\n')
      .trim();
    const merged = mode === 'append' && current ? `${current}\n${content.trim()}` : content.trim();
    lines = [...lines.slice(0, h.i + 1), '', ...merged.split('\n'), '', ...lines.slice(end)];
  }
  const out = lines.join('\n').replace(/\n{3,}/g, '\n\n');
  return { text: (fm !== null ? `---\n${fm}\n---\n` : '') + out, unmatched };
}

export function registerVaultWriting(server, { VAULT, inside, text }) {
  const vaultName = path.basename(VAULT);

  function checkWritable(rel) {
    const abs = inside(VAULT, rel.endsWith('.md') ? rel : rel + '.md');
    const top = path.relative(VAULT, abs).split(path.sep)[0];
    if (FORBIDDEN.includes(top)) throw new Error(`Écriture interdite dans ${top}/`);
    return abs;
  }

  async function templatesConfig() {
    const read = (p) =>
      fs
        .readFile(path.join(VAULT, '.obsidian/plugins', p, 'data.json'), 'utf8')
        .then(JSON.parse, () => ({}));
    const [tpl, qa] = await Promise.all([read('templater-obsidian'), read('quickadd')]);
    const folder = tpl.templates_folder ?? '99_System/Templates';
    const choices = (qa.choices ?? []).filter((c) => c.type === 'Template' && c.templatePath);
    const folderTpl = Object.fromEntries(
      (tpl.folder_templates ?? []).map((f) => [f.template, f.folder]),
    );
    const files = (await fs.readdir(path.join(VAULT, folder)).catch(() => [])).filter((f) =>
      f.endsWith('.md'),
    );
    const list = [];
    for (const f of files) {
      const rel = path.join(folder, f);
      const raw = await fs.readFile(path.join(VAULT, rel), 'utf8');
      const c = choices.find((x) => x.templatePath === rel);
      const { fm } = splitFrontmatter(raw.replace(/^\s+(?=---)/, ''));
      let fields = {};
      try {
        fields = YAML.parse(fm ?? '') ?? {};
      } catch {}
      list.push({
        name: f.replace(/\.md$/, '').replace(/^Template - /, ''),
        file: rel,
        quickadd: c?.name,
        default_folder: c?.folder?.folders?.[0] ?? folderTpl[f],
        frontmatter: Object.keys(fields),
        sections: listSections(raw.replace(/^\s+(?=---)/, '')),
      });
    }
    return list;
  }

  async function findTemplate(name) {
    const all = await templatesConfig();
    const k = norm(name);
    const t =
      all.find((x) => norm(x.name) === k || norm(x.file) === k || norm(x.quickadd ?? '') === k) ??
      all.find((x) => norm(x.name).includes(k) || k.includes(norm(x.name)));
    if (!t)
      throw new Error(
        `Template inconnu : ${name}. Disponibles : ${all.map((x) => x.name).join(', ')}`,
      );
    return t;
  }

  async function backup(abs) {
    const dest = path.join(
      BACKUPS,
      formatDate(new Date(), 'YYYY-MM-DD_HH-mm-ss'),
      path.relative(VAULT, abs),
    );
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(abs, dest);
    return dest;
  }

  function openInObsidian(rel) {
    const uri = `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(rel.replace(/\.md$/, ''))}`;
    try {
      spawn('xdg-open', [uri], { detached: true, stdio: 'ignore' }).unref();
    } catch {}
    return uri;
  }

  const fieldsSchema = z
    .record(z.string(), z.any())
    .optional()
    .describe(
      'Champs du frontmatter à définir (null pour supprimer). Wikilinks en chaîne : "[[Libft]]"',
    );
  const sectionsSchema = z
    .record(z.string(), z.string())
    .optional()
    .describe(
      'Contenu Markdown par titre de section, ex. {"Objectif": "…", "Prototype": "```c\\n…\\n```"}. Le titre est reconnu sans emoji ni casse.',
    );

  server.registerTool(
    'list_templates',
    {
      description:
        'Liste les templates Obsidian du vault (Templater/QuickAdd) : dossier de destination par défaut, champs de frontmatter et sections à remplir.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => text(await templatesConfig()),
  );

  server.registerTool(
    'create_note',
    {
      description:
        "Crée une note dans le vault à partir d'un template (remplace {{TITLE}}, {{DATE}}, tp.date.now, tp.file.title), puis remplit éventuellement frontmatter et sections. Ne remplace jamais une note existante. Peut l'ouvrir dans Obsidian.",
      inputSchema: {
        template: z
          .string()
          .describe(
            'Nom du template, ex. "Function C", "Project 42", "Cours", "Revision", "Journal"',
          ),
        title: z.string().describe('Titre = nom du fichier, ex. "ft_strjoin"'),
        folder: z
          .string()
          .optional()
          .describe('Dossier de destination (sinon celui de QuickAdd/Templater pour ce template)'),
        frontmatter: fieldsSchema,
        sections: sectionsSchema,
        open: z.boolean().default(true).describe('Ouvrir la note dans Obsidian après création'),
      },
    },
    async ({ template, title, folder, frontmatter, sections, open }) => {
      const t = await findTemplate(template);
      const dir = folder ?? t.default_folder ?? '01_Inbox';
      const rel = path.join(dir, title.replace(/[\\/:*?"<>|#^[\]]/g, '-') + '.md');
      const abs = checkWritable(rel);
      if (
        await fs.access(abs).then(
          () => true,
          () => false,
        )
      )
        throw new Error(`La note existe déjà : ${rel}. Utilise fill_note pour la compléter.`);
      const r = render(await fs.readFile(path.join(VAULT, t.file), 'utf8'), title);
      let out = applyFrontmatter(r.text, frontmatter);
      const s = applySections(out, sections, 'replace');
      out = s.text;
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, out);
      const uri = open ? openInObsidian(rel) : undefined;
      return text({
        created: rel,
        template: t.file,
        sections_unmatched: s.unmatched,
        warnings: r.warnings,
        obsidian_uri: uri,
        sections: listSections(out),
      });
    },
  );

  server.registerTool(
    'fill_note',
    {
      description:
        'Complète une note existante du vault : met à jour des champs du frontmatter et remplace (ou complète, mode "append") le contenu de sections identifiées par leur titre. Sauvegarde automatique avant écriture.',
      inputSchema: {
        path: z.string().describe('Chemin de la note dans le vault'),
        frontmatter: fieldsSchema,
        sections: sectionsSchema,
        mode: z.enum(['replace', 'append']).default('replace'),
        open: z.boolean().default(false),
      },
    },
    async ({ path: rel, frontmatter, sections, mode, open }) => {
      const abs = checkWritable(rel);
      const raw = (await fs.readFile(abs, 'utf8')).replace(/^﻿?\s+(?=---)/, '');
      const saved = await backup(abs);
      const s = applySections(applyFrontmatter(raw, frontmatter), sections, mode);
      await fs.writeFile(abs, s.text);
      const relNorm = path.relative(VAULT, abs);
      return text({
        updated: relNorm,
        backup: saved,
        sections_unmatched: s.unmatched,
        obsidian_uri: open ? openInObsidian(relNorm) : undefined,
      });
    },
  );

  server.registerPrompt(
    'remplir_note',
    {
      title: 'Créer et remplir une note Obsidian',
      description: "Crée une note depuis un template du vault et la remplit avec l'IA.",
      argsSchema: {
        template: z.string().describe('Function C | Project 42 | Cours | Revision | Journal'),
        sujet: z.string().describe('Titre / sujet de la note, ex. "ft_strjoin"'),
      },
    },
    ({ template, sujet }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Crée dans mon vault Obsidian une note « ${sujet} » avec le template « ${template} », puis remplis-la.

Étapes, avec les outils MCP ft_journey :
1. list_templates — repère le template, ses champs et ses sections.
2. search_notes / read_note — récupère le contexte existant (projet lié, journal, notes proches) pour faire des liens [[…]] cohérents et ne pas dupliquer.
3. create_note — avec frontmatter renseigné et toutes les sections remplies en une fois.

Règles de rédaction :
- Français, Markdown Obsidian (wikilinks [[…]], callouts > [!tip]), exact et vérifiable ; pour du C à 42 : respecter la Norme (fonctions ≤ 25 lignes, pas de for, déclarations en début de bloc).
- Remplir le contenu « de cours » (objectif, prototype, paramètres, fonctionnement, exemples, cas limites, concepts, questions de révision).
- NE PAS remplir à ma place ce qui est personnel : « Erreurs rencontrées », « Résumé personnel », « Bilan », « Journal de progression », et ne cocher AUCUNE case de validation. Laisser ces sections vides.
- Pour l'implémentation d'une fonction de projet 42 : donner des pistes/pseudo-code, pas la solution complète, sauf si je la demande.
- Ne pas changer statut/progression sans que je le demande.
4. Termine par un résumé de ce qui a été rempli et de ce qui reste à faire de mon côté.`,
          },
        },
      ],
    }),
  );
}
