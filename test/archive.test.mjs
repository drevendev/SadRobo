import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { loadArchive, numberStories, root } from '../scripts/archive.mjs';
import { createStoryLookup, readerHash } from '../public/links.mjs';
import { filterStories, normalize } from '../public/search.mjs';
import { illustratedEntries, selectIllustration } from '../public/featured.mjs';

const archive = await loadArchive();

test('every exported VK post has one work with original text, exact time and source order', async () => {
  const vk = JSON.parse(await readFile(path.join(root,'content/vk.json'),'utf8'));
  const mapping = JSON.parse(await readFile(path.join(root,'content/vk-mapping.json'),'utf8'));
  const primary = archive.stories.filter(s => s.dateSource === 'vk');
  assert.equal(vk.posts.length,325);
  assert.equal(vk.posts.length,archive.meta.vk.posts);
  assert.equal(vk.posts.length,archive.meta.vk.reportedPosts);
  assert.equal(primary.length,vk.posts.length);
  assert.equal(new Set(primary.map(s => s.vkPostId)).size,primary.length);
  for (const [index,post] of vk.posts.entries()) {
    const story = primary[index];
    assert.equal(story.legacyId,mapping[post.id]);
    assert.equal(story.timestamp,post.date);
    assert.equal(Date.parse(story.publishedAt)/1000,post.date);
    const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Moscow',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(post.date*1000));
    const part = name => parts.find(p=>p.type===name).value;
    assert.equal(story.date,`${part('year')}-${part('month')}-${part('day')}`,post.id);
    assert.equal(story.sources[0].url,post.url);
    assert.equal(story.sources[0].role,'primary');
    const raw = post.text.trim();
    const body = raw.startsWith('Робот, которому грустно') ? raw.split('\n').slice(1).join('\n').trim() : raw;
    assert.equal(story.text.ru,body,post.id);
    if(index) assert.ok(story.timestamp>=primary[index-1].timestamp);
  }
  assert.equal(primary[0].date,'2013-11-28');
  const mirrors = archive.stories.filter(s => s.dateSource === 'mirror');
  assert.equal(mirrors.length,3);
  assert.ok(mirrors.every(s => s.contentNote.ru && !s.sources.some(x => x.role === 'primary')));
  const missing = JSON.parse(await readFile(path.join(root,'content/vk-missing-photos.json'),'utf8'));
  assert.equal(missing.length,archive.meta.vk.missingPhotos);
  assert.equal(Object.keys(vk.photos).length,320);
  assert.equal(Object.keys(vk.photos).length,archive.meta.vk.photos);
  assert.equal(Object.values(vk.photos).filter(p=>p.path).length,archive.meta.vk.downloadedPhotos);
  assert.ok(missing.every(p=>p.works.length && p.error));
});

test('December 2026 additions keep VK dates, full dialogue, verified mirror and one local illustration', async () => {
  const telegram = JSON.parse(await readFile(path.join(root,'content/telegram.json'),'utf8'));
  const additions = [
    [830,59,'2026-12-15','Оранжевый дроид'],
    [832,60,'2026-12-26','Когда'],
    [834,61,'2026-12-30','Потерянный эпизод']
  ];
  for (const [vkId,tgId,date,title] of additions) {
    const story = archive.stories.find(s => s.vkPostId === '-62019209_' + vkId);
    const mirror = telegram.posts.find(p => p.id === tgId);
    assert.equal(story.legacyId,'tg-' + String(tgId).padStart(3,'0'));
    assert.equal(story.date,date);
    assert.equal(story.title.ru,'Робот, которому грустно, и ' + title);
    assert.equal(story.title.ru + '\n\n' + story.text.ru,mirror.text);
    assert.equal(story.sources[0].url,'https://vk.com/wall-62019209_' + vkId);
    assert.ok(story.sources.some(s => s.role === 'mirror' && s.url === mirror.url));
    assert.ok(story.arcs.includes('new-dialogues'));
    assert.equal(story.images.length,1);
    assert.equal(story.images[0].platform,'vk');
    assert.ok(story.images[0].height > 0 && story.images[0].width > 0);
    assert.equal(story.imageVariants.length,1);
  }
});

test('every canonical work has a stable unique ID, English edition and provenance', () => {
  assert.equal(archive.stories.length, 328);
  assert.equal(new Set(archive.stories.map(s=>s.id)).size, archive.stories.length);
  for (const story of archive.stories) {
    assert.match(story.legacyId, /^(proza-\d{4}-\d{2}-\d{2}-\d+|tg-\d{3}|tumblr-\d+|vk-\d+-\d+)$/);
    assert.ok(story.title.en, story.id);
    assert.equal(typeof story.text.en, 'string', story.id);
    assert.ok(story.text.en.trim() || !story.text.ru, story.id);
    assert.ok(story.sources.length, story.id);
    for (const source of story.sources) assert.match(source.url, /^https:\/\/(proza.ru|t.me|therobotwhoissad.tumblr.com|vk.com)\//);
    assert.equal(new Set(story.images.map(i => i.sha256)).size, story.images.length);
    assert.ok(story.images.length <= 1, story.id);
    if (story.images.length) {
      const selectedArea=(story.images[0].width||0)*(story.images[0].height||0);
      assert.ok((story.imageVariants||[]).every(i=>(i.width||0)*(i.height||0)<=selectedArea),story.id);
    }
    assert.ok(!story.contentNote?.ru.includes('Фото из VK пока не скачано'),story.id);
    assert.ok(['ai-draft','source-english'].includes(story.translation.status));
  }
});

test('one continuous publication sequence includes drawings, Martin, canon and mirror-only works', () => {
  const {stories} = archive;
  assert.deepEqual(filterStories(stories).map(s=>s.id),stories.map(s=>s.id));
  for (const [i, story] of stories.entries()) {
    assert.equal(story.id, 'SR-' + (i + 1));
    assert.equal(story.order, i + 1);
  }
  assert.deepEqual(stories.slice(0,3).map(s=>s.slug), ['first-drawing','president','vikings']);
  assert.equal(stories[189].slug,'canons');
  assert.ok(stories.slice(190,201).every(s=>s.title.ru.includes('Джордж Мартин')));
  assert.equal(stories[201].slug,'selfie');
  assert.deepEqual(stories.filter(s=>s.dateSource==='mirror').map(s=>s.id),['SR-267','SR-270','SR-274']);
  assert.equal(stories.at(-1).slug,'lost-episode');
});

test('old URLs, readable names and SR IDs resolve to the same work in both editions', () => {
  const lookup = createStoryLookup(archive.stories);
  for (const story of archive.stories) {
    assert.match(story.slug, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    for (const key of [story.id, story.id.toLowerCase(), story.legacyId, story.slug]) {
      assert.equal(lookup(key),story);
    }
    assert.equal(readerHash(story),'#/read/' + story.slug);
    assert.equal(readerHash(story,'en'),'#/read/' + story.slug + '?lang=en');
  }
  const president = lookup('proza-2017-07-11-545');
  assert.equal(president.id,'SR-2');
  assert.equal(readerHash(president),'#/read/president');
  assert.equal(readerHash(president,'en','beginnings'),'#/read/president?lang=en&arc=beginnings');
  assert.equal(readerHash(president,'ru','prism'),'#/read/president');
  for (const key of ['SR-0','SR-329','__proto__',undefined]) assert.equal(lookup(key),undefined);
});

test('publication numbers survive source reordering, and ambiguous or missing addresses fail the build', () => {
  const sources = [{id:'old-b'}, {id:'old-a'}];
  const one = {id:'SR-1',legacyId:'old-a',slug:'alpha'};
  const two = {id:'SR-2',legacyId:'old-b',slug:'beta'};
  const check = (entries) => createStoryLookup(numberStories(sources, entries));
  assert.equal(check([one,two])('alpha').id,'SR-1');
  assert.throws(()=>check([one]),/Missing entries/);
  assert.throws(()=>check([one,{...two,id:'SR-3'}]),/Expected SR-2/);
  assert.throws(()=>check([one,{...two,legacyId:'old-a'}]),/repeated source/);
  for (const slug of ['alpha','old-a','sr-99','bad?path','']) {
    assert.throws(()=>check([one,{...two,slug}]),/Duplicate reader address|Invalid reader slug/);
  }
});

test('service messages are absent; different stories with the same name survive', () => {
  for (const id of ['tg-001','tg-002','tg-007','tg-009','tg-010']) assert.ok(!archive.stories.some(s=>s.legacyId===id));
  const creators = archive.stories.filter(s=>s.title.ru.replace(/\.$/,'')==='Робот, которому грустно, и Создатель');
  assert.equal(creators.length,2);
  assert.notEqual(creators[0].text.ru,creators[1].text.ru);
});

test('all image files match the archived SHA256 and are local', async () => {
  const images = new Map(archive.stories.flatMap(s=>s.images.map(i=>[i.path,i])));
  assert.ok(images.size > 200);
  for (const [file,image] of images) {
    assert.match(file,/^images\/[a-zA-Z0-9-]+\.(jpg|png|webp|gif|avif)$/);
    const data=await readFile(path.join(root,'public',file));
    assert.equal(createHash('sha256').update(data).digest('hex'),image.sha256,file);
  }
});

test('editorial collections have valid IDs and canonical source order', () => {
  for (const arc of archive.arcs) {
    const works=archive.stories.filter(s=>s.arcs.includes(arc.id));
    assert.ok(works.length>1,arc.id);
    for(const id of arc.ids||[])assert.ok(works.some(s=>s.id===id),id);
  }
  const first=filterStories(archive.stories,{arc:'beginnings'});
  assert.equal(first.length,8);
  assert.deepEqual(first.slice(0,4).map(s=>s.id),['SR-2','SR-3','SR-4','SR-5']);
});

test('bilingual search handles case, ё/е and multiple terms across the full text', () => {
  assert.equal(normalize('Всё ЕЩЁ'),'все еще');
  assert.ok(filterStories(archive.stories,{query:'ПЕЛЬМЕХАМИ'}).some(s=>s.id==='SR-280'));
  assert.ok(filterStories(archive.stories,{query:'dumplings'}).some(s=>s.id==='SR-280'));
  assert.ok(filterStories(archive.stories,{query:'Theseus parts'}).some(s=>s.id==='SR-283'));
  assert.equal(filterStories(archive.stories,{query:'nonexistentunicorn 123xyz'}).length,0);
});

test('an SR number finds just one work, respects filters and accepts mixed case', () => {
  for (const query of ['SR-2', 'sr-2', 'Sr 2', 'sr2', 'proza-2017-07-11-545']) {
    assert.deepEqual(filterStories(archive.stories,{query}).map(s=>s.id),['SR-2']);
  }
  assert.deepEqual(filterStories(archive.stories,{query:'SR-2',kind:'extra'}),[]);
  assert.deepEqual(filterStories(archive.stories,{query:'SR-191',arc:'fourth-wall'}).map(s=>s.slug),['martin-new-world']);
});

test('alphabetical ordering follows the short titles in the selected edition', () => {
  const books = [
    { title: {ru:'Робот, которому грустно, и Апрель', en:'The Robot Who Is Sad and Winter'} },
    { title: {ru:'Май', en:'May'} },
    { title: {ru:'Робот, которому грустно и Зима', en:'The Robot Who Is Sad and April'} }
  ];
  assert.deepEqual(filterStories(books,{sort:'title'}), [books[0],books[2],books[1]]);
  assert.deepEqual(filterStories(books,{sort:'title',lang:'en'}), [books[2],books[1],books[0]]);
});

test('filters combine, bookmarks constrain results, and sort does not mutate the archive', () => {
  const snapshot=archive.stories.map(s=>s.id);
  const result=filterStories(archive.stories,{year:'2026',kind:'dialogue',tag:'people',sort:'newest'});
  assert.ok(result.length>0);
  assert.ok(result.every(s=>s.date.startsWith('2026')&&s.kind==='dialogue'&&s.tags.includes('people')));
  assert.ok(result.every((s,i)=>!i||s.date<=result[i-1].date));
  assert.deepEqual(filterStories(archive.stories,{saved:new Set(['SR-280'])}).map(s=>s.id),['SR-280']);
  assert.deepEqual(archive.stories.map(s=>s.id),snapshot);
});

test('recovered Russian and image-only records are explicitly represented', () => {
  const flame=archive.stories.find(s=>s.legacyId.startsWith('tumblr-'));
  assert.ok(flame.text.ru.includes('Олимпийский'));
  assert.equal(flame.translation.status,'source-english');
  assert.equal(flame.dateSource,'vk');
  const voidStory=archive.stories.find(s=>s.id==='SR-6');
  assert.equal(voidStory.text.ru,'');
  assert.equal(voidStory.text.en,'');
  assert.equal(voidStory.images.length,1);
  assert.equal(archive.meta.vk.status,'imported');
  assert.deepEqual(archive.meta.authors[0], {name:'Dreven',url:'https://github.com/drevendev'});
});

test('new translations and original editions are stored separately', async () => {
  const oldEnglish=JSON.parse(await readFile(path.join(root,'content/tumblr.json'),'utf8'));
  assert.equal(oldEnglish.length,10);
  const vikings=archive.stories.find(s=>s.id==='SR-3');
  assert.ok(vikings.translation.adaptationNote);
  assert.notEqual(vikings.text.en,oldEnglish.find(s=>s.matchedStoryId===vikings.legacyId).text);
});

test('each random homepage illustration opens the dialogue that owns it', () => {
  const entries = illustratedEntries(archive.stories);
  assert.equal(entries.length, archive.meta.illustrations);
  for (let i = 0; i < entries.length; i++) {
    const selected = selectIllustration(archive.stories, '', () => (i + .5) / entries.length);
    assert.ok(selected.story.images.some(image => image.path === selected.image.path));
    assert.equal(selected.key, entries[i].key);
    const another = selectIllustration(archive.stories, selected.key, () => 0);
    assert.notEqual(another.key, selected.key);
  }
  assert.equal(selectIllustration([]), null);
  const only = [archive.stories.find(story => story.images.length === 1)];
  assert.equal(selectIllustration(only, illustratedEntries(only)[0].key).story.id, only[0].id);
});
