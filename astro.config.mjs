// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';

// Palette du site : 'tokyo-night' | 'catppuccin' | 'gruvbox'
// (couleurs dans src/styles/themes/<palette>.css, thème du code assorti ci-dessous).
const PALETTE = 'tokyo-night';

const CODE_THEMES = /** @type {const} */ ({
  'tokyo-night': ['tokyo-night', 'github-light'],
  catppuccin: ['catppuccin-mocha', 'catppuccin-latte'],
  gruvbox: ['gruvbox-dark-medium', 'gruvbox-light-medium'],
});

// https://astro.build/config
export default defineConfig({
  site: 'https://camjouan.tech',

  integrations: [
    starlight({
      title: 'ft_journey',
      description: 'Mon parcours à 42, mes projets et ressources',
      customCss: [
        '@fontsource-variable/jetbrains-mono',
        `./src/styles/themes/${PALETTE}.css`,
        './src/styles/sidebar.css',
      ],
      expressiveCode: {
        themes: [...CODE_THEMES[PALETTE]],
        // Couleurs définies dans le fichier de la palette (--ft-code-*),
        // avec un repli sur les gris de Starlight.
        styleOverrides: {
          borderColor: 'var(--ft-code-border, var(--sl-color-gray-5))',
          borderRadius: '0.5rem',
          codeBackground: 'var(--ft-code-bg, var(--sl-color-gray-6))',
          frames: {
            editorBackground: 'var(--ft-code-bg, var(--sl-color-gray-6))',
            terminalBackground: 'var(--ft-code-bg, var(--sl-color-gray-6))',
            editorActiveTabBackground: 'var(--ft-code-bg, var(--sl-color-gray-6))',
            editorTabBarBackground: 'var(--ft-code-titlebar, var(--sl-color-black))',
            terminalTitlebarBackground: 'var(--ft-code-titlebar, var(--sl-color-black))',
            editorTabBarBorderBottomColor: 'var(--ft-code-border, var(--sl-color-gray-5))',
            terminalTitlebarBorderBottomColor: 'var(--ft-code-border, var(--sl-color-gray-5))',
            frameBoxShadowCssValue: 'var(--ft-code-shadow, none)',
          },
        },
      },
      routeMiddleware: './src/routeData.ts',
      components: {
        SocialIcons: './src/components/HeaderLinks.astro',
      },

      // Français comme langue principale
      locales: {
        root: {
          label: 'Français',
          lang: 'fr',
        },
      },

      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/eldayia',
        },
      ],

      sidebar: [
        {
          label: '42 Paris',
          items: [{ autogenerate: { directory: '42' } }],
        },
        {
          label: 'Programmation C',
          items: [{ autogenerate: { directory: 'c' } }],
        },
        {
          label: 'Guide de débogage',
          items: [{ autogenerate: { directory: 'debogage' } }],
        },
        {
          label: 'Linux',
          items: [{ autogenerate: { directory: 'linux' } }],
        },
        {
          label: 'Guide',
          items: [{ autogenerate: { directory: 'guide' } }],
        },
        {
          label: 'Ressources',
          items: [{ autogenerate: { directory: 'ressources' } }],
        },
        {
          label: 'Portal',
          items: [
            { label: 'Mes services', link: '/portail/' },
            { label: 'Cloud', link: 'https://cloud.camjouan.tech' },
            { label: 'Forgejo', link: 'https://git.camjouan.tech' },
            { label: 'Hastebin', link: 'https://paste.camjouan.tech' },
            { label: 'Excalidraw', link: 'https://draw.camjouan.tech' },
            { label: 'ConvertX', link: 'https://convert.camjouan.tech' },
            { label: 'Upload', link: 'https://transfer.camjouan.tech' },
            { label: 'StirlingPDF', link: 'https://pdf.camjouan.tech' },
          ],
        },
      ],
    }),
  ],
});
