## Development

When starting the dev server, use background mode:

```
astro dev --background
```

Manage the background server with `astro dev stop`, `astro dev status`, and `astro dev logs`.

## Documentation

Full documentation: https://docs.astro.build

Consult these guides before working on related tasks:

- [Adding pages, dynamic routes, or middleware](https://docs.astro.build/en/guides/routing/)
- [Working with Astro components](https://docs.astro.build/en/basics/astro-components/)
- [Using React, Vue, Svelte, or other framework components](https://docs.astro.build/en/guides/framework-components/)
- [Adding or managing content](https://docs.astro.build/en/guides/content-collections/)
- [Adding styles or using Tailwind](https://docs.astro.build/en/guides/styling/)
- [Supporting multiple languages](https://docs.astro.build/en/guides/internationalization/)

## Publier des notes Obsidian (MCP `ft_journey`)

Les contenus viennent du vault Obsidian `~/Workspace/notes/Knowledge` via le serveur MCP `ft_journey` (`mcp/server.js`).
Deux modes :

1. **Miroir** d'une note (rapide) : `preview_publish` → `publish_note` (fichier `.md`, frontmatter `vault_source`, réécrit par `sync_published`).
2. **Page rédigée** (mise en page web complète) : `page_guide` → `read_note` des sources → `write_page` (fichier `.mdx`, frontmatter `ft_sources`, jamais écrasé par `sync_published`) → `check_site`.
   Prompt prêt à l'emploi : `ecrire_page` (dans Claude Code : `/mcp__ft_journey__ecrire_page`).
   `list_sections` signale `stale: true` quand une note source a changé après la page.

- Le vault est la source : ne jamais l'éditer depuis le site. Corriger la note puis `sync_published`.
- Les pages publiées portent `vault_source` dans leur frontmatter ; ne pas le retirer.
- Sections = dossiers de `src/content/docs` (`42`, `c`, `debogage`, `linux`, `guide`, `ressources`), sidebar autogénérée.
- Pour enrichir la mise en page d'une page miroir, la recréer en page rédigée avec `write_page` (overwrite=true remplace le miroir).
