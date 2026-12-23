'use strict';
const $ = id => document.getElementById(id);
const K = { cfg: 'suteado.cfg', data: 'suteado.data' };   // 同じgithub.ioの他ツールと混ざらない名前
const FILE = 'addresses.json';
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
const store = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;
const ADDR = /^[a-z0-9][a-z0-9._-]*@[a-z0-9.-]+$/;

// items: { アドレス: { m:メモ, c:作成時刻, off:廃止, del:削除, t:更新時刻 } }
function clean(x) {
  const out = {};
  for (const [a, r] of Object.entries((x && x.items) || {})) {
    if (!ADDR.test(a) || !r || typeof r !== 'object') continue;
    out[a] = { m: String(r.m || ''), c: Number(r.c) || 0, off: !!r.off, del: !!r.del, t: Number(r.t) || 0 };
  }
  return out;
}
// 端末ごとの変更を1件ずつ突き合わせ、新しい方を残す
function merge(a, b) {
  const out = { ...a };
  for (const k in b) if (!out[k] || b[k].t > out[k].t) out[k] = b[k];
  return out;
}
const pack = items => JSON.stringify({ v: 1, items: Object.fromEntries(Object.keys(items).sort().map(k => [k, items[k]])) }, null, 1);

let cfg = load(K.cfg, {});
let items = clean(load(K.data, {}));
const linked = () => !!(cfg.owner && cfg.repo && cfg.token);

/* ---- 生成 ---- */
const CH = 'abcdefghjkmnpqrstuvwxyz23456789';   // 見間違えやすい i l o 0 1 は使わない
function rand(n) {
  let s = '';
  while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2)))
    if (b < 248 && s.length < n) s += CH[b % 31];
  return s;
}
function make(pre, num, memo) {
  const made = [], now = Date.now();
  while (made.length < num) {
    const a = (pre ? pre + '-' + rand(6) : rand(10)) + '@' + cfg.domain;
    if (items[a]) continue;
    items[a] = { m: memo, c: now, off: false, del: false, t: now };
    made.push(a);
  }
  return made;
}

/* ---- 表示 ---- */
let tt;
function toast(s) { $('toast').textContent = s; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => $('toast').hidden = true, 2500); }
async function copy(s, msg) {
  try { await navigator.clipboard.writeText(s); toast(msg); }
  catch { toast('コピーできませんでした。長押しで選んでコピーしてください'); }
}
function shown() {
  const q = $('iFind').value.trim().toLowerCase(), w = $('sShow').value;
  return Object.entries(items)
    .filter(([a, r]) => !r.del && (w === 'all' || r.off === (w === 'off')) && (!q || a.includes(q) || r.m.toLowerCase().includes(q)))
    .sort((x, y) => y[1].c - x[1].c || (x[0] < y[0] ? -1 : 1));
}
const ymd = t => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
function draw() {
  const rows = shown();
  $('count').textContent = rows.length ? `${rows.length}件` : 'まだありません';
  $('list').replaceChildren(...rows.map(([a, r]) => {
    const li = el('li', r.off ? 'off' : '');
    const addr = el('button', 'addr', a); addr.title = '押すとコピー';
    addr.onclick = () => copy(a, 'コピーしました');
    const memo = el('input', 'memo'); memo.value = r.m; memo.maxLength = 500; memo.placeholder = '用途メモ'; memo.setAttribute('aria-label', a + ' の用途メモ');
    memo.onchange = () => change(a, { m: memo.value.trim() });
    const acts = el('div', 'acts');
    const off = el('button', '', r.off ? '使用中に戻す' : '廃止'); off.onclick = () => change(a, { off: !r.off });
    acts.append(off);
    if (r.off) {
      const del = el('button', 'danger', '一覧から消す');
      del.onclick = () => { if (confirm(a + ' を一覧から消しますか？\n（届くメールは止まりません）')) change(a, { del: true }); };
      acts.append(del);
    }
    li.append(addr, el('span', 'date', ymd(r.c)), memo, acts);
    return li;
  }));
}
function change(a, v) { items[a] = { ...items[a], ...v, t: Date.now() }; saved(); draw(); }
function saved() { store(K.data, { items }); later(); }

/* ---- GitHub保存 ---- */
function state(c, s) { $('dot').className = c; $('status').textContent = s; }
const enc = s => { let b = ''; for (const x of new TextEncoder().encode(s)) b += String.fromCharCode(x); return btoa(b); };
const dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
function api(path, opt, c) {
  return fetch(`https://api.github.com/repos/${encodeURIComponent(c.owner)}/${encodeURIComponent(c.repo)}${path}`, {
    cache: 'no-store', ...opt,
    headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + c.token, 'X-GitHub-Api-Version': '2022-11-28' }
  });
}
async function check(c) {
  const r = await api('', {}, c);
  if (r.status === 401) throw Error('トークンが違うか、期限が切れています');
  if (r.status === 404) throw Error('リポジトリが見つかりません。名前とトークンの対象を確認してください');
  if (!r.ok) throw Error('GitHubにつながりません（' + r.status + '）');
  if (!(await r.json()).private) throw Error('このリポジトリは公開になっています。非公開のものを指定してください');
}
async function once() {
  const c = cfg;
  const g = await api('/contents/' + FILE, {}, c);
  let sha, remote = {}, before = '';
  if (g.ok) { const j = await g.json(); sha = j.sha; remote = clean(JSON.parse(dec(j.content))); before = pack(remote); }
  else if (g.status === 404) await check(c);
  else throw Error(g.status === 401 ? 'トークンが違うか、期限が切れています' : '読み込めません（' + g.status + '）');
  if (c !== cfg) return true;
  items = merge(items, remote); store(K.data, { items });
  const text = pack(items);
  if (text === before) return true;
  const p = await api('/contents/' + FILE, { method: 'PUT', body: JSON.stringify({ message: 'update', content: enc(text), sha }) }, c);
  if (p.ok) return true;
  if (p.status === 409 || p.status === 422) return false;   // 別の端末が先に保存した → 読み直す
  throw Error(p.status === 403 || p.status === 404 ? 'トークンに書き込みの許可がありません' : '保存できません（' + p.status + '）');
}
let busy = false, again = false, timer;
function later() { if (!linked()) return; state('busy', '保存待ち'); clearTimeout(timer); timer = setTimeout(sync, 1200); }
async function sync() {
  if (!linked()) return state('', cfg.domain ? 'この端末だけ' : '設定する');
  if (busy) { again = true; return; }
  busy = true; clearTimeout(timer); state('busy', '保存中');
  try {
    let ok = false;
    for (let i = 0; i < 4 && !ok; i++) ok = await once();
    if (!ok) throw Error('保存が重なりました。もう一度お試しください');
    if (linked()) state('ok', '保存済み');
    if (!document.activeElement.classList.contains('memo')) draw();
  } catch (e) { state('ng', '未保存'); toast(e instanceof TypeError ? 'GitHubにつながりません' : e.message); }
  busy = false;
  if (again) { again = false; sync(); }
}

/* ---- 操作 ---- */
$('fNew').onsubmit = e => {
  e.preventDefault(); $('eNew').textContent = '';
  if (!cfg.domain) return openSet();
  const pre = $('iPre').value.trim().toLowerCase(), num = Number($('iNum').value);
  if (pre && !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(pre)) return $('eNew').textContent = '先頭の文字は、半角の英数字とハイフンだけにしてください';
  if (!Number.isInteger(num) || num < 1 || num > 500) return $('eNew').textContent = '個数は1〜500で入れてください';
  const made = make(pre, num, $('iMemo').value.trim());
  $('iFind').value = ''; $('sShow').value = 'on';
  saved(); draw(); copy(made.join('\n'), `${num}個つくってコピーしました`);
  $('iMemo').value = ''; $('iNum').value = 1;
};
$('iFind').oninput = $('sShow').onchange = draw;
$('bCopy').onclick = () => { const r = shown(); if (r.length) copy(r.map(x => x[0]).join('\n'), `${r.length}件コピーしました`); };
$('bCsv').onclick = () => {
  const q = s => '"' + (/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
  const csv = '\ufeff' + [['アドレス', '用途', '作成日', '状態'], ...shown().map(([a, r]) => [a, r.m, ymd(r.c), r.off ? '廃止' : '使用中'])].map(r => r.map(q).join(',')).join('\r\n');
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.href = u; a.download = 'suteado.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000);
};
function openSet() {
  $('iDom').value = cfg.domain || ''; $('iOwner').value = cfg.owner || ''; $('iRepo').value = cfg.repo || ''; $('iTok').value = '';
  $('iTok').placeholder = cfg.token ? '保存済み（変えるときだけ入力）' : 'github_pat_…';
  $('eSet').textContent = ''; $('dSet').showModal();
}
$('bSet').onclick = openSet;
$('bClose').onclick = () => $('dSet').close();
$('okSet').onclick = async () => {
  const c = { domain: $('iDom').value.trim().toLowerCase().replace(/^@/, ''), owner: $('iOwner').value.trim(), repo: $('iRepo').value.trim(), token: $('iTok').value.trim() || cfg.token || '' };
  if (!DOMAIN.test(c.domain)) return $('eSet').textContent = 'ドメインを正しく入れてください';
  const some = c.owner || c.repo || c.token;
  if (some && !(c.owner && c.repo && c.token)) return $('eSet').textContent = 'GitHubに保存するなら、3つとも入力してください';
  $('okSet').disabled = true; $('eSet').textContent = some ? '確認中…' : '';
  try {
    if (some) await check(c);
    cfg = c; store(K.cfg, cfg); $('iTok').value = ''; $('dSet').close(); sync();
  } catch (e) { $('eSet').textContent = e instanceof TypeError ? 'GitHubにつながりません' : e.message; }
  $('okSet').disabled = false;
};
$('bOff').onclick = () => {
  if (!confirm('この端末からトークンと一覧を消しますか？\nGitHubに保存済みの分は残ります。未保存の分は消えます。')) return;
  localStorage.removeItem(K.cfg); localStorage.removeItem(K.data); clearTimeout(timer); cfg = {}; items = {}; $('dSet').close(); draw(); sync();
};
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
draw(); sync();
