// Lecture du frontmatter YAML d'un fichier Markdown (remplace gray-matter).
// Uniquement du YAML : aucun moteur exécutable (---js), contrairement à gray-matter.

import YAML from 'yaml';

const FRONTMATTER = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

/**
 * @param {string} text
 * @returns {{ data: Record<string, any>, content: string }}
 */
export function parseFrontmatter(text) {
  const m = text.match(FRONTMATTER);
  if (!m) return { data: {}, content: text };
  const data = YAML.parse(m[1] ?? '');
  return {
    data: data && typeof data === 'object' && !Array.isArray(data) ? data : {},
    content: text.slice(m[0].length),
  };
}
