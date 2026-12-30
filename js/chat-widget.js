// AI 伴读 widget: embedded chat on article pages.
// Talks to the same-origin Function /functions/v1/app/api/chat/* (Qoder Sites).
import { createConversationStream } from './helpers/conversation-stream.mjs';

const HOME = window.CHAT_HOME || '';
const API = '/functions/v1/app/api/chat';
const uuid = () => crypto.randomUUID();
const TERMINAL = new Set(['completed', 'failed', 'interrupted']);

const state = {
  conversations: [],
  active: null,      // { id, title, state, messages, runId, requestId }
  ready: false,
  loggedIn: null,    // null unknown, true/false
  reconnectTries: 0,
  reconnectTimer: null,
};
const stream = createConversationStream(frame => {
  if (frame.event !== 'ready' && frame.event !== 'snapshot') return false;
  let update;
  try { update = JSON.parse(frame.data); } catch { return false; }
  const conv = update?.conversation;
  if (!conv || !state.active || conv.id !== state.active.id) return false;
  apply(conv);
  state.ready = true;
  // idle has no active run: the stream closes cleanly after the ready frame.
  return TERMINAL.has(conv.state) || conv.state === 'idle';
});

// ---------- DOM ----------
function build() {
  const fab = document.createElement('button');
  fab.id = 'cw-fab';
  fab.setAttribute('aria-label', '打开 AI 伴读');
  fab.innerHTML = '<span class="cw-fab-mark">✦</span>';
  document.body.appendChild(fab);

  const panel = document.createElement('div');
  panel.id = 'cw-panel';
  panel.setAttribute('aria-label', 'AI 伴读对话');
  panel.innerHTML = `
    <div class="cw-head">
      <span class="cw-title" id="cw-title">AI 伴读</span>
      <div class="cw-head-actions">
        <button class="cw-btn" id="cw-new" title="新对话">＋</button>
        <button class="cw-btn" id="cw-close" title="关闭">✕</button>
      </div>
    </div>
    <div class="cw-list" id="cw-list" hidden></div>
    <div class="cw-msgs" id="cw-msgs"></div>
    <div class="cw-login" id="cw-login" hidden>
      <p>登录后即可就文章内容继续提问、追问来源。</p>
      <button class="cw-login-btn" id="cw-login-btn">登录 / 注册</button>
    </div>
    <div class="cw-notice" id="cw-notice" hidden></div>
    <form class="cw-composer" id="cw-composer">
      <textarea id="cw-input" rows="1" maxlength="4000" placeholder="就这篇文章问点什么…"></textarea>
      <div class="cw-composer-row">
        <button type="button" class="cw-stop" id="cw-stop" hidden>■ 停止</button>
        <button type="submit" class="cw-send" id="cw-send" disabled>发送</button>
      </div>
    </form>`;
  document.body.appendChild(panel);

  fab.addEventListener('click', () => { toggle(true); });
  document.getElementById('cw-close').addEventListener('click', () => toggle(false));
  document.getElementById('cw-new').addEventListener('click', newConversation);
  document.getElementById('cw-login-btn').addEventListener('click', () => {
    if (state.jumpHome) { window.open(state.jumpHome, '_blank'); return; }
    window.location.href = `/__qoder_auth/start?return_path=${encodeURIComponent(location.pathname + location.search)}`;
  });
  document.getElementById('cw-stop').addEventListener('click', interrupt);
  const form = document.getElementById('cw-composer');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const input = document.getElementById('cw-input');
    const text = input.value.trim();
    if (!text || !state.loggedIn) return;
    input.value = '';
    document.getElementById('cw-send').disabled = true;
    send(text);
  });
  const input = document.getElementById('cw-input');
  input.addEventListener('input', () => {
    input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px';
    document.getElementById('cw-send').disabled = !input.value.trim();
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); }
  });

  // Drag the panel by its header (mouse + touch). Right/bottom anchoring is
  // swapped for left/top on first drag and stays for the session.
  const head = document.getElementById('cw-head');
  let drag = null;
  head.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) return;
    drag = {
      pointerId: event.pointerId,
      dx: panel.offsetLeft - event.clientX,
      dy: panel.offsetTop - event.clientY,
    };
    panel.style.right = 'auto';
    panel.style.bottom = 'auto';
    panel.style.left = `${panel.offsetLeft}px`;
    panel.style.top = `${panel.offsetTop}px`;
    head.setPointerCapture(event.pointerId);
  });
  head.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const w = panel.offsetWidth, h = panel.offsetHeight;
    const x = Math.min(Math.max(event.clientX + drag.dx, 0), Math.max(innerWidth - w, 0));
    const y = Math.min(Math.max(event.clientY + drag.dy, 0), Math.max(innerHeight - h, 0));
    panel.style.left = `${x}px`;
    panel.style.top = `${y}px`;
  });
  const endDrag = event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag = null;
    head.releasePointerCapture(event.pointerId);
  };
  head.addEventListener('pointerup', endDrag);
  head.addEventListener('pointercancel', endDrag);
}

function toggle(open) {
  const panel = document.getElementById('cw-panel');
  const fab = document.getElementById('cw-fab');
  panel.classList.toggle('open', open);
  fab.classList.toggle('open', open);
  if (open && state.loggedIn === null) init();
}

function showNotice(text) {
  const el = document.getElementById('cw-notice');
  if (!text) { el.hidden = true; return; }
  el.textContent = text;
  el.hidden = false;
  clearTimeout(showNotice.timer);
  showNotice.timer = setTimeout(() => { el.hidden = true; }, 4000);
}

function noticeError(body, fallback) {
  const msg = body?.error?.message || fallback;
  const diag = body?.error?.diagnosticId;
  showNotice(diag ? `${msg}（${diag}）` : msg);
}

// ---------- API ----------
async function api(path, options = {}) {
  const res = await fetch(`${API}${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, body };
}

async function init() {
  const config = await api('/config');
  if (config.status === 401) { setLogin(false); return; }
  if (config.status === 404) { setUnavailable(HOME); return; }
  setLogin(true);
  await loadList();
  const saved = localStorage.getItem('cw-active');
  if (saved) {
    const res = await api(`/conversations/${encodeURIComponent(saved)}`);
    if (res.ok && res.body?.conversation) { open(res.body.conversation); return; }
    localStorage.removeItem('cw-active');
  }
  if (state.conversations.length) open(state.conversations[0]);
  else renderWelcome(true);
}

function setLogin(loggedIn) {
  state.loggedIn = loggedIn;
  document.getElementById('cw-login').hidden = loggedIn;
  document.getElementById('cw-composer').hidden = !loggedIn;
  if (!loggedIn) showWelcome(false);
}

function setUnavailable(home = '') {
  state.loggedIn = false;
  state.jumpHome = home;
  document.getElementById('cw-login').hidden = false;
  document.getElementById('cw-login').querySelector('p').textContent =
    home ? 'AI 伴读在对话版站点提供：' : 'AI 伴读在站点正式发布后可用，敬请期待。';
  document.getElementById('cw-login-btn').hidden = !home;
  document.getElementById('cw-composer').hidden = true;
  showWelcome(false);
}

async function loadList() {
  const res = await api('/conversations');
  if (res.status === 401) { setLogin(false); return; }
  state.conversations = res.body?.conversations || [];
  renderList();
}

function renderList() {
  const list = document.getElementById('cw-list');
  list.hidden = state.conversations.length <= 1;
  list.innerHTML = '';
  for (const item of state.conversations) {
    const button = document.createElement('button');
    button.className = 'cw-pill' + (state.active?.id === item.id ? ' on' : '');
    button.textContent = item.title || '新的对话';
    button.addEventListener('click', () => select(item.id));
    list.appendChild(button);
  }
}

async function select(id) {
  if (state.active?.id === id) return;
  stream.cancel();
  const res = await api(`/conversations/${encodeURIComponent(id)}`);
  if (res.status === 401) { setLogin(false); return; }
  if (!res.ok || !res.body?.conversation) { showNotice('对话不存在'); return; }
  open(res.body.conversation);
}

function open(conv) {
  state.active = { ...conv };
  // Terminal conversations are fully loaded and immediately sendable; only
  // running/pending states must wait for the events stream's ready frame.
  state.ready = TERMINAL.has(conv.state);
  state.reconnectTries = 0;
  localStorage.setItem('cw-active', conv.id);
  document.getElementById('cw-title').textContent = conv.title || '新的对话';
  renderList();
  render();
  connect();
}

async function newConversation() {
  if (!state.loggedIn) return;
  stream.cancel();
  const res = await api('/conversations', { method: 'POST', headers: { 'idempotency-key': uuid() }, body: '{}' });
  if (res.status === 401) { setLogin(false); return; }
  if (!res.ok) { noticeError(res.body, '创建失败'); return; }
  open(res.body.conversation);
  await loadList();
  document.getElementById('cw-input').focus();
}

async function send(text) {
  state.reconnectTries = 0;
  if (!state.active) {
    const res = await api('/conversations', { method: 'POST', headers: { 'idempotency-key': uuid() }, body: '{}' });
    if (!res.ok) { noticeError(res.body, '创建失败'); return; }
    open(res.body.conversation);
  }
  if (!state.ready) {
    for (let i = 0; i < 20 && !state.ready; i++) await new Promise(r => setTimeout(r, 100));
    if (!state.ready) { showNotice('正在连接，稍后再试'); return; }
  }
  const res = await api(`/conversations/${encodeURIComponent(state.active.id)}/messages`, {
    method: 'POST', headers: { 'idempotency-key': uuid() }, body: JSON.stringify({ text }),
  });
  if (res.status === 401) { setLogin(false); return; }
  const code = res.body?.error?.code;
  if (code === 'dispatch_unknown') { connect(); return; } // 事件流会对账
  if (code === 'conversation_busy') { showNotice('请等当前回复结束，或先点停止'); return; }
  if (code === 'request_conflict') { showNotice('发送冲突，请重试'); return; }
  if (!res.ok) { noticeError(res.body, '发送失败'); return; }
  if (res.body?.conversation) {
    apply(res.body.conversation);
    if (['running', 'pending'].includes(state.active.state)) connect();
  }
}

async function interrupt() {
  if (!state.active?.runId) return;
  const res = await api(`/conversations/${encodeURIComponent(state.active.id)}/interrupt`, {
    method: 'POST', headers: { 'idempotency-key': uuid() }, body: JSON.stringify({ runId: state.active.runId }),
  });
  if (res.status === 401) { setLogin(false); return; }
  if (res.ok && res.body?.conversation) apply(res.body.conversation);
}

function connect() {
  clearTimeout(state.reconnectTimer);
  if (!state.active || TERMINAL.has(state.active.state)) return;
  if (state.streaming) return;
  state.streaming = true;
  stream.read(signal => fetch(
    `${API}/conversations/${encodeURIComponent(state.active.id)}/events`,
    { credentials: 'same-origin', signal },
  )).catch(() => {
    if (!state.active || TERMINAL.has(state.active.state)) return;
    if (state.reconnectTries >= 8) { showNotice('连接中断，请点击对话列表重连'); return; }
    state.reconnectTries += 1;
    state.reconnectTimer = setTimeout(connect, 2000);
  }).finally(() => { state.streaming = false; });
}

// ---------- rendering ----------
function apply(conv) {
  if (!state.active || conv.id !== state.active.id) return;
  state.active = { ...conv };
  if (TERMINAL.has(conv.state)) state.ready = true;
  render();
  const stop = document.getElementById('cw-stop');
  stop.hidden = !['running', 'pending'].includes(conv.state);
  document.getElementById('cw-title').textContent = conv.title || '新的对话';
  renderList();
}

function render() {
  const box = document.getElementById('cw-msgs');
  box.innerHTML = '';
  const messages = state.active?.messages || [];
  if (!messages.length) { renderWelcome(true); return; }
  for (const msg of messages) {
    const row = document.createElement('div');
    row.className = `cw-msg ${msg.role}`;
    const bubble = document.createElement('div');
    bubble.className = 'cw-bubble';
    if (msg.role === 'assistant' && msg.state === 'running' && !msg.text) {
      bubble.classList.add('typing');
      bubble.innerHTML = '<span></span><span></span><span></span>';
    } else {
      bubble.textContent = msg.text || (msg.state === 'failed' ? '（未送达）' : '');
    }
    if (msg.state === 'failed') bubble.classList.add('failed');
    if (msg.state === 'interrupted') bubble.classList.add('interrupted');
    row.appendChild(bubble);
    box.appendChild(row);
  }
  box.scrollTop = box.scrollHeight;
}

function renderWelcome(ok) {
  const box = document.getElementById('cw-msgs');
  box.innerHTML = `<div class="cw-welcome">✦<p>${ok ? '就这篇文章继续提问：数据出处、机制细节、反直觉之处，都可以问。' : '登录后即可开始提问。'}</p></div>`;
}

function showWelcome(ok) { renderWelcome(ok); }

build();
