// Embed the isolated giscus widget directly. The generic client removes URL
// fragments during sign-in, which would take this hash-based reader back home.
const service = 'https://giscus.app';
const sessionKey = 'sadrobo-giscus';
let session = '';

function setSession(value) {
  session = value;
  try {
    if (value) sessionStorage.setItem(sessionKey, value);
    else sessionStorage.removeItem(sessionKey);
  } catch { /* Readers with storage disabled can still comment on this page. */ }
}

export function initComments() {
  const url = new URL(location.href);
  if (url.searchParams.has('giscus')) {
    setSession(url.searchParams.get('giscus'));
    url.searchParams.delete('giscus');
    history.replaceState(history.state, '', url);
  } else {
    try { session = sessionStorage.getItem(sessionKey) || ''; } catch {}
  }
}

const widgetTheme = theme => theme === 'dark' ? 'dark_dimmed' : 'light';

export function widgetURL(story, lang, theme, returnURL) {
  const url = new URL('/' + lang + '/widget', service);
  url.search = new URLSearchParams({
    repo:'drevendev/SadRobo', repoId:'R_kgDOVV2qwQ',
    category:'Announcements', categoryId:'DIC_kwDOVV2qwc4DO1Gq',
    term:story.id, strict:'1', description:story.title.ru,
    origin:returnURL, backLink:'https://drevendev.github.io/SadRobo/#/read/' + story.slug,
    theme:widgetTheme(theme), inputPosition:'top', reactionsEnabled:'0', emitMetadata:'0'
  });
  if (session) url.searchParams.set('session', session);
  return url;
}

export function syncCommentTheme() {
  const frame = document.querySelector('.giscus-frame');
  const theme = widgetTheme(document.documentElement.dataset.theme);
  frame?.contentWindow?.postMessage({giscus:{setConfig:{theme}}}, service);
}

export function bindComments(panel, story, lang, hash, open) {
  const loading = panel.querySelector('[role=status]');
  const failure = panel.querySelector('.comments-error');
  const returnURL = new URL(hash, location.origin + location.pathname);
  returnURL.hash += (hash.includes('?') ? '&' : '?') + 'comments=1';
  let frame, timer;
  function showError() {
    clearTimeout(timer);
    loading.hidden = true;
    failure.hidden = false;
    frame.remove();
    frame = null;
  }
  function load() {
    if (frame || !panel.isConnected) return;
    loading.hidden = false;
    failure.hidden = true;
    frame = document.createElement('iframe');
    frame.className = 'giscus-frame';
    frame.title = lang === 'ru' ? 'Комментарии на GitHub' : 'GitHub comments';
    frame.src = widgetURL(story, lang, document.documentElement.dataset.theme, returnURL);
    frame.referrerPolicy = 'no-referrer';
    timer = setTimeout(showError, 20000);
    panel.querySelector('.comments-content').append(frame);
  }
  function receive(event) {
    if (!frame || event.origin !== service || event.source !== frame.contentWindow) return;
    const data = event.data?.giscus;
    if (!data) return;
    if (data.signOut || (session && /Bad credentials|Invalid state value|State has expired/i.test(data.error))) {
      setSession('');
      clearTimeout(timer);
      frame.remove();
      frame = null;
      load();
      return;
    }
    if (data.error && !/Discussion not found/i.test(data.error)) return showError();
    if (Number.isFinite(data.resizeHeight) && data.resizeHeight > 0) {
      clearTimeout(timer);
      if (!loading.hidden) syncCommentTheme();
      loading.hidden = true;
      frame.style.height = Math.ceil(data.resizeHeight) + 'px';
    }
  }
  window.addEventListener('message', receive);
  panel.ontoggle = () => { if (panel.open) load(); };
  failure.querySelector('button').onclick = load;
  if (open) panel.open = true;
  return () => {
    clearTimeout(timer);
    window.removeEventListener('message', receive);
  };
}
