export function normalize(value) {
  return String(value ?? '').normalize('NFKC').toLocaleLowerCase().replaceAll('ё', 'е').replaceAll('’', "'");
}

export function displayTitle(story, lang = 'ru') {
  const title = story.title[lang] || story.title.ru || story.title.en;
  return title.replace(/^(Робот, которому грустно,? и|The Robot Who Is Sad and)\s+/, '');
}

export function filterStories(stories, { query = '', tag = '', arc = '', year = '', kind = '', saved = null, sort = 'oldest', lang = 'ru' } = {}) {
  const search = normalize(query).trim();
  const number = search.match(/^sr[- ]?(\d+)$/)?.[1];
  const words = search.split(/\s+/).filter(Boolean);
  const filtered = stories.filter(story => {
    if (tag && !story.tags.includes(tag)) return false;
    if (arc && !story.arcs.includes(arc)) return false;
    if (year && !story.date.startsWith(year)) return false;
    if (kind === 'illustrated' ? !story.images.length : kind && story.kind !== kind) return false;
    if (saved && !saved.has(story.id)) return false;
    if (number) return story.id === 'SR-' + number;
    if (search === story.slug || search === story.legacyId) return true;
    if (!words.length) return true;
    const haystack = normalize([story.title.ru, story.title.en, story.text.ru, story.text.en].join(' '));
    return words.every(word => haystack.includes(word));
  });
  if (sort === 'title') {
    const compare = new Intl.Collator(lang).compare;
    return filtered.sort((a,b) => compare(displayTitle(a, lang), displayTitle(b, lang)));
  }
  const timestamp = story => story.timestamp ?? Date.parse(story.date) / 1000;
  const direction = sort === 'newest' ? -1 : 1;
  return filtered.sort((a,b) => direction * (timestamp(a) - timestamp(b) || a.order - b.order));
}

export function excerpt(story, language = 'ru', query = '') {
  const text = story.text[language] ?? story.text.en ?? story.text.ru ?? '';
  const firstWord = normalize(query).trim().split(/\s+/)[0];
  const index = firstWord ? normalize(text).indexOf(firstWord) : -1;
  const start = Math.max(0, index - 45);
  return (start ? '…' : '') + text.slice(start, start + 170).replaceAll('\n', ' ') + (text.length > start + 170 ? '…' : '');
}
