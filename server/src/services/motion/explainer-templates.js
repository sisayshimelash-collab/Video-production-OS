'use strict';

/**
 * Explainer cards - small animated "UI" scenes that ACT OUT a line, like the overlays in talking-head
 * explainer videos. They are plain HTML/CSS driven by window.__vpFrame(p) (p = 0..1), recorded by the
 * motion recorder, either transparent (laid over a stock background) or on their own dark glow.
 *
 *   search_type     a search bar types the topic letter by letter
 *   people_grid     a grid of people: many appear, most fade out, a few light up (many start, few win)
 *   checklist       a card whose rows are ticked off one by one, the last can be a highlighted "?"
 *   compare_strike  the old way is struck out, the new way draws in with a progress line
 *   steps           a card whose rows pop in one at a time (tips / steps / reasons)
 *
 * Look: dark glass cards, thin warm edge, one orange accent, handwritten asides.
 */

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const EXPLAINER = ['search_type', 'people_grid', 'checklist', 'compare_strike', 'steps', 'closer', 'viz'];

const JS_HELPERS = `
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const seg=(p,a,b)=>clamp((p-a)/(b-a));
const lerp=(a,b,t)=>a+(b-a)*t;
const easeOut=(x)=>1-Math.pow(1-x,3);
const easeInOut=(x)=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
const back=(x)=>{const c1=1.70158,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2)};
const hash=(i)=>{const x=Math.sin(i*127.1+311.7)*43758.5453;return x-Math.floor(x)};
const pop=(el,t,dy=18)=>{el.style.opacity=String(clamp(t*2.2));el.style.transform='translateY('+lerp(dy,0,back(t))+'px) scale('+lerp(.92,1,back(t))+')'};
`;

function shell(w, h, body, css, js, data) {
  const portrait = h > w;
  const u = Math.round(Math.min(w, h) / 100 * 10) / 10; // 1 "unit" = 1% of the short side
  const accent = (data.palette && data.palette[0]) || '#ff7a1a';
  const bg = data.overlay
    ? 'transparent'
    : 'radial-gradient(ellipse at 15% 0%,rgba(120,60,20,.55),transparent 55%),radial-gradient(ellipse at 100% 100%,rgba(60,30,15,.6),transparent 60%),#0c0a09';
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden;background:${bg};
  font-family:"Inter","Ubuntu","Segoe UI","Helvetica Neue",Arial,sans-serif;color:#f6efe8}
*{box-sizing:border-box}
:root{--u:${u}px;--ac:${accent}}
.stage{position:absolute;inset:0;display:flex;flex-direction:${portrait ? 'column' : 'row'};align-items:center;justify-content:center;gap:${portrait ? 5 * u : 8.1 * u}px;padding:${portrait ? `${6 * u}px ${7 * u}px ${Math.round(h * 0.38)}px` : `${6 * u}px ${8 * u}px`}}
.glass{background:linear-gradient(180deg,rgba(40,30,24,.9),rgba(24,18,15,.92));border:${Math.max(1, u * 0.18)}px solid rgba(255,170,100,.22);border-radius:${2.4 * u}px;
  box-shadow:0 ${2 * u}px ${6 * u}px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,220,180,.08)}
.title{font-weight:800;font-size:${portrait ? 8 * u : 7.6 * u}px;letter-spacing:-.01em;line-height:1.05;text-shadow:0 ${0.4 * u}px ${2 * u}px rgba(0,0,0,.6)}
.script{font-family:"Caveat","Kalam","Z003","Segoe Script","Comic Sans MS",cursive;font-style:italic;color:var(--ac);font-size:${portrait ? 6.4 * u : 5.9 * u}px;text-shadow:0 ${0.3 * u}px ${1.6 * u}px rgba(0,0,0,.7)}
.ul{position:relative;display:inline-block}
.ul::after{content:"";position:absolute;left:0;bottom:-${0.9 * u}px;height:${0.7 * u}px;border-radius:${u}px;background:var(--ac);width:calc(var(--ulw,0) * 100%)}
${css}
</style></head><body>${body}<script>${JS_HELPERS}${js}</script></body></html>`;
}

/* ───────── search_type ───────── */
function searchType(d, w, h) {
  const q = String(d.query || 'online business').slice(0, 34);
  const body = `<div class="stage"><div class="wrap" id="wrap"><div class="bar glass" id="bar"><svg viewBox="0 0 24 24" width="${h > w ? 6 : 3.6}%" ><circle cx="10" cy="10" r="6.5" fill="none" stroke="#f6efe8" stroke-width="2.4"/><path d="M15 15l6 6" stroke="#f6efe8" stroke-width="2.4" stroke-linecap="round"/></svg><span id="q"></span><i id="cur"></i></div>${d.aside ? `<div class="script aside" id="as">${esc(d.aside)}</div>` : ''}</div></div>`;
  const u = Math.min(w, h) / 100;
  const css = `
.wrap{position:relative;width:${h > w ? 86 : 62}%}
.bar{display:flex;align-items:center;gap:${2 * u}px;padding:${2.6 * u}px ${3 * u}px;font-size:${h > w ? 5.6 * u : 4.9 * u}px;font-weight:600;white-space:nowrap}
.bar svg{width:${h > w ? 6.4 * u : 4.9 * u}px;flex:none}
#cur{display:inline-block;width:${0.5 * u}px;height:1.05em;background:var(--ac);margin-left:${0.4 * u}px}
.aside{position:absolute;right:${1 * u}px;top:-${h > w ? 9 * u : 8.1 * u}px;transform-origin:left bottom;opacity:0}`;
  const js = `
const q=${JSON.stringify(q)},qe=document.getElementById('q'),cur=document.getElementById('cur'),bar=document.getElementById('bar'),as=document.getElementById('as');
window.__vpFrame=(p)=>{
 const enter=back(seg(p,0,.14));bar.style.opacity=String(clamp(seg(p,0,.08)*1.5));bar.style.transform='translateY('+lerp(40,0,enter)+'px) scale('+lerp(.9,1,enter)+')';
 const n=Math.floor(q.length*easeInOut(seg(p,.14,.58)));qe.textContent=q.slice(0,n);
 cur.style.opacity=(p<.7?(Math.floor(p*14)%2?0:1):seg(p,.7,.78)<1?1:0);
 if(as){const t=seg(p,.62,.78);as.style.opacity=String(clamp(t*2));as.style.transform='rotate(-6deg) translateY('+lerp(14,0,back(t))+'px)'}
};window.__vpFrame(0);`;
  return shell(w, h, body, css, js, d);
}

/* ───────── people_grid ───────── */
const PERSON = '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5.5 20c.6-3.8 3.2-5.6 6.5-5.6s5.9 1.8 6.5 5.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
function peopleGrid(d, w, h) {
  const n = 25;
  const keep = Math.max(1, Math.min(6, Math.round(Number(d.keep) || 3)));
  const cells = Array.from({ length: n }, (_, i) => `<div class="c" id="c${i}">${PERSON}</div>`).join('');
  const body = `<div class="stage"><div class="lab"><div class="title" id="l1">${esc(d.many || 'Many start')}</div><div class="title ul" id="l2" style="opacity:0;position:absolute">${esc(d.few || 'A few')}</div>${d.aside ? `<div class="script" id="as" style="opacity:0">${esc(d.aside)}</div>` : ''}</div><div class="grid glass" id="grid">${cells}</div></div>`;
  const u = Math.min(w, h) / 100;
  const gridW = h > w ? 74 * u : 62.1 * u;
  const css = `
.lab{position:relative;min-width:${h > w ? 70 : 30}%;text-align:${h > w ? 'center' : 'left'};display:flex;flex-direction:column;align-items:${h > w ? 'center' : 'flex-start'}}
.lab .title{white-space:nowrap}
.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:${1.6 * u}px;padding:${2.4 * u}px;width:${gridW}px;height:${gridW}px;flex:none}
.c{display:flex;align-items:center;justify-content:center;border-radius:${1.6 * u}px;background:rgba(255,200,150,.05);border:${Math.max(1, u * .15)}px solid rgba(255,190,130,.16);color:#f2e4d6;opacity:0}
.c svg{width:62%;height:62%}`;
  const js = `
const N=${n},KEEP=${keep};const cells=[...Array(N)].map((_,i)=>document.getElementById('c'+i));
const order=[...Array(N).keys()].sort((a,b)=>hash(a+1)-hash(b+1));
const keepers=new Set(order.slice(0,KEEP));
const l1=document.getElementById('l1'),l2=document.getElementById('l2'),as=document.getElementById('as');
window.__vpFrame=(p)=>{
 cells.forEach((c,i)=>{
  const rank=order.indexOf(i), tIn=seg(p,.04+rank*.0075,.12+rank*.0075), isK=keepers.has(i);
  const fade=seg(p,.42+hash(i+9)*.16,.6+hash(i+9)*.16), lt=seg(p,.74,.86), lit=(isK&&lt>0)?back(lt):0;
  let o=clamp(tIn*2); if(!isK) o*=lerp(1,.16,easeOut(fade)); else o*=lerp(1,.9,fade);
  c.style.opacity=String(o);
  c.style.transform='scale('+lerp(.6,1,back(tIn))*lerp(1,1.12,isK?lit:0)+')';
  c.style.color=isK&&lit>0?'var(--ac)':'#f2e4d6';
  c.style.background=isK&&lit>0?'rgba(255,122,26,'+(.22*lit)+')':'rgba(255,200,150,.05)';
  c.style.borderColor=isK&&lit>0?'var(--ac)':'rgba(255,190,130,.16)';
 });
 const sw=seg(p,.5,.62);l1.style.opacity=String(1-sw);l2.style.opacity=String(sw);l2.style.setProperty('--ulw',String(seg(p,.64,.8)));
 l1.style.transform='translateY('+lerp(0,-12,sw)+'px)';l2.style.transform='translateY('+lerp(12,0,easeOut(sw))+'px)';
 if(as){const t=seg(p,.4,.55),o=1-seg(p,.55,.62);as.style.opacity=String(clamp(t*2)*o);as.style.transform='rotate(-5deg) translateY('+lerp(12,0,back(t))+'px)'}
};window.__vpFrame(0);`;
  return shell(w, h, body, css, js, d);
}

/* ───────── checklist ───────── */
function checklist(d, w, h) {
  const items = (Array.isArray(d.items) && d.items.length ? d.items : ['Hard work', 'Systems']).slice(0, 4).map((x) => String(x).slice(0, 26));
  const rows = items.map((t, i) => `<div class="row" id="r${i}"><span class="box" id="b${i}"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span><span class="rt" id="t${i}">${esc(t)}</span></div>`).join('');
  const extra = d.question ? `<div class="row hot" id="rq"><span class="box q" id="bq">?</span><span class="script rt" id="tq">${esc(d.question)}</span></div>` : '';
  const body = `<div class="stage"><div class="card glass" id="card"><div class="hd" id="hd">${esc(d.title || 'Why they win')}</div>${rows}${extra}</div></div>`;
  const u = Math.min(w, h) / 100;
  const css = `
.card{width:${h > w ? 84 * u : 62.1 * u}px;padding:${3 * u}px ${3.2 * u}px ${3.4 * u}px}
.hd{font-size:${h > w ? 4 * u : 3.5 * u}px;color:rgba(246,239,232,.62);margin-bottom:${2 * u}px;letter-spacing:.02em}
.row{display:flex;align-items:center;gap:${2.4 * u}px;padding:${2 * u}px ${2.2 * u}px;margin-top:${1.4 * u}px;border-radius:${1.8 * u}px;background:rgba(255,255,255,.045);opacity:0;font-size:${h > w ? 5.4 * u : 4.6 * u}px;font-weight:650}
.row.hot{background:linear-gradient(180deg,#f3924d,#e2701f);color:#2a1305}
.box{width:${h > w ? 7 * u : 5.9 * u}px;height:${h > w ? 7 * u : 5.9 * u}px;flex:none;border-radius:${1.2 * u}px;border:${0.35 * u}px solid rgba(246,239,232,.45);display:flex;align-items:center;justify-content:center;font-weight:900;transition:none}
.box svg{width:78%;height:78%;opacity:0}
.box.q{border-color:#2a1305;background:#fff;color:var(--ac)}
.row.hot .rt{font-size:.82em;color:#2a1305;text-shadow:none}`;
  const js = `
const n=${items.length};const rows=[...Array(n)].map((_,i)=>document.getElementById('r'+i));
const card=document.getElementById('card'),rq=document.getElementById('rq');
window.__vpFrame=(p)=>{
 const e=back(seg(p,0,.12));card.style.opacity=String(clamp(seg(p,0,.07)*1.6));card.style.transform='translateY('+lerp(30,0,e)+'px) scale('+lerp(.94,1,e)+')';
 rows.forEach((r,i)=>{const a=.06+i*.14;pop(r,seg(p,a,a+.1));
  const k=seg(p,a+.16,a+.24),b=document.getElementById('b'+i);
  b.style.background=k>0?'rgba(255,122,26,'+k+')':'transparent';b.style.borderColor=k>0?'var(--ac)':'rgba(246,239,232,.45)';
  b.firstElementChild.style.opacity=String(k);b.style.transform='scale('+lerp(1,1.15,Math.sin(k*Math.PI))+')'});
 if(rq){const a=.06+n*.14+.04;pop(rq,seg(p,a,a+.12),24)}
};window.__vpFrame(0);`;
  return shell(w, h, body, css, js, d);
}

/* ───────── compare_strike ───────── */
function compareStrike(d, w, h) {
  const body = `<div class="stage"><div class="cmp"><div class="old" id="old"><span class="otx title">${esc(d.old || 'Work harder')}</span><svg class="dots" viewBox="0 0 200 20"><path d="M2 10 C 40 0, 70 20, 110 10 S 170 2, 198 10" fill="none" stroke="rgba(246,239,232,.4)" stroke-width="2" stroke-dasharray="1 7" stroke-linecap="round"/></svg><svg class="x" id="x" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5L5 19" stroke="var(--ac)" stroke-width="3.4" stroke-linecap="round"/></svg><div class="strike" id="strike"></div></div>
<div class="new" id="new"><span class="ntx title">${esc(d.new || 'Build systems')}</span><div class="track"><div class="prog" id="prog"></div><i class="pt" id="p0"></i><i class="pt" id="p1"></i><i class="pt" id="p2"></i><span class="badge" id="badge"><svg viewBox="0 0 24 24"><path d="M4 16l6-6 4 4 6-7M15 7h5v5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div></div>${d.aside ? `<div class="script" id="as" style="opacity:0">${esc(d.aside)}</div>` : ''}</div></div>`;
  const u = Math.min(w, h) / 100;
  const css = `
.cmp{position:relative;display:flex;flex-direction:column;gap:${h > w ? 7 * u : 5.9 * u}px;width:${h > w ? 86 * u : 70.2 * u}px}
.old,.new{position:relative}
.old .otx{opacity:.55;display:inline-block;position:relative}
.dots{display:block;width:${h > w ? 36 * u : 27 * u}px;margin-top:${u}px}
.x{position:absolute;right:${h > w ? 6 * u : 5.4 * u}px;top:${h > w ? 1 * u : 0}px;width:${h > w ? 8 * u : 6.8 * u}px;height:${h > w ? 8 * u : 6.8 * u}px;opacity:0}
.strike{position:absolute;left:0;top:${h > w ? 4.4 * u : 4.1 * u}px;height:${0.7 * u}px;background:var(--ac);border-radius:${u}px;width:0}
.new .ntx{opacity:0;display:inline-block}
.track{position:relative;margin-top:${h > w ? 4 * u : 3.2 * u}px;height:${0.7 * u}px;border-radius:${u}px;background:rgba(246,239,232,.1);width:${h > w ? 70 * u : 54 * u}px}
.prog{position:absolute;left:0;top:0;bottom:0;border-radius:${u}px;background:var(--ac);width:0}
.pt{position:absolute;top:${-0.65 * u}px;width:${2 * u}px;height:${2 * u}px;border-radius:50%;background:var(--ac);opacity:0}
#p0{left:0}#p1{left:34%}#p2{left:68%}
.badge{position:absolute;right:${-5 * u}px;top:${-3.6 * u}px;width:${h > w ? 9 * u : 8.1 * u}px;height:${h > w ? 9 * u : 8.1 * u}px;border-radius:${2 * u}px;background:linear-gradient(180deg,#f3924d,#e2701f);display:flex;align-items:center;justify-content:center;opacity:0;box-shadow:0 ${u}px ${3 * u}px rgba(0,0,0,.5)}
.badge svg{width:62%;height:62%}
.cmp .script{position:absolute;right:0;top:${h > w ? -5 * u : -3 * u}px}`;
  const js = `
const old=document.getElementById('old'),strike=document.getElementById('strike'),x=document.getElementById('x'),nw=document.getElementById('new'),prog=document.getElementById('prog'),badge=document.getElementById('badge'),as=document.getElementById('as');
const ntx=nw.querySelector('.ntx'),pts=[0,1,2].map(i=>document.getElementById('p'+i)),otx=old.querySelector('.otx');
window.__vpFrame=(p)=>{
 pop(old,seg(p,0,.14),20);
 strike.style.width=(easeOut(seg(p,.22,.38))*otx.offsetWidth)+'px';
 const xe=back(seg(p,.36,.46));x.style.opacity=String(clamp(seg(p,.36,.42)*2));x.style.transform='scale('+lerp(.3,1,xe)+') rotate('+lerp(-40,0,xe)+'deg)';
 old.style.opacity=String(lerp(1,.8,seg(p,.5,.6)));
 const t=seg(p,.5,.66);ntx.style.opacity=String(clamp(t*2));ntx.style.transform='translateY('+lerp(22,0,back(t))+'px)';
 prog.style.width=(easeInOut(seg(p,.62,.9))*100)+'%';
 pts.forEach((pt,i)=>{const k=seg(p,.62+i*.09,.7+i*.09);pt.style.opacity=String(k);pt.style.transform='scale('+back(k)+')'});
 const b=back(seg(p,.86,.96));badge.style.opacity=String(clamp(seg(p,.86,.9)*2));badge.style.transform='scale('+lerp(.4,1,b)+') rotate('+lerp(-20,0,b)+'deg)';
 if(as){const k=seg(p,.4,.55);as.style.opacity=String(clamp(k*2));as.style.transform='rotate(-5deg) translateY('+lerp(10,0,back(k))+'px)'}
};window.__vpFrame(0);`;
  return shell(w, h, body, css, js, d);
}

/* ───────── steps ───────── */
const ICONS = [
  '<path d="M4 16l6-6 4 4 6-7M15 7h5v5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.4A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
  '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  '<path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
];
function steps(d, w, h) {
  const rows = (Array.isArray(d.rows) && d.rows.length ? d.rows : ['Business grows faster', 'Life gets easier']).slice(0, 4).map((x) => String(x).slice(0, 30));
  const html = rows.map((t, i) => `<div class="row" id="r${i}"><span class="ic">${i + 1}</span><span>${esc(t)}</span></div>`).join('');
  const body = `<div class="stage"><div class="card glass" id="card"><div class="pill" id="pill">${esc(d.title || 'Start today')}</div>${html}</div>${d.aside ? `<div class="script" id="as" style="opacity:0">${esc(d.aside)}</div>` : ''}</div>`;
  const u = Math.min(w, h) / 100;
  const css = `
.card{width:${h > w ? 84 * u : 59.4 * u}px;padding:${2.4 * u}px}
.pill{display:inline-block;padding:${1.6 * u}px ${3 * u}px;border-radius:${1.8 * u}px;background:linear-gradient(180deg,#f3924d,#e2701f);color:#2a1305;font-weight:800;font-size:${h > w ? 5.4 * u : 4.6 * u}px;opacity:0}
.row{display:flex;align-items:center;gap:${2.2 * u}px;margin-top:${1.8 * u}px;padding:${1.8 * u}px ${2.2 * u}px;border-radius:${1.8 * u}px;background:rgba(255,255,255,.045);font-size:${h > w ? 4.8 * u : 4.1 * u}px;font-weight:600;opacity:0;border:${Math.max(1, u * .12)}px solid rgba(255,190,130,.12)}
.ic{width:${h > w ? 7.4 * u : 6.2 * u}px;height:${h > w ? 7.4 * u : 6.2 * u}px;flex:none;border-radius:${1.4 * u}px;background:rgba(255,255,255,.08);color:var(--ac);display:flex;align-items:center;justify-content:center}
.ic{font-weight:800;font-size:${h > w ? 4.6 * u : 3.9 * u}px}
.stage .script{position:absolute;right:${8 * u}px;bottom:${h > w ? 22 * u : 10.8 * u}px}`;
  const js = `
const n=${rows.length},card=document.getElementById('card'),pill=document.getElementById('pill'),as=document.getElementById('as');
const rows=[...Array(n)].map((_,i)=>document.getElementById('r'+i));
window.__vpFrame=(p)=>{
 const e=back(seg(p,0,.1));card.style.opacity=String(clamp(seg(p,0,.06)*1.6));card.style.transform='translateX('+lerp(60,0,e)+'px) scale('+lerp(.95,1,e)+')';
 pop(pill,seg(p,.02,.1),14);
 rows.forEach((r,i)=>{const a=.1+i*.15;pop(r,seg(p,a,a+.12),20);r.children[0].style.transform='scale('+lerp(.4,1,back(seg(p,a+.02,a+.14)))+')'});
 if(as){const k=seg(p,.1+n*.15,.1+n*.15+.1);as.style.opacity=String(clamp(k*2));as.style.transform='rotate(-5deg) translateY('+lerp(12,0,back(k))+'px)'}
};window.__vpFrame(0);`;
  return shell(w, h, body, css, js, d);
}

/* ───────── closer (closing call-to-action) ───────── */
function closer(d, w, h) {
  const head = String(d.headline || 'Start today').slice(0, 28);
  const sub = String(d.subline || '').slice(0, 56);
  const body = `<div class="stage"><div class="card glass" id="card"><div class="hd" id="hd"><span class="ul" id="ul">${esc(head)}</span></div>${sub ? `<div class="sb" id="sb">${esc(sub)}</div>` : ''}<div class="chev" id="chev"><svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg></div></div>${d.aside ? `<div class="script" id="as" style="opacity:0">${esc(d.aside)}</div>` : ''}</div>`;
  const u = Math.min(w, h) / 100;
  const css = `
.card{width:${h > w ? 84 * u : 59.4 * u}px;padding:${4 * u}px ${3.4 * u}px ${2.6 * u}px;text-align:center}
.hd{font-weight:800;line-height:1.08;font-size:${h > w ? 9.4 * u : 7.4 * u}px;letter-spacing:-.01em;opacity:0}
.sb{margin-top:${3.2 * u}px;font-size:${h > w ? 4.4 * u : 3.7 * u}px;font-weight:600;color:#d8cdc3;opacity:0}
.chev{margin:${1.6 * u}px auto 0;width:${6 * u}px;color:var(--ac);opacity:0}
.stage .script{position:absolute;right:${8 * u}px;bottom:${h > w ? 22 * u : 10.8 * u}px}`;
  const js = `
const card=document.getElementById('card'),hd=document.getElementById('hd'),sb=document.getElementById('sb'),chev=document.getElementById('chev'),as=document.getElementById('as');
window.__vpFrame=(p)=>{
 const e=back(seg(p,0,.14));card.style.opacity=String(clamp(seg(p,0,.07)*1.6));card.style.transform='translateY('+lerp(40,0,e)+'px) scale('+lerp(.92,1,e)+')';
 pop(hd,seg(p,.06,.2),22);document.documentElement.style.setProperty('--ulw',String(easeInOut(seg(p,.24,.5))));
 if(sb)pop(sb,seg(p,.3,.46),14);
 const c=seg(p,.5,.6);chev.style.opacity=String(clamp(c*2));chev.style.transform='translateY('+(Math.sin(p*38)*innerHeight*.004+lerp(-12,0,c))+'px)';
 if(as){const k=seg(p,.5,.64);as.style.opacity=String(clamp(k*2));as.style.transform='rotate(-5deg) translateY('+lerp(12,0,back(k))+'px)'}
};window.__vpFrame(0);`;
  return shell(w, h, body, css, js, d);
}

function buildExplainerHtml(template, data, w, h) {
  const d = data || {};
  switch (template) {
    case 'search_type': return searchType(d, w, h);
    case 'people_grid': return peopleGrid(d, w, h);
    case 'checklist': return checklist(d, w, h);
    case 'compare_strike': return compareStrike(d, w, h);
    case 'steps': return steps(d, w, h);
    case 'closer': return closer(d, w, h);
    case 'viz': return require('./viz-templates').buildViz(d, w, h, { shell, esc });
    default: throw new Error(`Unknown explainer template: ${template}`);
  }
}

module.exports = { EXPLAINER, buildExplainerHtml };
