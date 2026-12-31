import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { applyAttribution } from './attribution.mjs';
import { createStoryLookup } from '../public/links.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));
const readJSON = async (file) => JSON.parse(await readFile(path.join(root, file), 'utf8'));

// Keep source identifiers for matching translations and mirrors. The published
// number and slug are assigned once, independently of import order or title edits.
export function numberStories(sources, addresses) {
  const bySource = new Map(sources.map(story => [story.id, story]));
  if (bySource.size !== sources.length) throw new Error('Duplicate source ID');
  const stories = addresses.map(({id, legacyId, slug}, index) => {
    const order = index + 1;
    if (id !== 'SR-' + order) throw new Error('Expected SR-' + order + ', found ' + id);
    if (typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || /^sr-\d+$/.test(slug)) {
      throw new Error('Invalid reader slug for ' + id + ': ' + slug);
    }
    const source = bySource.get(legacyId);
    if (!source) throw new Error('Unknown or repeated source ID: ' + legacyId);
    bySource.delete(legacyId);
    return {...source, id, order, legacyId, slug};
  });
  if (bySource.size) throw new Error('Missing entries in content/reader-ids.json: ' + [...bySource.keys()].join(', '));
  return stories;
}

export async function loadArchive({ requireTranslations = true } = {}) {
  const stories = await readJSON('content/stories.json');
  const taxonomy = await readJSON('content/taxonomy.json');
  const tumblr = await readJSON('content/tumblr.json');
  const visualCopies = await readJSON('content/vk-image-equivalents.json');
  const dimensions = await readJSON('content/image-dimensions.json');
  const translations = new Map();
  for (const name of await readdir(path.join(root, 'content/translations'))) {
    if (!name.endsWith('.json')) continue;
    for (const entry of await readJSON(`content/translations/${name}`)) {
      if (translations.has(entry.id)) throw new Error(`Duplicate English translation: ${entry.id}`);
      translations.set(entry.id, entry);
    }
  }
  const markdown = await readFile(path.join(root, 'content/translations/telegram.md'), 'utf8');
  for (const match of markdown.matchAll(/<!-- (tg-\d+) -->\s*# ([^\n]+)\n+([\s\S]*?)(?=<!-- tg-|$)/g)) {
    if (translations.has(match[1])) throw new Error(`Duplicate English translation: ${match[1]}`);
    translations.set(match[1], { id: match[1], title: match[2], text: match[3].trim(), status: 'ai-draft' });
  }
  const missing = [];
  for (const story of stories) {
    // Void is intentionally wordless, as confirmed by the coauthor.
    if (story.id === 'proza-2017-07-18-1919') story.text.ru = '';
    const english = translations.get(story.id);
    if (english) {
      story.title.en = english.title;
      story.text.en = english.text;
      story.translation = { status: english.status, adaptationNote: english.adaptationNote || '', translatorNote: english.translatorNote || '' };
    } else if (story.translation?.status !== 'source-english') missing.push(story.id);
    const partner = story.title.ru.replace(/^Робот, которому грустно,? и /, '');
    story.tags = taxonomy.tags.filter(tag => new RegExp(tag.pattern, 'i').test(partner)).map(tag => tag.id);
    if (!story.tags.length) story.tags = ['inner-world'];
    for (const oldEnglish of tumblr.filter(post => post.matchedStoryId === story.id)) {
      story.sources.push({ platform: 'tumblr', url: oldEnglish.url, date: oldEnglish.date });
      for (const image of oldEnglish.images) if (!story.images.some(i => i.sha256 === image.sha256 || visualCopies[i.sha256]?.includes(image.sha256))) story.images.push(image);
    }
  }
  if (requireTranslations && missing.length) throw new Error(`Missing English translations (${missing.length}): ${missing.join(', ')}`);
  // The original English edition remains available alongside the recovered VK original.
  const flame = tumblr.find(post => post.title.includes('Olympic Flame'));
  if (!stories.some(story => story.id === 'tumblr-' + flame.id)) stories.push({ id: 'tumblr-' + flame.id, date: new Date(flame.date).toISOString().slice(0,10), kind: 'extra',
    title: { ru: 'Робот, которому грустно, и Олимпийский огонь', en: flame.title }, text: { en: flame.text }, images: flame.images,
    tags: ['culture'], arcs: [], translation: { status: 'source-english' },
    contentNote: { ru: 'Сохранилась английская публикация. Русский оригинал пока не восстановлен.', en: 'Preserved from the original English edition. The Russian original has not yet been recovered.' },
    sources: [{ platform: 'tumblr', url: flame.url, date: flame.date }] });
  for (const story of stories) {
    // Mirrors carry versions of the same illustration. One work shows one
    // image; source editions remain preserved in the raw archive.
    const candidates = [...(story.imageVariants || story.images)];
    for (const image of story.images) if (!candidates.some(i => i.sha256 === image.sha256)) candidates.push(image);
    story.imageVariants = candidates;
    for (const image of candidates) Object.assign(image, dimensions[image.sha256] || {});
    story.images = candidates.sort((a,b) => (b.width || 0)*(b.height || 0) - (a.width || 0)*(a.height || 0) || Number(b.platform === 'vk') - Number(a.platform === 'vk')).slice(0,1);
    story.sources = story.sources.filter((source, index, all) => all.findIndex(s => s.url === source.url) === index);
    for (const source of story.sources) source.role = source.platform === 'vk' ? 'primary' : 'mirror';
  }
  const report = await readJSON('content/import-report.json');
  const numbered = numberStories(stories, await readJSON('content/reader-ids.json'));
  createStoryLookup(numbered); // Validate that all published addresses are unambiguous.
  for (const story of numbered) {
    story.arcs = taxonomy.arcs.filter(arc => arc.ids?.includes(story.id) || (arc.from && story.date >= arc.from && story.date <= arc.to)).map(arc => arc.id);
  }
  const attribution = applyAttribution(numbered, await readJSON('content/attribution.json'));
  return { stories: numbered, tags: taxonomy.tags.map(({ pattern, ...tag }) => tag), arcs: taxonomy.arcs,
    meta: { ...report, uniqueWorks: stories.length, englishDrafts: translations.size,
      illustrations: new Set(stories.flatMap(s => s.images.map(i => i.sha256))).size,
      updated: report.vk.exportUpdatedAt?.slice(0, 10), author: 'Dreven и FreeSlave / Робот, которому грустно',
      authors: [{ name: 'Dreven', url: 'https://github.com/drevendev' }, { name: 'FreeSlave', url: 'https://github.com/FreeSlave' }],
      primarySource: { platform: 'vk', url: 'https://vk.ru/sadrobo' },
      mirrorSources: [{ platform: 'telegram', url: 'https://t.me/sadrobo' },
        { platform: 'proza', url: 'https://proza.ru/avtor/sadrobo' },
        { platform: 'tumblr', url: 'https://therobotwhoissad.tumblr.com/' }],
      attribution, projectContentLicense: 'CC-BY-4.0', license: 'per-material' } };
}
