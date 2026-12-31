import { filterStories, excerpt, displayTitle } from './search.mjs';
import { selectIllustration } from './featured.mjs';
import { createStoryLookup, readerHash } from './links.mjs';
import { initComments, bindComments, syncCommentTheme, commentsHash } from './comments.mjs';

initComments();

const $ = (selector) => document.querySelector(selector);
const escape = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const readStore = (key, fallback) => { try { return JSON.parse(localStorage.getItem('sadrobo-' + key)) ?? fallback; } catch { return fallback; } };
const writeStore = (key, value) => { try { localStorage.setItem('sadrobo-' + key, JSON.stringify(value)); } catch {} };
let saved, lastRead, getStory;
let fontSize = Math.min(26, Math.max(16, Number(readStore('font', 20)) || 20));
let archive, route, featured, lang = 'ru', visibleLimit = 24, lastScroll = 0;

const phrases = {
  ru: {
    home:'Главная', catalog:'Все диалоги', arcs:'Подборки', saved:'Закладки', about:'Об архиве',
    title:'Робот, которому грустно', intro:'Скитаюсь по миру в поисках ответа на вопрос, который даже не знаю.',
    short:'Короткие разговоры о мире, людях и том, что остаётся внутри.',
    start:'Читать с начала', continue:'Продолжить чтение', random:'Случайный диалог',
    latest:'Новые диалоги', latestAll:'Все диалоги', paths:'Все подборки', chance:'Случайная встреча',
    read:'Читать', shuffle:'Другой рисунок', search:'Поиск', placeholder:'Номер SR, название или текст на двух языках',
    sort:'Сортировка', all:'Все темы', oldest:'Сначала старые', newest:'Сначала новые', az:'По названию',
    year:'Все годы', kinds:'Все записи', collections:'Все подборки', dialogue:'Диалоги', canon:'Канон', extra:'Дополнения',
    illustrated:'С иллюстрациями', reset:'Сбросить фильтры', more:'Показать ещё', results:'Найдено',
    nothing:'Ничего не нашлось', noResults:'Попробуйте другие слова или сбросьте фильтры.',
    empty:'Закладок пока нет', noSaved:'Нажмите на значок закладки у диалога, чтобы вернуться к нему позже.',
    saveHint:'Закладки хранятся в этом браузере.', bookmark:'В закладки', bookmarked:'В закладках',
    back:'К каталогу', toSaved:'К закладкам', toCollection:'К подборке', previous:'Предыдущий', next:'Следующий',
    first:'В начало', last:'В конец', source:'Публикации', draft:'Черновик перевода ИИ',
    note:'Примечание к переводу', adaptation:'Адаптация', copy:'Скопировать ссылку', copied:'Ссылка скопирована',
    light:'Светлая тема', dark:'Тёмная тема', menu:'Открыть меню', close:'Закрыть',
    date:'Дата публикации по московскому времени', mirrorDate:'Дата публикации в зеркале',
    onlyEnglish:'Русский текст пока не восстановлен. Ниже — сохранившаяся английская версия.',
    onlyRussian:'Английский перевод ещё готовится. Ниже — русский оригинал.',
    foot:'А роботу всё ещё грустно.', number:'Диалог', supplement:'Дополнение', image:'Иллюстрация к диалогу', imageFull:'Увеличить рисунок',
    original:'Открыть оригинал', readTime:'мин чтения', homeLink:'На главную', display:'Размер текста',
    smaller:'Уменьшить текст', larger:'Увеличить текст', updated:'Архив обновлён', retry:'Попробовать снова',
    loadError:'Не удалось открыть архив', nav:'Основная навигация', before:'Переходы перед текстом', after:'Переходы после текста'
  },
  en: {
    home:'Home', catalog:'All dialogues', arcs:'Collections', saved:'Bookmarks', about:'About',
    title:'The Robot Who Is Sad', intro:'I wander the world in search of an answer to a question I do not even know.',
    short:'Short conversations about the world, people, and what stays inside.',
    start:'Start reading', continue:'Continue reading', random:'Random dialogue',
    latest:'New dialogues', latestAll:'All dialogues', paths:'All collections', chance:'A chance encounter',
    read:'Read', shuffle:'Another drawing', search:'Search', placeholder:'SR number, title or text in either language',
    sort:'Sort by', all:'All themes', oldest:'Oldest first', newest:'Newest first', az:'By title',
    year:'All years', kinds:'All works', collections:'All collections', dialogue:'Dialogues', canon:'Canon', extra:'Extras',
    illustrated:'Illustrated', reset:'Clear filters', more:'Show more', results:'Found',
    nothing:'No matches', noResults:'Try different words or clear the filters.',
    empty:'No bookmarks yet', noSaved:'Select the bookmark beside a dialogue to read it later.',
    saveHint:'Bookmarks stay in this browser.', bookmark:'Bookmark', bookmarked:'Bookmarked',
    back:'Back to catalogue', toSaved:'Back to bookmarks', toCollection:'Back to collection', previous:'Previous', next:'Next',
    first:'First', last:'Last', source:'Publications', draft:'AI translation draft',
    note:'Translator’s note', adaptation:'Adaptation', copy:'Copy link', copied:'Link copied',
    light:'Light theme', dark:'Dark theme', menu:'Open menu', close:'Close',
    date:'Published in VK, Moscow time', mirrorDate:'Published on the mirror',
    onlyEnglish:'The Russian original has not yet been recovered. The surviving English version follows.',
    onlyRussian:'The English translation is still being prepared. The Russian original follows.',
    foot:'And the robot is still sad.', number:'Dialogue', supplement:'Extra', image:'Illustration for', imageFull:'Enlarge illustration',
    original:'Open original', readTime:'min read', homeLink:'Go home', display:'Text size',
    smaller:'Decrease text size', larger:'Increase text size', updated:'Archive updated', retry:'Try again',
    loadError:'Could not open the archive', nav:'Main navigation', before:'Navigation before the text', after:'Navigation after the text'
  }
};
const activeTheme = () => document.documentElement.dataset.theme;
const t = key => phrases[lang][key];
const label = item => item[lang] ?? item.en ?? item.ru ?? '';
const titleOf = story => label(story.title);
const shortTitle = story => displayTitle(story, lang);
const workKind = story => t({dialogue:'number', extra:'supplement', canon:'canon'}[story.kind]);
const dateOf = date => new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB',
  {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'}).format(new Date(date)).replace(/ г\.$/,'');
const time = story => `<time datetime="${story.date}" title="${t(story.dateSource==='vk'?'date':'mirrorDate')}">${dateOf(story.date)}</time>`;
const authorLinks = () => archive.meta.authors.map(author =>
  `<a href="${escape(author.url)}">${escape(author.name)}</a>`).join(lang === 'ru' ? ' и ' : ' and ');
const icons = {
  bookmark:'<path d="M6 4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17l-6-4-6 4z"/>',
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>', back:'<path d="M20 12H4m6-6-6 6 6 6"/>',
  search:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5"/>',
  book:'<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/>',
  moon:'<path d="M20.5 14.5A9 9 0 0 1 9.5 3.4a9 9 0 1 0 11 11.1z"/>',
  sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  shuffle:'<path d="M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3-1 5-4m4-5c2-3 3-3 5-3h2m-3-3 3 3-3 3"/>',
  menu:'<path d="M3 6h18M3 12h18M3 18h18"/>', close:'<path d="M5 5l14 14m0-14L5 19"/>',
  first:'<path d="M6 5v14m11-14-7 7 7 7"/>', last:'<path d="M18 5v14M7 5l7 7-7 7"/>',
  link:'<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 4a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/>',
  comments:'<path d="M8 18H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6l-5 4zM7 9h10M7 13h6"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  zoom:'<circle cx="10.5" cy="10.5" r="7"/><path d="m16 16 5 5m-10.5-13v5m-2.5-2.5h5"/>'
};
const icon = name => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const robotMark = `<svg class="robot-mark" width="46" height="46" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <g transform="rotate(-7 24 24)"><path d="M24 13V3M24 9l-7-4M24 11l7-2"/>
  <g fill="var(--accent)" stroke="none"><circle cx="17" cy="5" r="2.2"/><circle cx="24" cy="2.5" r="2.2"/><circle cx="31" cy="9" r="2.2"/></g>
  <path d="M6 30C5 19 11 13 22 13c14-1 20 4 20 17 0 8-7 10-18 10S6 38 6 30ZM6 25c-5-1-5 9 .5 9M42 25c5-1 5 9-.5 9M17 40v4h14v-4"/>
  <path stroke-width="3.6" d="m14 27 5-3m10 0 5 3"/><path d="M19 34q5-4 10 0"/></g></svg>`;
const action = (name, graphic, text) => `<button class="icon-button" data-action="${name}" title="${text}" aria-label="${text}">${icon(graphic)}</button>`;
const themeSwitch = () => activeTheme()==='dark' ? action('theme','sun',t('light')) : action('theme','moon',t('dark'));

function href(view = 'home', params = {}) {
  const query = new URLSearchParams({lang, ...params});
  for (const [key, value] of [...query]) if (!value) query.delete(key);
  return `#/${view === 'home' ? '' : view}?${query}`;
}
function parseRoute() {
  const [pathname, query = ''] = location.hash.slice(1).split('?');
  const parts = (pathname || '/').split('/').filter(Boolean);
  route = {view:parts[0] || 'home', id:parts[1], params:new URLSearchParams(query)};
  if (route.view === 'read') route.id = getStory?.(route.id)?.id || route.id;
  const defaultLang = route.view === 'read' ? 'ru' : readStore('language','ru');
  lang = (route.params.get('lang') || defaultLang) === 'en' ? 'en' : 'ru';
  writeStore('language', lang);
  document.documentElement.lang = lang;
}
const linkToStory = (story, arc = '') => readerHash(story, lang, arc);
function restoreReadingState() {
  const stored = readStore('saved', []);
  const ids = Array.isArray(stored) ? stored : [];
  saved = new Set(ids.map(key => getStory(key)?.id).filter(Boolean));
  if (saved.size !== ids.length || ids.some(id => !saved.has(id))) writeStore('saved', [...saved]);
  lastRead = readStore('progress', null);
  const story = getStory(lastRead?.id);
  if (story && lastRead.id !== story.id) {
    lastRead.id = story.id;
    writeStore('progress', lastRead);
  }
}
function bookmarkButton(story) {
  const on = saved.has(story.id);
  const title = t(on ? 'bookmarked' : 'bookmark');
  return `<button class="icon-button bookmark" data-action="bookmark" data-id="${story.id}" aria-pressed="${on}" title="${title}" aria-label="${title} — ${escape(shortTitle(story))}">${icon('bookmark')}</button>`;
}
function tagLinks(story) {
  return story.tags.map(id => `<a class="tag" href="${href('catalog',{tag:id})}">${escape(label(archive.tags.find(x=>x.id===id)))}</a>`).join('');
}
function shell(content) {
  const nav = ['home','catalog','arcs','saved','about'];
  return `<header class="site-header"><div class="wrap masthead">
    <a class="brand" href="${href()}" aria-label="SadRobo — ${t('homeLink')}">${robotMark}SadRobo</a>
    <div class="tools">
      <a class="icon-button" data-search href="${href('catalog')}" aria-label="${t('search')}" title="${t('search')}">${icon('search')}</a>
      ${themeSwitch()}
      <div class="language-control" role="group" aria-label="Language / Язык">${['ru','en'].map(code=>`<button data-action="language" data-lang="${code}" aria-pressed="${lang===code}" lang="${code}">${code.toUpperCase()}</button>`).join('')}</div>
      <button class="icon-button mobile-menu" data-action="menu" aria-label="${t('menu')}" aria-controls="navigation" aria-expanded="false">${icon('menu')}</button>
    </div>
    <nav id="navigation" aria-label="${t('nav')}">${nav.map(view=>`<a href="${href(view)}" ${route.view===view?'aria-current="page"':''}>${view==='saved'?icon('bookmark'):''}${t(view)}${view==='saved'?`<span id="saved-count">${saved.size||''}</span>`:''}</a>`).join('')}</nav>
  </div></header>
  <main class="wrap" id="main" tabindex="-1">${content}</main>
  <footer class="wrap footer"><div>${robotMark}<div>${t('foot')}<small>${authorLinks()}</small></div></div>
    <div><a href="${href('about')}">${lang==='ru'?'Авторство и лицензии':'Credits & licences'}</a>
    <a href="https://vk.ru/sadrobo">ВКонтакте</a><a href="https://t.me/sadrobo">Telegram</a><a href="https://github.com/drevendev/SadRobo">GitHub</a></div>
  </footer><div class="toast" role="status" id="toast"></div>`;
}

function sectionHeading(title, url, link) {
  return `<div class="section-heading"><h2>${title}</h2><a class="text-link" href="${url}">${link}${icon('arrow')}</a></div>`;
}

// One small same-origin snapshot serves the entire catalogue. A newly posted
// comment can reach this tab through the widget before Pages republishes it.
let counts = new Map(), nextCountRefresh = 0;
const liveCounts = new Map();
const countOf = id => liveCounts.get(id)?.count ?? counts.get(id) ?? 0;

function countLink(id, url) {
  const count = countOf(id);
  if (!count) return '';
  const title = lang === 'ru' ? 'Комментарии и ответы' : 'Comments and replies';
  return `<a class="comment-count" href="${escape(commentsHash(url))}" aria-label="${title} · ${count} · ${id}" title="${title}">${icon('comments')}${count}</a>`;
}

function countSlot(story, url) {
  return `<span class="count-slot" data-count-for="${story.id}" data-url="${escape(url)}">${countLink(story.id,url)}</span>`;
}

function refreshBadges() {
  for (const slot of document.querySelectorAll('[data-count-for]')) {
    const {countFor, url} = slot.dataset;
    if (Number(slot.textContent) !== countOf(countFor)) slot.innerHTML = countLink(countFor,url);
  }
  const total = $('.thread-total');
  if (total) total.textContent = countOf(route.id) || '';
}

async function refreshCounts() {
  const now = Date.now();
  if (now < nextCountRefresh) return;
  nextCountRefresh = now + 60000;
  try {
    const response = await fetch(new URL('./comment-counts.json',import.meta.url), {cache:'no-cache'});
    if (!response.ok) return;
    const snapshot = await response.json();
    counts = new Map(Object.entries(snapshot).filter(([,n])=>Number.isSafeInteger(n) && n > 0));
    for (const [id,entry] of liveCounts) {
      if (entry.until <= now || entry.count === counts.get(id)) liveCounts.delete(id);
    }
    refreshBadges();
  } catch { /* The archive and the reader work offline without counts. */ }
}

function card(story, {arc, recent = false} = {}) {
  const image = story.images[0];
  const query = route.params.get('q') || '';
  const text = excerpt(story, lang, query);
  const title = recent ? 'h3' : 'h2';
  const url = linkToStory(story,arc);
  return `<article class="story-card ${recent?'new-story':'result'}" id="item-${story.id}">
    ${image?`<img class="card-art${image.width>image.height?' landscape':''}" src="./${escape(image.path)}" alt="" loading="lazy" width="${image.width}" height="${image.height}">`:''}
    <div class="card-copy">
      <div class="metadata"><span>${story.id}</span>${time(story)}${story.kind!=='dialogue'?`<span>${workKind(story)}</span>`:''}${countSlot(story,url)}</div>
      <${title}><a href="${url}">${escape(shortTitle(story))}</a></${title}>
      ${recent ? '' : `${text?`<p>${escape(text)}</p>`:''}<div class="tags">${tagLinks(story)}</div>`}
    </div>${bookmarkButton(story)}
  </article>`;
}
function paths(arcs) {
  return `<div class="paths">${arcs.map((arc,i)=>{
    const count = archive.stories.filter(s=>s.arcs.includes(arc.id)).length;
    return `<a href="${href('catalog',{arc:arc.id})}"><span class="path-number">${String(i+1).padStart(2,'0')}</span>
      <span><strong>${escape(label(arc))}</strong><span>${escape(label(arc.description))}</span></span>
      <span class="path-count" aria-label="${lang==='ru'?'Записей':'Works'} ${count}">${count} ${icon('arrow')}</span></a>`;
  }).join('')}</div>`;
}
function encounter() {
  const {story, image} = featured;
  const url = linkToStory(story);
  return `<a href="${url}" class="featured-image-link" data-feature-id="${story.id}" aria-label="${t('read')} — ${escape(titleOf(story))}">
    <img src="./${escape(image.path)}" width="${image.width}" height="${image.height}" alt="" loading="lazy"></a>
    <div class="encounter-copy"><div class="eyebrow">${t('chance')} · ${story.id}${countSlot(story,url)}</div>
    <h2><a href="${url}">${escape(shortTitle(story))}</a></h2>
    <p>${escape(excerpt(story,lang))}</p>
    <div class="actions"><a class="text-link" href="${url}">${t('read')}${icon('arrow')}</a>
      <button class="text-link" data-action="shuffle-picture">${icon('shuffle')}${t('shuffle')}</button></div></div>`;
}
function home() {
  const dialogues = archive.stories.filter(x=>x.kind==='dialogue');
  const recent = dialogues.slice(-3).reverse();
  const first = archive.stories[0];
  const resume = getStory(lastRead?.id);
  return `<section class="cover">
    <div class="cover-copy">
      <h1>${lang==='ru'?'Робот, которому<br><em>грустно</em>':'The Robot<br>Who Is <em>Sad</em>'}</h1>
      <p>${t('intro')}</p>
      <div class="actions">
        <a class="button primary" href="${resume?linkToStory(resume,lastRead.arc):linkToStory(first)}">${icon('book')}${t(resume?'continue':'start')}</a>
        <button class="button" data-action="random">${icon('shuffle')}${t('random')}</button>
      </div>
      ${resume?`<div class="resume"><a href="${linkToStory(resume,lastRead.arc)}"><span>${resume.id}</span> ${escape(shortTitle(resume))}</a>
        <a href="${linkToStory(first)}" data-restart>${t('start')}</a></div>`:''}
    </div>
    <img class="cover-art" src="./cover${activeTheme()==='dark'?'-night':''}.webp" width="1536" height="1024" fetchpriority="high" alt="">
  </section>
  <section class="recent">
    ${sectionHeading(t('latest'),href('catalog',{sort:'newest',kind:'dialogue'}),t('latestAll'))}
    <div class="new-stories">${recent.map(s=>card(s,{recent:true})).join('')}</div>
  </section>
  ${featured?`<section class="encounter" aria-live="polite">${encounter()}</section>`:''}
  <section class="home-paths">${sectionHeading(t('arcs'),href('arcs'),t('paths'))}${paths(archive.arcs.slice(0,3))}</section>`;
}
function arcs() {
  return `<section class="listing"><h1>${t('arcs')}</h1>
    <p class="lead">${lang==='ru'?'Связанные диалоги в порядке публикации. Подборки составлены редакцией архива.':'Related dialogues in publication order, selected by the archive editors.'}</p>
    ${paths(archive.arcs)}</section>`;
}

function catalog(isSaved) {
  const params = Object.fromEntries(route.params);
  const arc = archive.arcs.find(x=>x.id===params.arc);
  const years = [...new Set(archive.stories.map(s=>s.date.slice(0,4)))].sort().reverse();
  const select = (key, title, values) => `<label><span class="sr-only">${title}</span>
    <select data-filter="${key}">${values.map(([id,text])=>`<option value="${escape(id)}" ${(params[key]||'')===id?'selected':''}>${escape(text)}</option>`).join('')}</select>
  </label>`;
  return `<section class="listing">
    ${arc&&!isSaved?`<a class="text-link" href="${href('arcs')}">${icon('back')}${t('arcs')}</a>`:''}
    <h1>${isSaved?t('saved'):arc?escape(label(arc)):t('catalog')}</h1>
    ${isSaved||arc?`<p class="lead">${isSaved?t('saveHint'):escape(label(arc.description))}</p>`:''}
    <form class="search-field" role="search">${icon('search')}
      <input id="catalog-query" name="q" type="search" value="${escape(params.q||'')}" placeholder="${t('placeholder')}" aria-label="${t('placeholder')}" autocomplete="off">
      <button type="submit">${t('search')}</button>
    </form>
    <div class="filters">
      ${select('year',t('year'),[['',t('year')],...years.map(y=>[y,y])])}
      ${select('kind',t('kinds'),[['',t('kinds')],...['dialogue','canon','extra','illustrated'].map(k=>[k,t(k)])])}
      ${select('arc',t('collections'),[['',t('collections')],...archive.arcs.map(a=>[a.id,label(a)])])}
      ${select('tag',t('all'),[['',t('all')],...archive.tags.map(tag=>[tag.id,label(tag)])])}
      ${select('sort',t('sort'),[['oldest',t('oldest')],['newest',t('newest')],['title',t('az')]])}
    </div>
    <div id="catalog-results"></div>
  </section>`;
}
function renderResults() {
  const holder = $('#catalog-results');
  if (!holder) return;
  const p = Object.fromEntries(route.params);
  const isSaved = route.view==='saved';
  const stories = filterStories(archive.stories,{query:p.q,tag:p.tag,arc:p.arc,year:p.year,kind:p.kind,
    sort:p.sort,lang,saved:isSaved?saved:null});
  const active = ['q','tag','arc','year','kind'].some(k=>p[k]);
  const empty = isSaved && !saved.size;
  holder.innerHTML = `<div class="results-bar">
    <span role="status">${t('results')} <b>${stories.length}</b></span>
    ${active?`<a class="text-link" href="${href(route.view)}">${t('reset')}${icon('close')}</a>`:''}</div>
    ${stories.length?`<div class="results">${stories.slice(0,visibleLimit).map(s=>card(s,{arc:p.arc})).join('')}</div>
      ${stories.length>visibleLimit?`<button class="button load-more" data-action="more">${t('more')} ${Math.min(24,stories.length-visibleLimit)}</button>`:''}`:
      `<div class="empty-state">${robotMark}<h2 tabindex="-1">${t(empty?'empty':'nothing')}</h2><p>${t(empty?'noSaved':'noResults')}</p>
      <a class="button" href="${href(empty?'catalog':route.view)}">${t(empty?'catalog':'reset')}</a></div>`}`;
}

function materialCredit(credit) {
  const names = credit.authors.map(person => person.url ? `<a href="${escape(person.url)}">${escape(person.name)}</a>` : escape(person.name)).join(', ') || (lang==='ru'?'уточняется':'being researched');
  const pending = !credit.authors.length || credit.status==='verified' ? '' : (lang==='ru'?' (уточняется)':' (unverified)');
  const license = credit.license?.status==='verified' ? ` <a href="${escape(credit.license.url)}">${escape(credit.license.id)}</a>` : '';
  return names + pending + license;
}
function workCredits(story) {
  return `<div class="work-credits"><p><strong>${lang==='ru'?'Авторство текста':'Text credits'}:</strong> ${materialCredit(story.credits.text)}</p>${story.images.length?`<p><strong>${lang==='ru'?'Авторство рисунка':'Illustration credits'}:</strong> ${materialCredit(story.images[0].credits)}</p>`:''}${lang==='en'&&story.credits.translations.en?`<p><strong>Translation:</strong> ${materialCredit(story.credits.translations.en)}</p>`:''}</div>`;
}
function readingTitle(story) {
  const title = titleOf(story);
  const name = shortTitle(story);
  if (title===name) return escape(title);
  return `<span class="reading-title-prefix">${escape(title.slice(0,-name.length).trim())}</span> <span class="reading-title-name">${escape(name)}</span>`;
}

function renderBody(text) {
  const sourceLookup = new Map(archive.stories.flatMap(s=>s.sources.map(source=>[source.url.replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/,''),s])));
  return text.split(/\n\s*\n/).map(paragraph=>`<p>${paragraph.split(/(https?:\/\/[^\s<>]+)/g).map(part=>{
    if (!/^https?:\/\//.test(part)) return escape(part).replace(/^- /gm,'— ');
    const target = sourceLookup.get(part.replace(/^https?:\/\/(?:www\.)?/,'').replace(/\/$/,''));
    return target?`<a href="${linkToStory(target)}">${escape(part)}</a>`:`<a href="${escape(part)}">${escape(part)}</a>`;
  }).join('')}</p>`).join('');
}

function sequenceControls(list, index, arc, position) {
  function control(i, name, graphic, reverse = false) {
    const item = list[i];
    const label = t(name);
    const enabled = item && i !== index;
    const adjacent = name === 'next' || name === 'previous';
    const caption = adjacent ? `<span>${label}${position==='after' && enabled ? ` · ${item.id}<strong>${escape(shortTitle(item))}</strong>`:''}</span>` : '';
    const attrs = `class="${name}" title="${label}" aria-label="${label}${enabled?' — '+item.id+' '+escape(shortTitle(item)):''}"`;
    const inner = reverse ? caption + icon(graphic) : icon(graphic) + caption;
    return enabled ? `<a ${attrs} href="${linkToStory(item,arc)}">${inner}</a>`
      : `<span ${attrs} aria-disabled="true">${inner}</span>`;
  }
  return `<nav class="sequence ${position}" aria-label="${t(position)}">
    ${control(0,'first','first')}${control(index-1,'previous','back')}
    ${list.length>1?action('random','shuffle',t('random')):''}
    ${control(index+1,'next','arrow',true)}${control(list.length-1,'last','last')}
  </nav>`;
}
function illustration(story, image) {
  const alt = escape(t('image')+' «'+shortTitle(story)+'»');
  const src = './'+escape(image.path);
  return `<figure class="reading-illustration">
    <button data-action="zoom" aria-label="${t('imageFull')}">
      <img src="${src}" width="${image.width}" height="${image.height}" alt="${alt}">
      <span>${icon('zoom')}</span>
    </button>
    <dialog aria-label="${alt}">
      <div class="picture-toolbar"><a href="${src}">${t('original')}</a>
        <button data-action="magnify" aria-pressed="false" aria-label="${lang==='ru'?'Увеличить вдвое':'Double size'}">2×</button>
        ${action('close','close',t('close'))}
      </div>
      <div class="picture-viewport" tabindex="0"><img src="${src}" alt="${alt}"></div>
    </dialog>
  </figure>`;
}
function sources(story) {
  const platforms = {proza:'Проза.ру',telegram:'Telegram',tumblr:'Tumblr',vk:'ВКонтакте'};
  const primary = lang==='ru'?'первоисточник':'primary source';
  const mirror = lang==='ru'?'зеркало':'mirror';
  return `<aside class="reading-sources">
    <h2>${t('source')}</h2>
    <div class="source-links">${story.sources.map(s=>`<a href="${escape(s.url)}">${platforms[s.platform]} (${s.role==='primary'?primary:mirror})</a>`).join('')}</div>
    ${workCredits(story)}
    <p>${lang==='ru'?'Соавторы проекта':'Project coauthors'} ${authorLinks()}</p>
    <a href="${href('about')}">${lang==='ru'?'Об авторстве и лицензиях':'Credits and licensing'}</a>
  </aside>`;
}
function comments(story) {
  const ru = lang === 'ru';
  return `<details class="comments">
    <summary>${icon('comments')}<span>${ru?'Комментарии и реакции':'Comments and reactions'}</span><b class="thread-total">${countOf(story.id)||''}</b><small>GitHub</small>${icon('down')}</summary>
    <div class="comments-content">
      <p>${ru?'Комментарии видны всем. Чтобы ответить или поставить лайк, войдите через GitHub. Нажмите на смайлик, чтобы выбрать реакцию.':'Everyone can read comments. Sign in with GitHub to post or react. Use the smiley button to choose a reaction.'}</p>
      <p role="status">${ru?'Загружаем обсуждение…':'Loading discussion…'}</p>
      <div class="comments-error" hidden>
        <p>${ru?'Не удалось загрузить комментарии.':'Comments could not be loaded.'}</p>
        <button class="text-link">${t('retry')}</button>
        <a href="https://github.com/drevendev/SadRobo/discussions" target="_blank" rel="noopener noreferrer">GitHub Discussions ↗</a>
      </div>
    </div>
  </details>`;
}
function readingSequence(story) {
  const arc = story.arcs.find(id=>id===route.params.get('arc')) || '';
  return {arc, list:arc ? archive.stories.filter(s => s.arcs.includes(arc)) : archive.stories};
}
function reader() {
  const story = getStory(route.id);
  if (!story) return `<section class="empty-state"><h1>${lang==='ru'?'Диалог не найден':'Dialogue not found'}</h1><a class="button" href="${href('catalog')}">${t('back')}</a></section>`;
  const {arc, list} = readingSequence(story);
  const index = list.indexOf(story);
  const from = history.state?.from;
  const back = from ? href(from.view,{...from.params,lang}) : href('catalog',{arc});
  const bodyLang = story.text[lang] != null ? lang : lang==='ru'?'en':'ru';
  const body = story.text[bodyLang] || '';
  const minutes = Math.ceil(body.split(/\s+/).length/190);
  const {adaptationNote,translatorNote,status} = story.translation;
  return `<section class="reader-page">
    <div class="reader-toolbar">
      <a class="text-link" href="${back}" data-return>${icon('back')}${t(from?.view==='saved'?'toSaved':arc?'toCollection':'back')}</a>
      ${sequenceControls(list,index,arc,'before')}
      <div class="reader-actions">
        ${body?`<div class="size-control" role="group" aria-label="${t('display')}">
          <button data-action="font-down" title="${t('smaller')}" aria-label="${t('smaller')}" aria-disabled="${fontSize===16}">A−</button>
          <button data-action="font-up" title="${t('larger')}" aria-label="${t('larger')}" aria-disabled="${fontSize===26}">A+</button>
        </div>`:''}
        ${action('copy','link',t('copy'))}${bookmarkButton(story)}
      </div>
    </div>
    <article>
      <div class="spread ${story.images.length&&body?'illustrated':''}">
        <div class="reading-copy">
          <header class="reading-header">
            <div class="metadata">
              <span>${workKind(story)} ${story.id}</span>${time(story)}${body?`<span>${minutes} ${t('readTime')}</span>`:''}
            </div>
            <h1>${readingTitle(story)}</h1>
            ${lang==='en'&&body&&status==='ai-draft'?`<a class="note" href="${href('about')}">${t('draft')}</a>`:''}
          </header>
          ${story.contentNote?`<p class="note">${escape(label(story.contentNote))}</p>`:''}
          ${bodyLang!==lang?`<p class="note">${t(bodyLang==='en'?'onlyEnglish':'onlyRussian')}</p>`:''}
          ${body?`<div class="story-body" lang="${bodyLang}" style="--reading-size:${fontSize/16}rem">${renderBody(body)}</div>`:''}
        </div>
        ${story.images.map(image=>illustration(story,image)).join('')}
      </div>
      ${lang==='en'&&(adaptationNote||translatorNote)?`<aside class="note">
        ${adaptationNote?`<p><strong>${t('adaptation')}.</strong> ${escape(adaptationNote)}</p>`:''}
        ${translatorNote?`<p><strong>${t('note')}.</strong> ${escape(translatorNote)}</p>`:''}
      </aside>`:''}
      <div class="tags">${tagLinks(story)}</div>
      ${sequenceControls(list,index,arc,'after')}
      ${comments(story)}
      ${sources(story)}
    </article>
    <div id="reading-progress" aria-hidden="true"></div>
  </section>`;
}

function about() {
  const ru = lang==='ru';
  return `<section class="about-page"><div class="page-heading"><h1>${t('about')}</h1>
    <p>${t('short')}</p></div><div class="about-prose">
    <h2>${ru?'Робот и его мир':'The robot and his world'}</h2>
    <p>${ru?'Робот скитается по миру в поисках ответа на неизвестный вопрос. Он встречает людей, идеи, вещи и других роботов. Ему грустно.':'The robot wanders the world in search of an answer to an unknown question. He meets people, ideas, things and other robots. He is sad.'}</p>
    <p>${ru?'«Робот, которому грустно» создан в соавторстве':'The Robot Who Is Sad was created jointly by'} ${authorLinks()}. ${ru?'Здесь можно читать по порядку, искать сразу на двух языках и собирать собственные закладки.':'Read in order, search both languages and collect your own bookmarks.'}</p>
    <h2>${ru?'Комментарии':'Comments'}</h2>
    <p>${ru?'У каждой записи своё обсуждение, общее для двух языков. Число рядом со значком на карточке учитывает комментарии и ответы. Нажмите на него, чтобы открыть обсуждение через':'Each work has a discussion shared by both languages. The number on the card counts comments and replies. Select it to open the discussion via'} <a href="https://giscus.app/">Giscus</a>. ${ru?'Читать можно без входа. Для комментариев и реакций нужно войти через GitHub. Обсуждения открыты всем в':'Anyone can read the thread. Sign in with GitHub to post or react. Discussions are public in'} <a href="https://github.com/drevendev/SadRobo/discussions">GitHub Discussions</a>.</p>
    <h2>${ru?'Источники и полнота':'Sources and coverage'}</h2>
    <p>${ru?'Первоисточник проекта — ВКонтакте. Telegram, Проза.ру и Tumblr — зеркала. При восстановлении тексты, иллюстрации и первоначальная хронология сверяются с VK.':'VK is the project’s primary source. Telegram, Proza.ru and Tumblr are mirrors. Restored texts, illustrations and original publication order are checked against VK.'}</p>
    <ul>
    <li><a href="https://vk.ru/sadrobo">ВКонтакте</a>: ${ru?'первоисточник; в архиве сохранено '+archive.meta.vk.posts+' публикаций. Даты и последовательность взяты из VK, начиная с 2013 года. Скрытые и удалённые посты эта выгрузка не подтверждает.':'primary source; the archive includes '+archive.meta.vk.posts+' posts, with VK dates and order starting in 2013. This does not establish coverage of hidden or deleted posts.'}</li>
    <li><a href="https://t.me/sadrobo">Telegram</a>: ${ru?'зеркало; доступные публикации до сообщения № 61. Служебные записи сохранены в выгрузке и исключены из читалки.':'mirror; the accessible public feed through message 61. Service messages are retained in the source files and omitted from the reader.'}</li>
    <li><a href="https://proza.ru/avtor/sadrobo">Проза.ру</a>: ${ru?'зеркало; 244 публикации. Совпадающие тексты объединены с VK. Три дополнения без найденного поста VK сохранены с датами зеркал.':'mirror; 244 publications. Matching works share a VK record. Three supplements with no matching VK post retain mirror dates.'}</li>
    <li><a href="https://therobotwhoissad.tumblr.com/">Tumblr</a>: ${ru?'зеркало прежней английской редакции; 10 публикаций и иллюстрации. Русский «Олимпийский огонь» восстановлен из VK, прежняя английская версия сохранена.':'mirror of the earlier English edition; 10 posts and illustrations. The Russian Olympic Flame has been recovered from VK; its original English edition is preserved.'}</li></ul>
    <p>${ru?'Фотографии VK: сохранено':'VK photos downloaded:'} ${archive.meta.vk.downloadedPhotos} / ${archive.meta.vk.photos}. ${ru?'Не скачано:':'Missing:'} ${archive.meta.vk.missingPhotos}. <a href="./downloads/content/vk-missing-photos.md">${ru?'Список недостающих фото и ошибок':'Missing photos and error report'} ↓</a></p>
    <p>${ru?'Даты VK показаны по московскому времени. Точный Unix timestamp сохранён в данных. Четыре монолога Джорджа Мартина возвращены к отдельным исходным постам; собранная версия зеркала сохранена в исходниках.':'VK dates use Moscow time; exact Unix timestamps are retained. Four George Martin monologues follow their separate original posts; the collected mirror edition remains in the source files.'}</p>
    <p>${ru?'Точные повторы объединяются с сохранением ссылок. Похожие названия не считаются дублями: например, разные встречи с Создателем или Зеркалом остаются отдельными. Арки и темы — редакторская навигация.':'Exact repeats are merged while retaining their source links. Similar titles are not duplicates: different encounters with Creator or Mirror remain separate. Arcs and themes are editorial navigation.'}</p>
    <h2>${ru?'Авторы отдельных работ':'Individual contributors'}</h2>
    <p>${ru?'Часть диалогов и рисунков прислана участниками сообщества. Автор текста и художник могут быть разными людьми. Dreven и FreeSlave — соавторы проекта; авторство каждой работы устанавливается отдельно. Пока оно не проверено, в подписи указано «уточняется». Это не означает, что работа анонимная или принадлежит соавторам проекта.':'Some dialogues and illustrations were contributed by community members. Writers and artists may be different people. Dreven and FreeSlave are the project coauthors; each work’s authorship is recorded separately. Unchecked credits are marked as being researched, without assigning them to the project coauthors.'}</p>
    <p>${ru?'Лицензия CC BY 4.0 не назначается автоматически присланным материалам и их переводам: сведения о правах проверяются отдельно для текста и изображения. Подтверждённые имена, источники и лицензии сохраняются в скачиваемых данных.':'CC BY 4.0 is not automatically assigned to contributed works or their translations. Rights are checked separately for text and images. Confirmed names, evidence and licences are included in the downloadable data.'}</p>
    <p>${ru?'Подтверждено авторство текстов:':'Verified text credits:'} ${archive.meta.attribution.textsVerified} / ${archive.meta.attribution.textsTotal}; ${ru?'иллюстраций:':'illustrations:'} ${archive.meta.attribution.illustrationsVerified} / ${archive.meta.attribution.illustrationsTotal}. <a href="https://github.com/drevendev/SadRobo/issues/1">${ru?'Ход восстановления авторства':'Attribution research'}</a></p>
    <h2>${ru?'Английская редакция':'The English edition'}</h2>
    <p>${ru?'Перевод опирается на прежние образцы Tumblr: простые фразы, короткие диалоги, буквальная логика и сухие развязки. В английской адаптации смягчены отдельные грубые или натуралистичные места; существенные изменения отмечены под текстом. Русский оригинал не редактировался.':'The translation follows the earlier Tumblr examples: simple phrases, short exchanges, literal logic and dry endings. Some harsh or graphic passages are softened in the English adaptation; material changes are noted beneath the text. The Russian original is preserved.'}</p>
    <p>${ru?'Все новые английские переводы отмечены как черновики AI. Авторская вычитка ещё требуется. Исходная английская версия Tumblr также сохранена в выгрузке.':'All new English translations are marked as AI drafts and still need author review. The original Tumblr English edition is also preserved in the downloads.'}</p>
    <h2>${ru?'Использование и атрибуция':'Reuse and attribution'}</h2>
    <p>${ru?'Собственные материалы соавторов проекта, для которых подтверждены их права, распространяются по':'The project coauthors’ own materials, where their rights are confirmed, are available under'} <a href="https://creativecommons.org/licenses/by/4.0/">Creative Commons Attribution 4.0 International (CC BY 4.0)</a>. ${ru?'Для таких материалов разрешены копирование, изменения и коммерческое использование с атрибуцией. Указывайте фактических авторов конкретного материала и источник, добавляйте ссылку на лицензию и отмечайте изменения.':'Such materials may be copied, adapted and used commercially with attribution. Credit the actual contributors to the specific material and the source, link the licence and indicate changes.'}</p>
    <blockquote>${ru?'«Робот, которому грустно» — Dreven и FreeSlave. Источник: github.com/drevendev/SadRobo. CC BY 4.0. Изменения: [описание].':'The Robot Who Is Sad — Dreven and FreeSlave. Source: github.com/drevendev/SadRobo. CC BY 4.0. Changes: [description].'}</blockquote>
    <p>${ru?'Права на упоминаемых чужих персонажей, товарные знаки и возможные сторонние элементы иллюстраций остаются у их правообладателей. Код читалки — MIT.':'Referenced third-party characters, trademarks and any third-party elements in illustrations remain with their respective rightsholders. The reader code is MIT licensed.'}</p>
    <p>${ru?'Дневная и ночная обложки созданы с помощью ИИ по мотивам':'The day and night covers were generated with AI based on'} <a href="${linkToStory(archive.stories[0])}">${ru?'первого рисунка робота':'the first drawing of the robot'}</a>. ${ru?'Оригиналы иллюстраций сохранены в диалогах.':'The dialogues retain their original illustrations.'}</p>
    <h2>${ru?'Скачать и продолжить':'Download and contribute'}</h2><div class="download-links"><a href="./downloads/stories.json" download>JSON RU + EN ↓</a><a href="https://github.com/drevendev/SadRobo/tree/master/content">${ru?'Исходный архив':'Source archive'}</a><a href="./downloads/ATTRIBUTION.md">${ru?'Атрибуция':'Attribution'} ↓</a><a href="https://github.com/drevendev/SadRobo/issues">${ru?'Исправить или дополнить':'Corrections & additions'}</a></div><p class="muted">${ru?'Закладки, тема, размер текста и место чтения хранятся локально в браузере. Аналитики и внешних шрифтов нет.':'Bookmarks, theme, text size and reading position stay in your browser. No analytics or external fonts.'}</p><p class="eyebrow">${t('updated')} ${dateOf(archive.meta.updated)}</p></div></section>`;
}

let queryTimer, toastTimer, pendingState, nextFocus, unbindComments;
history.scrollRestoration = 'manual';

function render() {
  clearTimeout(queryTimer);
  unbindComments?.();
  unbindComments = null;
  const openThread = $('.comments[open]') && route.id;
  const oldView = route?.view;
  parseRoute();
  if (pendingState) {
    history.replaceState(pendingState,'');
    pendingState = null;
  }
  visibleLimit = history.state?.limit || 24;
  if (route.view==='home' && (oldView!=='home' || !featured)) {
    featured = selectIllustration(archive.stories, featured?.key);
  }
  const story = route.view==='read' && getStory(route.id);
  const views = {home, catalog:()=>catalog(false), saved:()=>catalog(true), arcs, read:reader, about};
  const content = Object.hasOwn(views,route.view) ? views[route.view]() :
    `<section class="empty-state"><h1>404</h1><a href="${href()}">${t('homeLink')}</a></section>`;
  $('#app').innerHTML = shell(content);
  $('.skip-link').textContent = lang==='ru'?'Перейти к содержимому':'Skip to content';
  document.title = (story ? story.id + ' · ' + titleOf(story) : route.view==='home'?t('title'):t(route.view)||'404') + ' — SadRobo';
  renderResults();
  refreshCounts();
  if (story && (story.id!==lastRead?.id || history.state?.restart)) {
    lastRead = {id:story.id, scroll:history.state?.restart ? 0 : history.state?.readingTop || 0, progress:0};
    history.replaceState({...history.state,restart:false},'');
  }
  if (story) {
    lastRead.arc = story.arcs.includes(route.params.get('arc')) ? route.params.get('arc') : '';
    writeStore('progress',lastRead);
    const show = route.params.get('comments') === '1' || openThread === story.id;
    unbindComments = bindComments($('.comments'), story, lang, linkToStory(story,lastRead.arc), show, count => {
      liveCounts.set(story.id,{count,until:Date.now()+120000});
      refreshBadges();
    });
  }
  const returnItem = getStory(history.state?.item);
  const focus = nextFocus || returnItem && `#item-${returnItem.id} ${history.state?.comments?'.comment-count':'h2 a'}`;
  nextFocus = null;
  const target = focus && ($(focus) || $('.result h2 a') || $('.empty-state h2')) || $('#main');
  const top = story ? lastRead.scroll || 0 : history.state?.top || 0;
  window.scrollTo(0,top);
  target.focus({preventScroll:true});
  if (target!==$('#main') && (target.getBoundingClientRect().bottom>innerHeight || target.getBoundingClientRect().top<0)) {
    target.scrollIntoView({block:'center'});
  }
  if (story) {
    const current = route;
    document.fonts.ready.then(()=>{
      if (current!==route) return;
      if (route.params.get('comments') === '1') $('.comments').scrollIntoView();
      trackPosition(true);
    });
  }
}
function trackPosition(flush=false) {
  const bar = $('#reading-progress');
  if (!bar || lastRead?.id!==route.id) return;
  const total = document.documentElement.scrollHeight-innerHeight;
  const progress = total>0?Math.min(100,Math.round(scrollY/total*100)):100;
  bar.style.width = progress+'%';
  lastRead = {...lastRead,scroll:Math.max(0,scrollY),progress};
  if (flush || Date.now()-lastScroll>350) {
    writeStore('progress',lastRead);
    lastScroll = Date.now();
  }
}
function notify(text) {
  clearTimeout(toastTimer);
  $('#toast').textContent = text;
  $('#toast').classList.add('visible');
  toastTimer = setTimeout(()=>$('#toast')?.classList.remove('visible'),2500);
}
function setMenu(open) {
  const toggle = $('.mobile-menu');
  toggle.setAttribute('aria-expanded',String(open));
  toggle.setAttribute('aria-label',t(open?'close':'menu'));
  toggle.innerHTML = icon(open?'close':'menu');
  $('#navigation').classList.toggle('is-open',open);
}
function filterQuery({refresh=true} = {}) {
  clearTimeout(queryTimer);
  const params = route.params;
  const q = $('#catalog-query').value;
  if ((params.get('q') || '') === q) return;
  if (q.trim()) params.set('q',q);
  else params.delete('q');
  visibleLimit = 24;
  history.replaceState(null,'',href(route.view,Object.fromEntries(params)));
  if (refresh) renderResults();
}
function toggleBookmark(button) {
  const id = button.dataset.id;
  const story = getStory(id);
  saved.has(id)?saved.delete(id):saved.add(id);
  writeStore('saved',[...saved]);
  $('#saved-count').textContent = saved.size||'';
  if (route.view==='saved') {
    const index = [...document.querySelectorAll('.result .bookmark')].indexOf(button);
    renderResults();
    const remaining = document.querySelectorAll('.result .bookmark');
    (remaining[index] || remaining[remaining.length-1] || $('.empty-state h2')).focus();
  } else {
    for (const mark of document.querySelectorAll(`.bookmark[data-id="${id}"]`)) mark.outerHTML = bookmarkButton(story);
    $(`.bookmark[data-id="${id}"]`).focus({preventScroll:true});
  }
}
function randomStory() {
  const current = route.view==='read' && getStory(route.id);
  const {arc, list} = current ? readingSequence(current) : {arc:'', list:archive.stories};
  const choices = list.filter(story => current ? story !== current : story.kind === 'dialogue');
  if (!choices.length) return;
  if (current) {
    history.replaceState({...history.state,readingTop:scrollY},'');
    pendingState = {from:history.state?.from};
  }
  location.hash = linkToStory(choices[Math.floor(Math.random()*choices.length)],arc);
}
function changeLanguage(code) {
  if (lang===code) return;
  if ($('#catalog-query')) filterQuery({refresh:false});
  trackPosition(true);
  nextFocus = `[data-lang="${code}"]`;
  pendingState = {...history.state,limit:visibleLimit,top:scrollY};
  const story = route.view === 'read' && getStory(route.id);
  location.hash = story ? readerHash(story, code, route.params.get('arc'))
    : href(route.view==='read'?'read/'+route.id:route.view,{...Object.fromEntries(route.params),lang:code});
}
function changeTheme() {
  const theme = activeTheme()==='dark'?'light':'dark';
  document.documentElement.dataset.theme = theme;
  syncCommentTheme();
  try {localStorage.setItem('sadrobo-theme',theme);}catch{}
  $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
  if ($('.cover-art')) $('.cover-art').src = theme==='dark'?'./cover-night.webp':'./cover.webp';
  $('[data-action="theme"]').outerHTML = themeSwitch();
  $('[data-action="theme"]').focus({preventScroll:true});
}
function changeFont(increase) {
  fontSize = Math.min(26,Math.max(16,fontSize+(increase?2:-2)));
  writeStore('font',fontSize);
  $('.story-body').style.setProperty('--reading-size',fontSize/16+'rem');
  $('[data-action="font-down"]').setAttribute('aria-disabled',fontSize===16);
  $('[data-action="font-up"]').setAttribute('aria-disabled',fontSize===26);
  trackPosition(true);
}

document.addEventListener('input',event=>{
  if (event.target.id!=='catalog-query') return;
  clearTimeout(queryTimer);
  queryTimer = setTimeout(filterQuery,150);
});
document.addEventListener('change',event=>{
  const key = event.target.dataset.filter;
  if (!key) return;
  filterQuery();
  nextFocus = `[data-filter="${key}"]`;
  location.hash = href(route.view,{...Object.fromEntries(route.params),[key]:event.target.value});
});
document.addEventListener('submit',event=>{
  if (!event.target.matches('.search-field')) return;
  event.preventDefault();
  filterQuery();
});
document.addEventListener('focusin',event=>{
  if ($('#navigation.is-open') && !event.target.closest('#navigation, .mobile-menu')) setMenu(false);
});
document.addEventListener('click',async event=>{
  if (event.target.matches('dialog')) {
    const box = event.target.getBoundingClientRect();
    if (event.clientY<box.top || event.clientY>box.bottom ||
        event.clientX<box.left || event.clientX>box.right) event.target.close();
    return;
  }
  if ($('#navigation.is-open') && !event.target.closest('.mobile-menu')) setMenu(false);
  const link = event.target.closest('a');
  if (link) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || link.target) return;
    if (link.matches('.skip-link')) {
      event.preventDefault();
      $('#main')?.focus();
      $('#main')?.scrollIntoView();
      return;
    }
    if (link.hasAttribute('data-search')) {
      if (route.view==='catalog') {
        event.preventDefault();
        $('#catalog-query').focus();
        $('#catalog-query').scrollIntoView({block:'center'});
        return;
      }
      nextFocus = '#catalog-query';
    }
    if (link.hash.startsWith('#/read/')) {
      if (route.view==='catalog' || route.view==='saved') {
        filterQuery({refresh:false});
        const from = {view:route.view,params:Object.fromEntries(route.params),limit:visibleLimit,top:scrollY,
          item:link.closest('.story-card').id.slice(5),comments:link.classList.contains('comment-count')};
        history.replaceState(from,'');
        pendingState = {from};
      } else if (route.view==='read') {
        history.replaceState({...history.state,readingTop:scrollY},'');
        pendingState = {from:history.state?.from};
      } else if (link.hasAttribute('data-restart')) pendingState = {restart:true};
    }
    if (link.hasAttribute('data-return') && history.state?.from) pendingState = history.state.from;
    trackPosition(true);
    return;
  }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  switch (button.dataset.action) {
    case 'menu': setMenu(button.getAttribute('aria-expanded')!=='true'); break;
    case 'language': changeLanguage(button.dataset.lang); break;
    case 'theme': changeTheme(); break;
    case 'bookmark': toggleBookmark(button); break;
    case 'shuffle-picture':
      featured = selectIllustration(archive.stories,featured.key);
      $('.encounter').innerHTML = encounter();
      $('[data-action="shuffle-picture"]').focus({preventScroll:true});
      break;
    case 'random': randomStory(); break;
    case 'more': {
      const firstAdded = visibleLimit;
      visibleLimit += 24;
      history.replaceState({...history.state,limit:visibleLimit},'');
      renderResults();
      document.querySelectorAll('.result h2 a')[firstAdded]?.focus();
      break;
    }
    case 'font-up': changeFont(true); break;
    case 'font-down': changeFont(false); break;
    case 'zoom': {
      const dialog = $('dialog');
      dialog.querySelector('[data-action="magnify"]').setAttribute('aria-pressed','false');
      dialog.querySelector('.picture-viewport img').removeAttribute('style');
      dialog.showModal();
      break;
    }
    case 'magnify': {
      const viewport = $('.picture-viewport');
      const image = viewport.querySelector('img');
      const enlarge = button.getAttribute('aria-pressed')==='false';
      const width = image.clientWidth;
      button.setAttribute('aria-pressed',String(enlarge));
      image.style.width = enlarge ? width*2+'px' : '';
      viewport.scrollLeft = (viewport.scrollWidth-viewport.clientWidth)/2;
      viewport.scrollTop = (viewport.scrollHeight-viewport.clientHeight)/2;
      break;
    }
    case 'close': $('dialog').close(); break;
    case 'retry': load(); break;
    case 'copy': {
      const url = new URL(linkToStory(getStory(route.id)), location.href);
      url.search = '';
      try {await navigator.clipboard.writeText(url.href);notify(t('copied'));}
      catch {window.prompt(t('copy'),url.href);}
      break;
    }
  }
});
document.addEventListener('keydown',event=>{
  if ($('dialog[open]')) return;
  if ($('#navigation.is-open')) {
    if (event.key==='Escape') {setMenu(false);$('.mobile-menu').focus();}
    return;
  }
  if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.defaultPrevented || event.repeat) return;
  if (event.target.matches('input,select,textarea,[contenteditable]')) return;
  if (event.key==='ArrowRight') $('.before a.next')?.click();
  if (event.key==='ArrowLeft') $('.before a.previous')?.click();
});
window.addEventListener('hashchange',()=>{if (archive) render();});
document.addEventListener('visibilitychange',()=>{if (archive && !document.hidden) refreshCounts();});
window.addEventListener('scroll',()=>trackPosition(),{passive:true});
window.addEventListener('pagehide',()=>trackPosition(true));
window.addEventListener('scrollend',()=>trackPosition(true));

async function load() {
  parseRoute();
  $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim();
  if ($('[data-action="retry"]')) $('[data-action="retry"]').disabled = true;
  try {
    const response = await fetch(new URL('./archive.json',import.meta.url));
    if (!response.ok) throw new Error('Archive HTTP '+response.status);
    archive = await response.json();
    getStory = createStoryLookup(archive.stories);
    restoreReadingState();
    render();
  } catch (error) {
    archive = null;
    $('#app').innerHTML = `<main id="main" class="empty-state">${robotMark}<h1>${t('loadError')}</h1>
      <button class="button primary" data-action="retry">${t('retry')}</button><a href="https://github.com/drevendev/SadRobo">GitHub</a></main>`;
    $('[data-action="retry"]').focus();
    console.error(error);
  }
}
load();
