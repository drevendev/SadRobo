// The same work can be addressed by its public number, short name or original URL.
export function createStoryLookup(stories) {
  const index = new Map();
  for (const story of stories) {
    for (const address of [story.id, story.slug, story.legacyId]) {
      const key = address.toLowerCase();
      if (index.has(key)) throw new Error('Duplicate reader address: ' + address);
      index.set(key, story);
    }
  }
  return address => typeof address === 'string' ? index.get(address.toLowerCase()) : undefined;
}

export function readerHash(story, lang = 'ru', arc = '') {
  const query = new URLSearchParams();
  if (lang === 'en') query.set('lang', lang);
  if (arc && story.arcs.includes(arc)) query.set('arc', arc);
  return '#/read/' + story.slug + (query.size ? '?' + query : '');
}
