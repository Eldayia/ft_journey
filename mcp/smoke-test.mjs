import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const c = new Client({ name: 't', version: '1' });
await c.connect(
  new StdioClientTransport({
    command: 'node',
    args: [new URL('./server.js', import.meta.url).pathname],
  }),
);
const call = async (name, args = {}) => {
  const r = await c.callTool({ name, arguments: args });
  return (r.isError ? 'ERREUR ' : '') + r.content[0].text;
};
console.log('outils :', (await c.listTools()).tools.map((t) => t.name).join(', '));
console.log('prompts :', (await c.listPrompts()).prompts.map((p) => p.name).join(', '));
if (process.argv[2] === '--write') {
  console.log(
    await call('write_page', {
      section: 'c',
      slug: 'zz-smoke',
      title: 'Test ft_itoa',
      description: 'Page de test',
      draft: false,
      sources: ['04_Knowledge/Programmation/C/Functions/ft_itoa.md'],
      sidebar: { order: 99, badge: { text: 'Test', variant: 'tip' } },
      body: `Intro avec ==surlignage== et lien [[Libft]].\n\n:::tip[Astuce]\nÉcrire à l'envers puis inverser.\n:::\n\n## Étapes\n\n<Steps>\n1. Compter les chiffres\n2. Remplir depuis la fin\n</Steps>\n\n<Tabs>\n<TabItem label="Positif">ok</TabItem>\n<TabItem label="Négatif">signe</TabItem>\n</Tabs>\n\n\`\`\`c title="ft_itoa.c" {1}\nchar *ft_itoa(int n);\n\`\`\`\n`,
    }),
  );
  console.log(await call('check_site'));
  console.log(await call('unpublish', { file: 'c/zz-smoke.mdx' }));
}
await c.close();
