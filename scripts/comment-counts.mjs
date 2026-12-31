import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

// Fetch the first page of comments with each discussion. Only unusually long
// threads need an extra request. GitHub counts direct replies separately.
const pagination = 'pageInfo { hasNextPage endCursor }';
const commentPage = `nodes { replies { totalCount } } ${pagination}`;
const discussionsQuery = `query($after: String) {
  repository(owner: "drevendev", name: "SadRobo") {
    discussions(first: 50, after: $after, categoryId: "DIC_kwDOVV2qwc4DO1Gq",
                orderBy: {field: CREATED_AT, direction: ASC}) {
      nodes { id title author { __typename login } comments(first: 100) { ${commentPage} } }
      ${pagination}
    }
  }
}`;
const commentsQuery = `query($id: ID!, $after: String!) {
  node(id: $id) { ... on Discussion { comments(first: 100, after: $after) { ${commentPage} } } }
}`;

const run = promisify(execFile);
async function graphql(query, variables) {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    const args = ['api', 'graphql', '-f', 'query=' + query];
    for (const [key, value] of Object.entries(variables)) args.push('-f', key + '=' + value);
    const { stdout } = await run('gh', args, { timeout: 30000, windowsHide: true });
    return JSON.parse(stdout);
  }
  const response = await fetch('https://api.github.com/graphql', {
    method:'POST', headers:{authorization:'Bearer ' + token, 'content-type':'application/json'},
    body:JSON.stringify({query, variables}), signal:AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('GitHub API HTTP ' + response.status);
  return response.json();
}

async function* pages(page, next) {
  let cursor;
  for (;;) {
    yield* page.nodes;
    if (!page.pageInfo.hasNextPage) return;
    const after = page.pageInfo.endCursor;
    if (!after || after === cursor) throw new Error('Invalid GitHub pagination cursor');
    cursor = after;
    page = await next(after);
  }
}

export async function collectCommentCounts(ids, request = graphql) {
  async function get(query, variables) {
    const { data, errors } = await request(query, variables);
    if (!data || errors?.length) throw new Error('Incomplete response from GitHub Discussions');
    return data;
  }
  const threads = async after => (await get(discussionsQuery, after ? {after} : {})).repository.discussions;
  const counts = {};
  for await (const {id, title, author, comments} of pages(await threads(), threads)) {
    if (author?.__typename !== 'Bot' || author.login !== 'giscus' || !ids.has(title)) continue;
    const more = async after => (await get(commentsQuery, {id, after})).node.comments;
    for await (const {replies} of pages(comments, more)) {
      if (!Number.isSafeInteger(replies.totalCount) || replies.totalCount < 0) throw new Error('Invalid reply count');
      counts[title] = (counts[title] || 0) + 1 + replies.totalCount;
    }
  }
  return counts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ids = JSON.parse(await readFile(new URL('../content/reader-ids.json', import.meta.url), 'utf8'));
  const counts = await collectCommentCounts(new Set(ids.map(story => story.id)));
  const dist = new URL('../dist/', import.meta.url);
  await mkdir(dist, {recursive:true});
  await writeFile(new URL('comment-counts.json', dist), JSON.stringify(counts) + '\n');
  console.log('Works with comments:', Object.keys(counts).length);
}
