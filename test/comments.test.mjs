import test from 'node:test';
import assert from 'node:assert/strict';
import { widgetURL, commentsHash, threadCount } from '../public/comments.mjs';
import { readerHash } from '../public/links.mjs';

const story = {id:'SR-2',slug:'president',title:{ru:'Президент'},arcs:['beginnings']};
const base = 'https://drevendev.github.io/SadRobo/';

test('the public thread belongs to an SR ID, independent of collection, language or site theme', () => {
  for (const [lang, theme] of [['ru','light'],['en','dark']]) {
    const origin = new URL(commentsHash(readerHash(story,lang,'beginnings')),base);
    const widget = widgetURL(story,lang,theme,origin);
    assert.equal(widget.origin,'https://giscus.app');
    assert.equal(widget.pathname,'/' + lang + '/widget');
    const params = widget.searchParams;
    assert.equal(params.get('repo'),'drevendev/SadRobo');
    assert.equal(params.get('category'),'Announcements');
    assert.equal(params.get('strict'),'1');
    assert.equal(params.get('reactionsEnabled'),'1');
    assert.equal(params.get('emitMetadata'),'1');
    assert.equal(params.get('term'),'SR-2');
    assert.equal(params.get('origin'),origin.href);
    assert.equal(params.get('backLink'),base + '#/read/president');
    assert.equal(params.get('theme'),theme === 'dark' ? 'dark_dimmed' : 'light');
    assert.equal(params.has('session'),false);
  }
});

test('comment links keep the language and collection, including bare Russian links', () => {
  assert.equal(commentsHash(readerHash(story)),'#/read/president?comments=1');
  assert.equal(commentsHash(readerHash(story,'en','beginnings')),'#/read/president?lang=en&arc=beginnings&comments=1');
});

test('widget updates include replies and exclude reactions and unrelated metadata', () => {
  const data = {repository:{nameWithOwner:'drevendev/SadRobo'},totalCommentCount:1,totalReplyCount:2,reactionCount:7};
  assert.equal(threadCount(data),3);
  assert.equal(threadCount({...data,totalCommentCount:0,totalReplyCount:0}),0);
  for (const change of [{repository:null},{totalCommentCount:101},{totalReplyCount:-1},{totalReplyCount:'2'}]) {
    assert.equal(threadCount({...data,...change}),undefined);
  }
});
