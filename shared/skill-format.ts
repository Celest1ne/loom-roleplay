/**
 * SKILL.md codec — YAML frontmatter + Markdown body (Agent Skills layout).
 *
 * The parser is deliberately handwritten: the format only needs scalars and
 * flat string lists, and pulling a full YAML engine into the renderer bundle
 * for four keys would be wasteful. Unknown keys are preserved so a file written
 * by another tool round-trips without losing metadata.
 */
import type { Skill } from './types';

export interface SkillFrontmatter {
  name: string;
  description: string;
  whenToUse: string;
  tags: string[];
  version?: number;
  /** Character binding hint, by name (resolved by the importer, not here). */
  character?: string;
  extra: Record<string, string>;
}

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

function parseScalar(raw: string): string {
  const value = raw.trim();
  if (!value) return '';
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\n/g, '\n');
  }
  return value;
}

function parseList(raw: string): string[] {
  const value = raw.trim();
  if (!value) return [];
  if (value.startsWith('[') && value.endsWith(']')) {
    return value
      .slice(1, -1)
      .split(',')
      .map((item) => parseScalar(item))
      .filter(Boolean);
  }
  return [parseScalar(value)].filter(Boolean);
}

const KEY_ALIASES: Record<string, keyof SkillFrontmatter | 'whenToUse'> = {
  name: 'name',
  description: 'description',
  when_to_use: 'whenToUse',
  whenToUse: 'whenToUse',
  'when-to-use': 'whenToUse',
  tags: 'tags',
  version: 'version',
  character: 'character',
};

export function parseSkillMarkdown(markdown: string): { frontmatter: SkillFrontmatter; body: string } {
  const text = String(markdown ?? '').replace(/^\uFEFF/, '');
  const match = FRONTMATTER.exec(text);
  const frontmatter: SkillFrontmatter = {
    name: '',
    description: '',
    whenToUse: '',
    tags: [],
    extra: {},
  };
  if (!match) return { frontmatter, body: text.trim() };

  const lines = match[1].split(/\r?\n/);
  let listKey: string | null = null;
  for (const line of lines) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && listKey) {
      if (listKey === 'tags') frontmatter.tags.push(parseScalar(item[1]));
      else frontmatter.extra[listKey] = `${frontmatter.extra[listKey] ?? ''}\n- ${parseScalar(item[1])}`;
      continue;
    }
    const pair = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!pair) continue;
    const key = pair[1];
    const rawValue = pair[2];
    listKey = null;
    const alias = KEY_ALIASES[key];
    if (alias === 'tags') {
      frontmatter.tags = parseList(rawValue);
      if (!rawValue.trim()) listKey = 'tags';
      continue;
    }
    if (alias === 'version') {
      const parsed = Number.parseInt(parseScalar(rawValue), 10);
      if (Number.isFinite(parsed)) frontmatter.version = parsed;
      continue;
    }
    if (alias === 'name') {
      frontmatter.name = parseScalar(rawValue);
      continue;
    }
    if (alias === 'description') {
      frontmatter.description = parseScalar(rawValue);
      continue;
    }
    if (alias === 'whenToUse') {
      frontmatter.whenToUse = parseScalar(rawValue);
      continue;
    }
    if (alias === 'character') {
      frontmatter.character = parseScalar(rawValue);
      continue;
    }
    frontmatter.extra[key] = parseScalar(rawValue);
  }

  return { frontmatter, body: text.slice(match[0].length).trim() };
}

function needsQuote(value: string): boolean {
  return /^[\s>|*&!%@`[\]{}#-]|: |\n/.test(value) || value !== value.trim();
}

function quote(value: string): string {
  if (!needsQuote(value)) return value;
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

export function serializeSkillMarkdown(
  skill: Pick<Skill, 'name' | 'description' | 'whenToUse' | 'body' | 'tags' | 'currentVersion'>,
  extra: Record<string, string> = {},
): string {
  const lines = ['---', `name: ${quote(skill.name)}`];
  if (skill.description) lines.push(`description: ${quote(skill.description)}`);
  if (skill.whenToUse) lines.push(`when_to_use: ${quote(skill.whenToUse)}`);
  if (skill.tags.length) lines.push(`tags: [${skill.tags.map(quote).join(', ')}]`);
  lines.push(`version: ${skill.currentVersion || 1}`);
  for (const [key, value] of Object.entries(extra)) {
    if (!value) continue;
    lines.push(`${key}: ${quote(value)}`);
  }
  lines.push('---', '', skill.body.trim(), '');
  return lines.join('\n');
}

/** Filename-safe slug; keeps CJK because the files live on a local disk. */
export function skillSlug(name: string): string {
  return (
    name
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'skill'
  );
}
