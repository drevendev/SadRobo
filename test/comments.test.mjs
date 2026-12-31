import test from 'node:test';
import assert from 'node:assert/strict';
import { widgetURL } from '../public/comments.mjs';
import { readerHash } from '../public/links.mjs';

const story = {id:'SR-2',slug:'president',title:{ru:'Президент'},arcs:['beginnings']};
const base = 'https://drevendev.github.io/SadRobo/';

test('the public thread belongs to an SR ID, independent of collection, language or site theme', () => {
  for (const [lang, theme] of [['ru','light'],['en','dark']]) {
    const origin = new URL(readerHash(story,lang,'beginnings') + '&comments=1',base);
    const widget = widgetURL(story,lang,theme,origin);
    assert.equal(widget.origin,'https://giscus.app');
    assert.equal(widget.pathname,'/' + lang + '/widget');
    const params = widget.searchParams;
    assert.equal(params.get('repo'),'drevendev/SadRobo');
    assert.equal(params.get('category'),'Announcements');
    assert.equal(params.get('strict'),'1');
    assert.equal(params.get('term'),'SR-2');
    assert.equal(params.get('origin'),origin.href);
    assert.equal(params.get('backLink'),base + '#/read/president');
    assert.equal(params.get('theme'),theme === 'dark' ? 'dark_dimmed' : 'light');
    assert.equal(params.has('session'),false);
  }
});
