// Rédaction de pages complètes pour ft_journey (Astro + Starlight) : guide, écriture MDX, vérification par build.

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { parseFrontmatter } from './frontmatter.js';
import YAML from 'yaml';
import { z } from 'zod';

export const COMPONENTS = [
  'Aside',
  'Badge',
  'Card',
  'CardGrid',
  'Icon',
  'Tabs',
  'TabItem',
  'LinkCard',
  'Steps',
  'FileTree',
  'LinkButton',
];

export const GUIDE = `# Guide de rédaction — ft_journey (Astro + Starlight 0.43)

Site : https://camjouan.tech — « Mon parcours à 42, mes projets et ressources ». Langue : **français**.

## Sections (sidebar autogénérée par dossier de src/content/docs)
- \`42\` → « 42 Paris » : projets, parcours, retours d'expérience
- \`c\` → « Programmation C » : fonctions, concepts, pièges
- \`debogage\` → « Guide de débogage » : GDB, LLDB, Valgrind (introduction = index, puis une page par outil)
- \`linux\` → « Linux » : outils, config, admin
- \`guide\` → « Guide » : guides pratiques (achat matériel, choix d'outils)
- \`ressources\` → « Ressources » : liens, fiches, cheat sheets
Ordre dans la sidebar : \`sidebar.order\` (petit = haut). Libellé court : \`sidebar.label\`.

## Frontmatter (géré par write_page — ne pas l'écrire dans body)
title (obligatoire), description (1 phrase, SEO), sidebar {order, label, badge {text, variant: note|tip|caution|danger|success|default}, hidden},
template ('doc' | 'splash'), hero (pour splash), tableOfContents (false ou {minHeadingLevel, maxHeadingLevel}), draft, lastUpdated, prev/next, banner {content}.

## Corps (MDX)
- Pas de \`# H1\` : Starlight affiche le titre. Commencer par une intro de 1–3 phrases, puis des \`##\`.
- MDX : échapper \`{\` \`}\` et \`<\` dans le texte courant (\`\\{\`, \`&lt;\`) ou les mettre dans du \`code\`. Les commentaires sont \`{/* … */}\`.
- Les imports de composants Starlight sont **ajoutés automatiquement** s'ils sont utilisés.

### Encadrés
\`\`\`
:::note / :::tip / :::caution / :::danger
Texte
:::
:::tip[Titre personnalisé]
…
:::
\`\`\`

### Composants (@astrojs/starlight/components)
- \`<Steps>\` autour d'une liste numérotée Markdown → étapes d'un tutoriel.
- \`<Tabs><TabItem label="Linux">…</TabItem><TabItem label="macOS">…</TabItem></Tabs>\` (option \`syncKey="os"\`).
- \`<CardGrid><Card title="…" icon="rocket">…</Card></CardGrid>\` ; \`<LinkCard title="…" href="/c/ft_itoa/" description="…" />\`.
- \`<Badge text="Validé" variant="success" />\`, \`<Aside type="tip" title="…">…</Aside>\`.
- \`<FileTree>\` autour d'une liste Markdown (\`- src/\` \`  - main.c\`, \`**fichier**\` pour surligner).
- \`<LinkButton href="…" variant="primary|secondary|minimal" icon="external">…</LinkButton>\`.
- Icônes utiles : rocket, pencil, document, open-book, seti:c, linux, github, star, setting, information, warning, approve-check, puzzle, laptop.

### Blocs de code (Expressive Code)
- \`\`\`c title="ft_itoa.c" {3-5} ins={8} del={9}  → titre, lignes surlignées, ajout/suppression.
- \`\`\`sh  → rendu « terminal » automatique ; \`frame="none"\` pour l'enlever.
- \`\`\`diff lang="c"  pour un diff coloré.

### Liens et images
- Liens internes absolus avec slash final : \`/c/ft_itoa/\`. \`[[Note]]\` est résolu automatiquement si la note est publiée.
- \`![[image.png]]\` du vault est copiée dans src/assets/vault automatiquement.

## Gabarits recommandés
- **Fonction C** : intro (rôle) → \`## Prototype\` (code) → \`## Paramètres\` (tableau) → \`## Valeur de retour\` → \`## Fonctionnement\` (<Steps>) → \`## Implémentation\` (code titré) → \`## Cas limites\` (:::caution) → \`## À retenir\`.
- **Projet 42** : intro + <Badge> statut → \`## Objectifs\` → \`## Ce que j'ai appris\` (CardGrid) → \`## Structure\` (FileTree) → \`## Difficultés\` → \`## Fonctions\` (LinkCard vers /c/…).
- **Tutoriel Linux** : prérequis (:::note) → <Steps> → variantes par distro (<Tabs>) → dépannage.

## Règles
- Le vault est la source de vérité : citer les notes utilisées dans \`sources\`. Ne pas inventer de contenu technique absent des notes sans le signaler.
- Retirer les éléments purement Obsidian (dataview, checklists de suivi, champs de révision perso) sauf s'ils ont un intérêt public.
- Toujours finir par check_site ; corriger jusqu'à ce que le build passe.
`;

function autoImports(body) {
  const used = COMPONENTS.filter((c) =>
    new RegExp(`<${c}[\\s/>]`).test(body.replace(/^```[\s\S]*?^```/gm, '')),
  );
  const already = new Set();
  for (const m of body.matchAll(
    /import\s*\{([^}]*)}\s*from\s*['"]@astrojs\/starlight\/components['"];?\n?/g,
  ))
    m[1]
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
      .forEach((x) => already.add(x));
  const all = [...new Set([...already, ...used])];
  const stripped = body
    .replace(/import\s*\{[^}]*}\s*from\s*['"]@astrojs\/starlight\/components['"];?\n?/g, '')
    .trimStart();
  return {
    body: all.length
      ? `import { ${all.join(', ')} } from '@astrojs/starlight/components';\n\n${stripped}`
      : stripped,
    added: used.filter((c) => !already.has(c)),
  };
}

function mdxLint(body) {
  const warnings = [];
  const prose = body
    .replace(/^```[\s\S]*?^```/gm, '')
    .replace(/`[^`\n]*`/g, '')
    .replace(/^import .*$/gm, '');
  prose.split('\n').forEach((l, i) => {
    if (/^#\s/.test(l))
      warnings.push(`Ligne ~${i + 1} : H1 inutile (le titre vient du frontmatter).`);
    if (/<(?![A-Za-z/!])/.test(l))
      warnings.push(
        `Ligne ~${i + 1} : « < » nu, à échapper en &lt; pour MDX : ${l.trim().slice(0, 80)}`,
      );
    const unknown = [...l.matchAll(/<([A-Z]\w*)/g)]
      .map((m) => m[1])
      .filter((c) => !COMPONENTS.includes(c));
    if (unknown.length)
      warnings.push(`Ligne ~${i + 1} : composant inconnu ${unknown.join(', ')} (non importé).`);
  });
  return warnings;
}

export function registerAuthoring(server, { VAULT, SITE, DOCS, inside, slugify, convert, text }) {
  server.registerTool(
    'page_guide',
    {
      description:
        'Guide de rédaction des pages ft_journey : sections, frontmatter Starlight, composants MDX, blocs de code, gabarits. À lire avant write_page.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => text(GUIDE),
  );

  server.registerResource(
    'guide',
    'ft-journey://guide',
    { title: 'Guide de rédaction ft_journey', mimeType: 'text/markdown' },
    async (uri) => ({ contents: [{ uri: uri.href, text: GUIDE }] }),
  );

  server.registerTool(
    'write_page',
    {
      description:
        'Écrit une page complète (MDX) dans le site : frontmatter Starlight généré, imports de composants automatiques, [[liens]] et ![[images]] du vault résolus. Les pages rédigées ne sont jamais écrasées par sync_published. Lire page_guide avant la première utilisation.',
      inputSchema: {
        section: z
          .string()
          .describe(
            'Dossier dans src/content/docs : "42", "c", "debogage", "linux", "guide", "ressources"… ("" pour la racine)',
          ),
        slug: z.string().describe('Nom du fichier, ex. "ft_itoa" ou "libft"'),
        title: z.string(),
        description: z.string().describe('Une phrase pour le SEO et les aperçus'),
        body: z.string().describe('Corps MDX SANS frontmatter et sans H1'),
        sources: z
          .array(z.string())
          .default([])
          .describe('Notes du vault utilisées (chemins relatifs au vault)'),
        sidebar: z
          .object({
            order: z.number().int().optional(),
            label: z.string().optional(),
            hidden: z.boolean().optional(),
            badge: z
              .object({
                text: z.string(),
                variant: z
                  .enum(['note', 'tip', 'caution', 'danger', 'success', 'default'])
                  .optional(),
              })
              .optional(),
          })
          .optional(),
        template: z.enum(['doc', 'splash']).optional(),
        tableOfContents: z
          .union([
            z.literal(false),
            z.object({ minHeadingLevel: z.number().int(), maxHeadingLevel: z.number().int() }),
          ])
          .optional(),
        draft: z.boolean().optional(),
        extra_frontmatter: z
          .record(z.string(), z.any())
          .optional()
          .describe('Autres champs Starlight (hero, banner, prev, next, lastUpdated…)'),
        overwrite: z.boolean().default(false),
      },
    },
    async (a) => {
      const rel = path.join(
        ...(a.section ? a.section.split('/').map(slugify) : []),
        slugify(a.slug) + '.mdx',
      );
      const file = inside(DOCS, rel);
      const sibling = file.replace(/\.mdx$/, '.md');
      for (const f of [file, sibling]) {
        const exists = await fs.access(f).then(
          () => true,
          () => false,
        );
        if (!exists) continue;
        const { data } = parseFrontmatter(await fs.readFile(f, 'utf8'));
        if (!a.overwrite)
          throw new Error(
            `${path.relative(SITE, f)} existe déjà (${data.vault_source ? 'miroir de ' + data.vault_source : data.ft_sources ? 'page rédigée' : 'page manuelle'}). Passe overwrite=true pour la remplacer.`,
          );
        if (f === sibling) await fs.unlink(sibling); // le .mdx remplace le miroir .md
      }
      for (const s of a.sources)
        await fs.access(inside(VAULT, s)).catch(() => {
          throw new Error(`Source introuvable dans le vault : ${s}`);
        });

      // Réutilise la conversion Obsidian (wikilinks, images, callouts, ==surlignage==)
      const conv = await convert(
        { content: a.body, data: { title: a.title }, rel: '(page)' },
        { docFile: file, copyAssets: true },
      );
      const { body, added } = autoImports(conv.body);
      const warnings = [...conv.warnings.filter((w) => !w.startsWith('Bloc')), ...mdxLint(body)];

      const fm = { title: a.title, description: a.description };
      if (a.template) fm.template = a.template;
      if (a.sidebar) fm.sidebar = a.sidebar;
      if (a.tableOfContents !== undefined) fm.tableOfContents = a.tableOfContents;
      if (a.draft) fm.draft = true;
      Object.assign(fm, a.extra_frontmatter ?? {});
      fm.ft_sources = a.sources;

      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, `---\n${YAML.stringify(fm)}---\n\n${body}`);
      const url =
        '/' +
        path
          .relative(DOCS, file)
          .replace(/\.mdx$/, '')
          .replace(/(^|\/)index$/, '') +
        '/';
      return text({
        written: path.relative(SITE, file),
        url: url.replace(/^\/\/$/, '/'),
        imports_added: added,
        assets: conv.assets,
        warnings,
        next: 'Lancer check_site pour valider le build.',
      });
    },
  );

  server.registerTool(
    'check_site',
    {
      description:
        'Lance `astro build` sur le site et retourne succès/erreurs. À utiliser après chaque write_page/publish_note.',
      inputSchema: {},
      annotations: { readOnlyHint: true },
    },
    async () => {
      const res = await new Promise((resolve) => {
        execFile(
          path.join(SITE, 'node_modules/.bin/astro'),
          ['build'],
          {
            cwd: SITE,
            timeout: 300_000,
            maxBuffer: 20 * 1024 * 1024,
            env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' },
          },
          (err, stdout, stderr) =>
            resolve({ ok: !err, out: (stdout + '\n' + stderr).replace(/\x1b\[[0-9;]*m/g, '') }),
        );
      });
      const lines = res.out.split('\n');
      const errors = lines
        .filter((l) => !/\[WARN]/.test(l) && /error|erreur|failed|✘/i.test(l))
        .slice(0, 40);
      return text({ ok: res.ok, errors, tail: lines.filter(Boolean).slice(-15) });
    },
  );

  server.registerPrompt(
    'ecrire_page',
    {
      title: 'Rédiger une page ft_journey',
      description: 'Rédige une page web complète pour ft_journey à partir de notes du vault.',
      argsSchema: {
        sujet: z.string().describe('Sujet de la page, ex. "ft_itoa" ou "projet Libft"'),
        section: z.string().optional().describe('42 | c | debogage | linux | guide | ressources'),
      },
    },
    ({ sujet, section }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: `Rédige une page complète pour le site ft_journey sur : « ${sujet} »${section ? ` (section ${section})` : ''}.

Étapes, avec les outils MCP ft_journey :
1. page_guide — lis les conventions et choisis le gabarit adapté.
2. search_notes / list_notes puis read_note — rassemble TOUTES les notes pertinentes du vault (note principale, journal, projet lié).
3. list_sections — vérifie les pages existantes (éviter les doublons, faire des liens internes).
4. Propose-moi un plan court (titre, description, sections, composants utilisés) et attends ma validation.
5. write_page — écris la page en MDX soigné, en français, pour un lecteur extérieur (pas de notes perso brutes). Renseigne sources.
6. check_site — corrige jusqu'à ce que le build passe, puis donne-moi l'URL de la page.`,
          },
        },
      ],
    }),
  );
}
