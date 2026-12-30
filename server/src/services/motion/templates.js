'use strict';

/**
 * 3D / motion-graphics templates. Each builds one self-contained HTML page that exposes
 * `window.__vpFrame(p)` (p = 0..1 across the clip) - the recorder advances time by code and screenshots
 * every frame, so the animation is deterministic. 3D is plain CSS 3D (perspective, translateZ, rotateX/Y):
 * no libraries, no network.
 *
 *   photo3d        a stock still floats in 3D space (camera orbit) over a blurred copy of itself
 *   kinetic_title  headline words flip in one by one (3D), then hold
 *   stat3d         an extruded number counts up while the block turns, over a moving floor grid
 */

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const { EXPLAINER, buildExplainerHtml } = require('./explainer-templates');

const TEMPLATES = ['photo3d', 'kinetic_title', 'stat3d', ...EXPLAINER];

const COMMON_JS = `
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const seg=(p,a,b)=>clamp((p-a)/(b-a));
const lerp=(a,b,t)=>a+(b-a)*t;
const easeInOut=(x)=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
const easeOut=(x)=>1-Math.pow(1-x,3);
const back=(x)=>{const c1=1.70158,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2)};
`;

function shell(w, h, body, css, js, pal) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden;background:#05060a;
  font-family:"Inter","Segoe UI","Helvetica Neue",Arial,sans-serif;color:#fff}
*{box-sizing:border-box}
:root{--a:${pal[0]};--b:${pal[1]}}
${css}
</style></head><body>${body}<script>${COMMON_JS}${js}</script></body></html>`;
}

function palette(data) {
  const p = Array.isArray(data && data.palette) && data.palette.length >= 2 ? data.palette : null;
  const ok = (c) => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c);
  return p && ok(p[0]) && ok(p[1]) ? [p[0], p[1]] : ['#7c5cff', '#22d3ee'];
}

function photo3d({ imageUrl }, w, h, pal) {
  const body = `<div class="bg" id="bg"></div><div class="shade"></div>
<div class="stage" id="stage"><div class="card" id="card"><img id="img" src="${esc(imageUrl)}"><div class="sheen" id="sheen"></div></div></div>`;
  const css = `
.bg{position:absolute;inset:-12%;background:url("${esc(imageUrl)}") center/cover;filter:blur(26px) brightness(.5) saturate(1.2);will-change:transform}
.shade{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,transparent 35%,rgba(0,0,0,.65) 100%)}
.stage{position:absolute;inset:0;perspective:${Math.round(w * 1.25)}px;perspective-origin:50% 48%;display:flex;align-items:center;justify-content:center}
.card{position:relative;transform-style:preserve-3d;border-radius:${Math.round(h * 0.018)}px;overflow:hidden;
  box-shadow:0 ${Math.round(h * 0.05)}px ${Math.round(h * 0.12)}px rgba(0,0,0,.65),0 0 0 2px rgba(255,255,255,.08)}
.card img{display:block;width:100%;height:100%;object-fit:cover}
.sheen{position:absolute;inset:0;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.28) 50%,transparent 65%);background-size:250% 100%}`;
  const js = `
const img=document.getElementById('img'),card=document.getElementById('card'),bg=document.getElementById('bg'),sheen=document.getElementById('sheen');
function fit(){const r=img.naturalWidth/img.naturalHeight||16/9;const maxW=${w}*0.8,maxH=${h}*0.8;let cw=maxW,ch=cw/r;if(ch>maxH){ch=maxH;cw=ch*r}
 card.style.width=cw+'px';card.style.height=ch+'px'}
window.__ready=img.decode?img.decode().then(fit,fit):Promise.resolve();
window.__vpFrame=(p)=>{
 const e=easeInOut(p), pin=back(seg(p,0,.16));
 const z=lerp(-220,70,e), ry=lerp(-17,10,e), rx=lerp(6,-3,e), s=lerp(.86,1,pin);
 card.style.opacity=String(seg(p,0,.06));
 card.style.transform='translateZ('+z+'px) rotateY('+ry+'deg) rotateX('+rx+'deg) scale('+s+')';
 bg.style.transform='scale('+lerp(1.05,1.22,p)+') translate('+lerp(-2,2,p)+'%,'+lerp(1,-1,p)+'%)';
 sheen.style.backgroundPosition=lerp(140,-40,seg(p,.2,.8))+'% 0';
};
window.__vpFrame(0);`;
  return shell(w, h, body, css, js, pal);
}

function kineticTitle({ headline, subline }, w, h, pal) {
  const words = String(headline || '').split(/\s+/).filter(Boolean).slice(0, 8);
  const accent = words.reduce((best, x, i) => (/\d/.test(x) || x.length > (words[best] || '').length ? i : best), 0);
  const spans = words.map((x, i) => `<span class="w${i === accent ? ' ac' : ''}">${esc(x)}</span>`).join(' ');
  const body = `<div class="grad"></div><div class="stage"><h1 id="t">${spans}</h1>${subline ? `<p id="s">${esc(subline)}</p>` : ''}</div>`;
  const longest = Math.max(4, ...words.map((x) => x.length));
  const capPad = h > w ? Math.round(h * 0.26) : Math.round(h * 0.1); // burned-in captions sit low: keep the card clear of them
  const lines = Math.min(words.length, 5);
  const size = Math.round(Math.min(h * (words.length > 4 ? 0.105 : 0.14), (w * 0.84) / (longest * 0.72), (h * 0.46) / (lines * 1.1))); // longest word fits the width, the stack fits the height
  const css = `
.grad{position:absolute;inset:0;background:radial-gradient(circle at 20% 15%,var(--a),transparent 55%),radial-gradient(circle at 85% 90%,var(--b),transparent 50%),#080a14;opacity:.9}
.stage{position:absolute;inset:0;perspective:${Math.round(w)}px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 8% ${capPad}px;text-align:center}
h1{margin:0;font-size:${size}px;line-height:1.08;font-weight:900;letter-spacing:-.02em;text-transform:uppercase;transform-style:preserve-3d;text-shadow:0 6px 30px rgba(0,0,0,.45)}
.w{display:inline-block;transform-origin:50% 100%;will-change:transform}
.ac{color:#fff;background:linear-gradient(90deg,#fff,var(--b));-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
p{margin:${Math.round(h * 0.03)}px 0 0;font-size:${Math.round(h * 0.038)}px;opacity:0;font-weight:500;letter-spacing:.04em;color:rgba(255,255,255,.85)}`;
  const js = `
const ws=[...document.querySelectorAll('.w')],t=document.getElementById('t'),s=document.getElementById('s');
window.__vpFrame=(p)=>{
 ws.forEach((el,i)=>{const a=i*0.06,k=back(seg(p,a,a+.2)),o=seg(p,a,a+.08);
  el.style.opacity=String(o);
  el.style.transform='rotateX('+lerp(-95,0,k)+'deg) translateY('+lerp(40,0,k)+'px) translateZ('+lerp(-200,0,k)+'px)';});
 t.style.transform='scale('+lerp(1,1.06,p)+') rotateY('+lerp(-3,3,p)+'deg)';
 if(s){s.style.opacity=String(seg(p,.4,.55));s.style.transform='translateY('+lerp(16,0,easeOut(seg(p,.4,.55)))+'px)'}
};
window.__ready=Promise.resolve();window.__vpFrame(0);`;
  return shell(w, h, body, css, js, pal);
}

function stat3d({ headline, subline }, w, h, pal) {
  const raw = String(headline || '').trim();
  const m = raw.match(/^([^\d-]*)(-?[\d][\d,]*\.?\d*)(.*)$/);
  const parsed = m ? { pre: m[1], num: parseFloat(m[2].replace(/,/g, '')), dec: (m[2].split('.')[1] || '').length, comma: m[2].includes(','), post: m[3] } : null;
  const body = `<div class="floor"></div><div class="stage"><div class="num" id="num"></div>${subline ? `<p id="s">${esc(subline)}</p>` : ''}</div>`;
  const capPad = h > w ? Math.round(h * 0.26) : Math.round(h * 0.1);
  const size = Math.round(Math.min(h * (raw.length > 8 ? 0.2 : 0.3), (w * 0.84) / (Math.max(3, raw.length) * 0.52))); // fit the width (phones are narrow)
  const css = `
body{background:radial-gradient(circle at 50% 40%,#161a30,#05060a 70%)}
.floor{position:absolute;left:-50%;right:-50%;bottom:-8%;height:60%;transform:perspective(${w}px) rotateX(72deg);transform-origin:50% 100%;
  background-image:linear-gradient(var(--a) 2px,transparent 2px),linear-gradient(90deg,var(--a) 2px,transparent 2px);background-size:${Math.round(w / 12)}px ${Math.round(w / 12)}px;opacity:.35;
  -webkit-mask-image:linear-gradient(transparent,#000 60%)}
.stage{position:absolute;inset:0;perspective:${Math.round(w * 1.1)}px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:0 7% ${capPad}px;text-align:center}
.num{position:relative;transform-style:preserve-3d;font-size:${size}px;font-weight:900;letter-spacing:-.03em;white-space:nowrap}
.num span{position:absolute;left:0;top:0;white-space:nowrap}
.num .front{position:relative;background:linear-gradient(180deg,#fff,var(--b));-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}
p{margin:${Math.round(h * 0.04)}px 0 0;font-size:${Math.round(h * 0.045)}px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:rgba(255,255,255,.88);opacity:0}`;
  const js = `
const parsed=${JSON.stringify(parsed)}, raw=${JSON.stringify(raw)};
const numEl=document.getElementById('num'), s=document.getElementById('s');
const LAYERS=14;
function fmt(v){ if(!parsed) return raw; let t=v.toFixed(parsed.dec); if(parsed.comma){const [i,d]=t.split('.');t=i.replace(/\\B(?=(\\d{3})+(?!\\d))/g,',')+(d?'.'+d:'')} return parsed.pre+t+parsed.post }
const back_=[];for(let i=LAYERS;i>=1;i--){const l=document.createElement('span');l.style.transform='translateZ('+(-i*4)+'px)';l.style.color='hsl(260,60%,'+(12+(LAYERS-i)*1.4)+'%)';back_.push(l);numEl.appendChild(l)}
const front=document.createElement('span');front.className='front';numEl.appendChild(front);
window.__vpFrame=(p)=>{
 const v=parsed?parsed.num*easeOut(seg(p,.08,.6)):0, txt=fmt(v);
 back_.forEach(l=>l.textContent=txt); front.textContent=txt;
 const pin=back(seg(p,0,.2));
 numEl.style.opacity=String(seg(p,0,.05));
 numEl.style.transform='rotateY('+lerp(-34,16,easeInOut(p))+'deg) rotateX('+lerp(-8,-3,p)+'deg) scale('+lerp(.6,1,pin)+')';
 document.querySelector('.floor').style.backgroundPosition='0 '+(p*${Math.round(w / 3)})+'px';
 if(s){s.style.opacity=String(seg(p,.5,.65));s.style.transform='translateY('+lerp(18,0,easeOut(seg(p,.5,.65)))+'px)'}
};
window.__ready=Promise.resolve();window.__vpFrame(0);`;
  return shell(w, h, body, css, js, pal);
}

/** Overlay mode: a transparent page (the footage is dimmed by the compositor, so the frames stay mostly empty and small). */
function asOverlay(html) {
  const css = `html,body{background:transparent !important}.grad{display:none !important}.floor{opacity:.16 !important}
h1,.num,p{text-shadow:0 4px 26px rgba(0,0,0,.7)}`;
  return html.replace('</style>', `${css}\n</style>`);
}

function buildHtml(template, data, w, h) {
  if (EXPLAINER.includes(template)) return buildExplainerHtml(template, data, w, h);
  const pal = palette(data);
  let html;
  if (template === 'photo3d') html = photo3d(data, w, h, pal);
  else if (template === 'kinetic_title') html = kineticTitle(data, w, h, pal);
  else if (template === 'stat3d') html = stat3d(data, w, h, pal);
  else throw new Error(`Unknown motion template: ${template}`);
  return data && data.overlay && template !== 'photo3d' ? asOverlay(html) : html;
}

module.exports = { TEMPLATES, buildHtml, palette };
