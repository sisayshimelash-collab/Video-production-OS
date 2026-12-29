'use strict';

/**
 * Data-visual cards (Tier 1 "AI card specs"). The model only picks a `kind` and fills in short data;
 * layout, caption-safe area, colours and animation all live here, so a card can never break the frame.
 *
 *   big_number   a number that counts up          bars        horizontal bars that grow
 *   line         a line that draws itself         ring        a progress ring that fills
 *   timeline     dated events that appear in order  before_after  "before" is struck out, "after" lights up
 *   icon_row     up to 4 labelled icons           flow        boxes joined by drawing arrows
 *
 * `helpers` ({ shell, esc }) come from explainer-templates (injected to avoid a require cycle).
 */

const KINDS = ['big_number', 'bars', 'line', 'ring', 'timeline', 'before_after', 'icon_row', 'flow'];

const ICON = {
  money: '<path d="M12 4v16M16 8c-.8-1.2-2.3-1.8-4-1.8-2.2 0-3.8 1-3.8 2.6 0 3.6 8 1.8 8 5.6 0 1.6-1.7 2.8-4.2 2.8-1.9 0-3.4-.7-4.3-2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  time: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  people: '<circle cx="9" cy="9" r="3" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M3.5 19c.5-3 2.7-4.5 5.5-4.5s5 1.5 5.5 4.5M16 6.5a3 3 0 0 1 0 5.6M18 14.8c1.6.6 2.6 2 2.9 4.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  growth: '<path d="M4 17l6-6 4 4 6-8M15 7h5v5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  idea: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2.2"/>',
  star: '<path d="M12 4l2.5 5.2 5.7.8-4.1 4 1 5.7L12 17l-5.1 2.7 1-5.7-4.1-4 5.7-.8z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.4A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
  globe: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M3.5 12h17M12 3.5c2.5 2.5 3.5 5.3 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.3-3.5-8.5s1-6 3.5-8.5z" fill="none" stroke="currentColor" stroke-width="2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
};
const ICON_WORDS = [
  ['money', /\b(money|cash|price|cost|pay|profit|income|revenue|sales|invest|budget|dollar|earn|salary|saving)/i],
  ['lock', /\b(secur|safe|protect|privacy|private|lock|risk|trust|confiden|encrypt)/i],
  ['time', /\b(time|hour|day|week|year|speed|fast|quick|deadline|minute|daily|repetitive|automat)/i],
  ['people', /\b(people|team|customer|client|audience|user|communit|friend|crowd|family|social|communicat|job|worker|employ|student|teacher|human)/i],
  ['growth', /\b(grow|scale|increase|rise|boost|improve|gain|trend|progress|advance)/i],
  ['idea', /\b(idea|think|learn|educat|study|plan|strateg|creativ|insight|mind|skill|knowledge|understand|misinformation|marketing|video)/i],
  ['star', /\b(best|quality|top|premium|win|goal|reward|star|great|detect|diagnos)/i],
  ['heart', /\b(love|health|care|passion|life|happy|enjoy|doctor|medical)/i],
  ['globe', /\b(world|global|online|web|internet|country|market|travel|assistant|voice)/i],
];
const pickIcon = (t) => { const f = ICON_WORDS.find(([, re]) => re.test(t)); return f ? f[0] : 'check'; };

function buildViz(d, w, h, { shell, esc }) {
  const portrait = h > w;
  const u = (Math.min(w, h) / 100) * (portrait ? 1 : 1.32); // landscape frames have room: bigger card, bigger text
  const kind = KINDS.includes(d.kind) ? d.kind : 'big_number';
  const title = d.title ? `<div class="vt" id="vt">${esc(String(d.title).slice(0, 34))}</div>` : '';
  const aside = d.aside ? `<div class="script" id="as" style="opacity:0">${esc(String(d.aside).slice(0, 28))}</div>` : '';
  const cw = portrait ? 84 * u : 62 * u;
  const base = `
.card{width:${cw}px;padding:${2.8 * u}px ${2.8 * u}px ${2.6 * u}px;position:relative}
.vt{font-size:${portrait ? 4.4 * u : 3.8 * u}px;font-weight:700;color:#d8cdc3;margin-bottom:${2 * u}px;opacity:0;letter-spacing:.01em}
.stage .script{position:absolute;right:${7 * u}px;bottom:${portrait ? 22 * u : 10.8 * u}px}
.num{font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}`;
  let body = ''; let css = ''; let js = '';
  const common = `const card=document.getElementById('card'),vt=document.getElementById('vt'),as=document.getElementById('as');
const enter=(p)=>{const e=back(seg(p,0,.12));card.style.opacity=String(clamp(seg(p,0,.06)*1.6));card.style.transform='translateY('+lerp(34,0,e)+'px) scale('+lerp(.94,1,e)+')';if(vt)pop(vt,seg(p,.04,.14),10)};
const asideIn=(p,a)=>{if(as){const k=seg(p,a,a+.12);as.style.opacity=String(clamp(k*2));as.style.transform='rotate(-5deg) translateY('+lerp(12,0,back(k))+'px)'}};
const parseNum=(s)=>{const m=String(s).match(/^(\\D*?)(-?[\\d,]*\\.?\\d+)(.*)$/);if(!m)return null;const raw=m[2].replace(/,/g,'');return{pre:m[1],n:parseFloat(raw),dec:(raw.split('.')[1]||'').length,suf:m[3],comma:/,/.test(m[2])}};
const fmt=(pn,x)=>{let s=pn.dec?x.toFixed(pn.dec):String(Math.round(x));if(pn.comma||Math.abs(pn.n)>=10000){const [a,b]=s.split('.');s=a.replace(/\\B(?=(\\d{3})+(?!\\d))/g,',')+(b?'.'+b:'')}return pn.pre+s+pn.suf};`;

  if (kind === 'big_number') {
    const value = String(d.value || '0').slice(0, 14);
    body = `<div class="card glass" id="card" style="text-align:center">${title}<div class="num" id="bn"></div>${d.label ? `<div class="lb" id="lb">${esc(String(d.label).slice(0, 44))}</div>` : ''}</div>`;
    css = `.num{font-size:${(portrait ? 21 : 15) * u}px;color:var(--ac);line-height:1.05;text-shadow:0 ${0.6 * u}px ${3 * u}px rgba(255,122,26,.35)}
.lb{margin-top:${1.8 * u}px;font-size:${portrait ? 4.8 * u : 4 * u}px;font-weight:600;opacity:0}`;
    js = `const pn=parseNum(${JSON.stringify(value)}),bn=document.getElementById('bn'),lb=document.getElementById('lb');
window.__vpFrame=(p)=>{enter(p);const t=easeOut(seg(p,.1,.52));bn.textContent=pn?fmt(pn,pn.n*t):${JSON.stringify(value)};bn.style.transform='scale('+(1+.06*Math.sin(Math.PI*seg(p,.5,.62)))+')';if(lb)pop(lb,seg(p,.4,.55),12);asideIn(p,.58)};`;
  } else if (kind === 'bars') {
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, 5);
    const max = Math.max(...items.map((x) => x.value), 1);
    const rows = items.map((x, i) => `<div class="br" id="r${i}"><div class="bl">${esc(String(x.label).slice(0, 18))}</div><div class="bt"><div class="bf" id="f${i}"></div></div><div class="bv" id="v${i}"></div></div>`).join('');
    body = `<div class="card glass" id="card">${title}${rows}</div>`;
    css = `.br{display:flex;align-items:center;gap:${1.8 * u}px;margin-top:${1.6 * u}px;opacity:0}
.bl{width:${portrait ? 22 : 15}%;font-size:${portrait ? 3.8 * u : 3.2 * u}px;font-weight:600;color:#e6dcd2}
.bt{flex:1;height:${portrait ? 4.2 * u : 3.4 * u}px;border-radius:${u * 1.2}px;background:rgba(255,255,255,.07);overflow:hidden}
.bf{height:100%;width:0;border-radius:${u * 1.2}px;background:linear-gradient(90deg,#e2701f,#ff9a4d)}
.bv{width:${portrait ? 17 : 11}%;text-align:right;font-size:${portrait ? 3.8 * u : 3.2 * u}px;font-weight:800;color:var(--ac)}`;
    js = `const it=${JSON.stringify(items.map((x) => ({ v: x.value, s: x.text || String(x.value) })))},mx=${max};
const pns=it.map((x)=>parseNum(x.s));
window.__vpFrame=(p)=>{enter(p);it.forEach((x,i)=>{const a=.1+i*.1,t=easeOut(seg(p,a+.04,a+.34));const r=document.getElementById('r'+i);pop(r,seg(p,a,a+.1),14);document.getElementById('f'+i).style.width=(x.v/mx*100*t)+'%';document.getElementById('v'+i).textContent=pns[i]?fmt(pns[i],pns[i].n*t):x.s});asideIn(p,.62)};`;
  } else if (kind === 'line') {
    const pts = (Array.isArray(d.points) ? d.points : []).slice(0, 12);
    const lo = Math.min(...pts); const hi = Math.max(...pts); const span = hi - lo || 1;
    const W = 100; const H = 52;
    const xy = pts.map((v, i) => [Math.round((i / Math.max(1, pts.length - 1)) * W * 10) / 10, Math.round((H - ((v - lo) / span) * (H - 8) - 4) * 10) / 10]);
    const path = xy.map((q, i) => `${i ? 'L' : 'M'}${q[0]} ${q[1]}`).join('');
    const last = xy[xy.length - 1];
    const up = pts[pts.length - 1] >= pts[0];
    body = `<div class="card glass" id="card">${title}<svg viewBox="-4 -4 108 60" class="ch"><path d="M0 ${H}H${W}" stroke="rgba(255,255,255,.12)" stroke-width=".6" fill="none"/><path id="area" d="${path}L${W} ${H}L0 ${H}Z" fill="rgba(255,122,26,.14)" opacity="0"/><path id="ln" d="${path}" fill="none" stroke="${up ? '#ff7a1a' : '#ff5a4a'}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/><circle id="dot" cx="${last[0]}" cy="${last[1]}" r="2.4" fill="${up ? '#ff7a1a' : '#ff5a4a'}" opacity="0"/></svg><div class="ends"><span>${esc(String(d.from || '').slice(0, 16))}</span><span class="to" id="to">${esc(String(d.to || '').slice(0, 16))}</span></div></div>`;
    css = `.ch{width:100%;height:${portrait ? 30 * u : 22 * u}px;display:block}
.ends{display:flex;justify-content:space-between;margin-top:${1.2 * u}px;font-size:${portrait ? 3.8 * u : 3.2 * u}px;font-weight:700;color:#cfc3b8}.to{color:var(--ac);opacity:0}`;
    js = `const ln=document.getElementById('ln'),ar=document.getElementById('area'),dot=document.getElementById('dot'),to=document.getElementById('to');
window.__vpFrame=(p)=>{enter(p);const t=easeInOut(seg(p,.12,.62));ln.style.strokeDashoffset=String(1-t);ar.style.opacity=String(.9*seg(p,.5,.7));dot.style.opacity=String(seg(p,.58,.66));to.style.opacity=String(seg(p,.6,.72));asideIn(p,.64)};`;
  } else if (kind === 'ring') {
    const pct = Math.max(0, Math.min(100, Number(d.percent) || 0));
    body = `<div class="card glass" id="card" style="text-align:center">${title}<div class="rw"><svg viewBox="0 0 100 100" class="rg"><circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="9"/><circle id="arc" cx="50" cy="50" r="42" fill="none" stroke="#ff7a1a" stroke-width="9" stroke-linecap="round" transform="rotate(-90 50 50)" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg><div class="num rc" id="rc">0%</div></div>${d.label ? `<div class="lb" id="lb">${esc(String(d.label).slice(0, 40))}</div>` : ''}</div>`;
    css = `.rw{position:relative;width:${portrait ? 44 * u : 30 * u}px;margin:0 auto}.rg{width:100%;display:block}
.rc{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:${portrait ? 11 * u : 8 * u}px;color:#fff}
.lb{margin-top:${1.8 * u}px;font-size:${portrait ? 4.6 * u : 3.8 * u}px;font-weight:600;opacity:0}`;
    js = `const arc=document.getElementById('arc'),rc=document.getElementById('rc'),lb=document.getElementById('lb');
window.__vpFrame=(p)=>{enter(p);const t=easeOut(seg(p,.1,.55));arc.style.strokeDashoffset=String(100-${pct}*t);rc.textContent=Math.round(${pct}*t)+'%';if(lb)pop(lb,seg(p,.42,.56),12);asideIn(p,.6)};`;
  } else if (kind === 'timeline') {
    const ev = (Array.isArray(d.events) ? d.events : []).slice(0, 4);
    const rows = ev.map((x, i) => `<div class="te" id="e${i}"><span class="td"></span><span class="tw">${esc(String(x.when || '').slice(0, 12))}</span><span class="tl">${esc(String(x.label).slice(0, 30))}</span></div>`).join('');
    body = `<div class="card glass" id="card">${title}<div class="tr"><div class="tline" id="tline"></div>${rows}</div></div>`;
    css = `.tr{position:relative;padding-left:${3 * u}px}.tline{position:absolute;left:${0.9 * u}px;top:${1 * u}px;bottom:${1 * u}px;width:${0.5 * u}px;background:linear-gradient(var(--ac),rgba(255,122,26,.15));transform-origin:top;transform:scaleY(0);border-radius:${u}px}
.te{display:flex;align-items:center;gap:${2 * u}px;margin:${2.2 * u}px 0;opacity:0;position:relative}
.td{position:absolute;left:-${3 * u}px;width:${2.2 * u}px;height:${2.2 * u}px;border-radius:50%;background:var(--ac);box-shadow:0 0 ${2 * u}px rgba(255,122,26,.6)}
.tw{font-weight:800;color:var(--ac);font-size:${portrait ? 4.6 * u : 3.8 * u}px;min-width:${portrait ? 15 * u : 11 * u}px}.tl{font-weight:600;font-size:${portrait ? 4.4 * u : 3.6 * u}px}`;
    js = `const n=${ev.length};
window.__vpFrame=(p)=>{enter(p);document.getElementById('tline').style.transform='scaleY('+easeInOut(seg(p,.08,.2+n*.14))+')';for(let i=0;i<n;i++){const a=.1+i*.15;pop(document.getElementById('e'+i),seg(p,a,a+.12),16)}asideIn(p,.14+n*.15)};`;
  } else if (kind === 'before_after') {
    body = `<div class="card glass ba" id="card">${title}<div class="pn pb" id="pb"><span class="tag">Before</span><span class="tx" id="tb">${esc(String(d.before || '').slice(0, 34))}</span></div><div class="ar" id="ar">${portrait ? '\u2193' : '\u2192'}</div><div class="pn pa" id="pa"><span class="tag">After</span><span class="tx">${esc(String(d.after || '').slice(0, 34))}</span></div></div>`;
    css = `.ba{display:flex;flex-direction:${portrait ? 'column' : 'row'};align-items:stretch;gap:${1.6 * u}px;flex-wrap:wrap}.ba .vt{width:100%}
.pn{flex:1;min-width:${portrait ? '100%' : '38%'};padding:${2.4 * u}px ${2.4 * u}px;border-radius:${1.8 * u}px;opacity:0}
.pb{background:rgba(255,255,255,.05);border:${Math.max(1, u * .12)}px solid rgba(255,190,130,.14)}.pa{background:rgba(255,122,26,.18);border:${Math.max(1, u * .2)}px solid var(--ac)}
.tag{display:block;font-size:${portrait ? 3.2 * u : 2.8 * u}px;font-weight:800;letter-spacing:.12em;text-transform:uppercase;color:#bfb2a6;margin-bottom:${0.8 * u}px}.pa .tag{color:var(--ac)}
.tx{font-weight:700;font-size:${portrait ? 5 * u : 4 * u}px}.ar{align-self:center;font-size:${5 * u}px;color:var(--ac);opacity:0;width:${portrait ? '100%' : 'auto'};text-align:center}`;
    js = `const pb=document.getElementById('pb'),pa=document.getElementById('pa'),ar=document.getElementById('ar'),tb=document.getElementById('tb');
window.__vpFrame=(p)=>{enter(p);pop(pb,seg(p,.1,.24),16);const s=seg(p,.46,.6);tb.style.textDecoration=s>0?'line-through':'none';tb.style.opacity=String(1-.5*s);ar.style.opacity=String(seg(p,.4,.5));pop(pa,seg(p,.5,.64),18);asideIn(p,.68)};`;
  } else if (kind === 'icon_row') {
    const items = (Array.isArray(d.items) ? d.items : []).slice(0, 4);
    // columns that can never overflow the card: long labels (or 4 items) go 2 x 2, even in landscape
    const cols = portrait ? 2 : (items.length > 3 && items.some((t) => String(t).length > 9)) || items.length > 4 ? 2 : Math.min(4, Math.max(1, items.length));
    const cells = items.map((t, i) => `<div class="ic" id="c${i}"><span class="ib"><svg viewBox="0 0 24 24">${ICON[pickIcon(t)]}</svg></span><span class="il">${esc(String(t).slice(0, 18))}</span></div>`).join('');
    body = `<div class="card glass" id="card">${title}<div class="ig">${cells}</div></div>`;
    css = `.ig{display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:${2 * u}px}
.ic{display:flex;flex-direction:column;align-items:center;gap:${1.2 * u}px;padding:${2 * u}px ${1 * u}px;border-radius:${1.8 * u}px;background:rgba(255,255,255,.045);opacity:0;text-align:center}
.ib{width:${portrait ? 11 * u : 8 * u}px;height:${portrait ? 11 * u : 8 * u}px;border-radius:50%;background:rgba(255,122,26,.16);color:var(--ac);display:flex;align-items:center;justify-content:center}.ib svg{width:58%;height:58%}
.il{font-weight:700;font-size:${portrait ? 4 * u : 3.2 * u}px;overflow-wrap:anywhere}`;
    js = `const n=${items.length};window.__vpFrame=(p)=>{enter(p);for(let i=0;i<n;i++){const a=.1+i*.13;const c=document.getElementById('c'+i);pop(c,seg(p,a,a+.12),18);c.firstChild.style.transform='scale('+lerp(.5,1,back(seg(p,a+.02,a+.16)))+')'}asideIn(p,.14+n*.13)};`;
  } else { // flow
    const steps = (Array.isArray(d.steps) ? d.steps : []).slice(0, 4);
    const parts = steps.map((t, i) => `<div class="fb" id="b${i}">${esc(String(t).slice(0, 22))}</div>${i < steps.length - 1 ? `<div class="fa" id="a${i}"><i></i></div>` : ''}`).join('');
    body = `<div class="card glass" id="card">${title}<div class="fl">${parts}</div></div>`;
    css = `.fl{display:flex;flex-direction:${portrait ? 'column' : 'row'};align-items:stretch;justify-content:center;gap:${1 * u}px}
.fb{flex:1;padding:${2 * u}px ${2.2 * u}px;border-radius:${1.6 * u}px;background:rgba(255,255,255,.06);border:${Math.max(1, u * .14)}px solid rgba(255,190,130,.18);font-weight:700;font-size:${portrait ? 4.6 * u : 3.6 * u}px;text-align:center;opacity:0}
.fa{display:flex;align-items:center;justify-content:center;height:${portrait ? `${4.4 * u}px` : 'auto'};width:${portrait ? 'auto' : `${4.6 * u}px`};opacity:0}
.fa i{display:block;${portrait ? `width:${0.5 * u}px;height:100%;` : `height:${0.5 * u}px;width:100%;`}background:var(--ac);border-radius:${u}px;transform-origin:${portrait ? 'top' : 'left'};transform:${portrait ? 'scaleY' : 'scaleX'}(0)}`;
    js = `const n=${steps.length},V=${portrait};window.__vpFrame=(p)=>{enter(p);for(let i=0;i<n;i++){const a=.1+i*.2;pop(document.getElementById('b'+i),seg(p,a,a+.12),14);const ar=document.getElementById('a'+i);if(ar){ar.style.opacity=String(seg(p,a+.1,a+.14));ar.firstChild.style.transform=(V?'scaleY(':'scaleX(')+easeOut(seg(p,a+.1,a+.2))+')'}}asideIn(p,.14+n*.2)};`;
  }
  return shell(w, h, `<div class="stage">${body}${aside}</div>`, base + css, `${common}\n${js}\nwindow.__vpFrame(0);`, d);
}

module.exports = { buildViz, KINDS, pickIcon };
