import test from 'node:test';
import assert from 'node:assert/strict';
import { collectCommentCounts } from '../scripts/comment-counts.mjs';

const ids = new Set(['SR-1', 'SR-2', 'SR-3']);
const page = (nodes, endCursor = null) => ({nodes, pageInfo:{endCursor, hasNextPage:!!endCursor}});
const comment = totalCount => ({replies:{totalCount}});
const thread = (title, comments) => ({title, id:'thread-' + title, author:{__typename:'Bot', login:'giscus'}, comments});
const result = discussions => ({data:{repository:{discussions}}});

test('only exact Giscus story threads with comments appear in the public counts', async () => {
  const comments = page([comment(0)]);
  const valid = thread('SR-2', comments);
  const counts = await collectCommentCounts(ids, async query => {
    assert.match(query, /repository\(owner: "drevendev", name: "SadRobo"\)/);
    assert.match(query, /categoryId: "DIC_kwDOVV2qwc4DO1Gq"/);
    assert.doesNotMatch(query, /\b(body|bodyHTML|bodyText)\b/);
    return result(page([
      valid, thread('SR-3', page([])), thread('SR-999', comments), thread('SR-2 notes', comments),
      {...valid, author:null}, {...valid, author:{__typename:'User', login:'giscus'}},
      {...valid, author:{__typename:'Bot', login:'another-bot'}}
    ]));
  });
  assert.deepEqual(counts, {'SR-2':1});
});

test('comments and replies are counted across independent discussion and comment pages', async () => {
  const calls = [];
  const responses = [
    result(page([thread('SR-1',page([comment(3),comment(0)],'next-comments'))],'next-threads')),
    {data:{node:{comments:page([comment(2)])}}},
    result(page([thread('SR-3',page([comment(1)]))]))
  ];
  const counts = await collectCommentCounts(ids, async (_, variables) => {
    calls.push(variables);
    return responses.shift();
  });
  assert.deepEqual(calls, [{},{id:'thread-SR-1', after:'next-comments'},{after:'next-threads'}]);
  assert.deepEqual(counts, {'SR-1':8,'SR-3':2});
});

test('partial GraphQL responses and invalid counts cannot replace a valid snapshot', async () => {
  const partial = {...result(page([])), errors:[{message:'rate limited'}]};
  await assert.rejects(collectCommentCounts(ids, async () => partial), /Incomplete response/);
  await assert.rejects(collectCommentCounts(ids, async () => result(page([], 'stuck'))), /cursor/);
  const invalid = thread('SR-3',page([comment(-1)]));
  await assert.rejects(collectCommentCounts(ids, async () => result(page([invalid]))), /Invalid reply count/);
});
