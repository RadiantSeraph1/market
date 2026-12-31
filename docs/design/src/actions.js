/* ---------- actions ---------- */
const clock=m=>new Date(Date.now()+m*6e4).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});
const hold=(o,k)=>o.items.forEach(i=>{const v=vr(prod(i.p),i.o);if(k==="res")v.res+=i.q;if(k==="rel")v.res-=i.q;if(k==="sale"){v.res-=i.q;v.on-=i.q}});
const log=(p,t)=>(p.h||=[]).unshift(t);
const add=()=>{const p=prod(+R[1]);if(p.l&&S.sel==null){toast("Choose a "+p.l.toLowerCase()+" first");$(".opts button:not(:disabled)")?.focus();return 0}
const o=p.l?S.sel:"",c=S.cart.find(c=>c.p===p.id&&c.o===o),q=(c?c.q:0)+S.qty;if(q>av(vr(p,o))){toast("Only "+av(vr(p,o))+" available");return 0}c?c.q=q:S.cart.push({p:p.id,o,q:S.qty});return 1};
let W;const settle=()=>{clearTimeout(W);W=setTimeout(()=>{const o=S.cur;if(R[0]!=="wait")return;
if(S.outcome==="failed"){S.outcome="success";panel();return reset("failed")}
if(S.outcome==="expired"){hold(o,"rel");S.cart=[];return reset("expired")}
hold(o,"sale");o.items.forEach(i=>log(prod(i.p),`Sold ${i.q}${optl(i)}, order ${o.id}`));o.pay="paid";O.unshift(o);S.cart=[];reset("done")},2200)};
const A={back,go(v,x){v==="checkout"&&(S.err={});x?go(v,x):go(v)},reset(v){reset(v)},toast,prod(v){S.sel=null;S.qty=1;go("prod",v)},prodclear(v){S.cart=[];S.sel=null;S.qty=1;reset("prod",v)},opt(v){S.sel=v;S.qty=1;draw()},
qty(v){const p=prod(+R[1]),m=S.sel!=null?av(vr(p,S.sel)):Math.max(...p.v.map(av));S.qty=Math.min(Math.max(1,S.qty+ +v),m);draw()},add(){if(add()){toast("Added to cart");draw()}},buy(){if(add()){S.err={};go("checkout")}},rm(v){S.cart.splice(+v,1);draw()},
method(v){S.buyer.method=v;delete S.err.method;draw()},
pay(){const b=S.buyer,e={};if(!b.method)e.method="Choose how you’ll get your order";if(b.method==="zone"){if(!b.zone)e.zone="Choose your area";if(!b.addr.trim())e.addr="Add a landmark so the rider can find you"}
if(b.method==="later"&&!b.consent)e.consent="Tick this so the seller can contact you";if(!b.name.trim())e.name="Enter your name";if(!/^(\+?233|0)\d{9}$/.test(b.phone.replace(/\s/g,"")))e.phone="Enter a Ghana number, like 024 000 0000";
S.err=e;if(Object.keys(e).length){draw();(($(".main [aria-invalid=true]"))||$(".main .e")||$(".pick"))?.scrollIntoView({block:"center"});return}
if(S.outcome==="soldout"){S.outcome="success";const c=S.cart[0],v=vr(prod(c.p),c.o);v.on=v.res;panel();return go("soldout")}
if(S.cart.some(c=>av(vr(prod(c.p),c.o))<c.q))return go("soldout");
const q=quote();S.cur={id:["M8P3KD","T5W7HJ","C9X4RN","B2F6GY","N3J8LQ"][S.nid++%5]+(S.nid>5?S.nid:""),name:b.name,phone:b.phone,items:S.cart.map(c=>({...c})),method:b.method,zone:b.zone,addr:b.addr,del:q.d,fee:q.f,pay:"pending",ful:0,until:clock(15)};hold(S.cur,"res");go("psp")},
approve(){reset("wait");settle()},retry(){reset("psp")},cancel(){hold(S.cur,"rel");reset("shop");toast("Order cancelled. Nothing was charged.")},
filter(v){S.filter=v;draw()},next(v){const o=O.find(o=>o.id===v);o.ful++;draw();toast(FUL[o.method][o.ful]+". Buyer texted.")},refund(v){const o=O.find(o=>o.id===v);o.pay="refund";o.conflict=false;draw();toast("Refund request sent to DwaLive")},restock(v){const o=O.find(o=>o.id===v);o.conflict=false;log(prod(o.items[0].p),`Restocked 1 and sold, order ${o.id}`);draw();toast("Order confirmed. Buyer texted.")},
move(n,d){n=+n;d=+d;const a=S.order;[a[n],a[n+d]]=[a[n+d],a[n]];draw()},publive(){P.filter(p=>!p.old).forEach(p=>p.code="D"+String(S.order.indexOf(p.id)+1).padStart(2,"0"));P.sort((a,b)=>(a.old||0)-(b.old||0)||S.order.indexOf(a.id)-S.order.indexOf(b.id));S.live=true;S.spot=S.order[0];reset("live");toast("Published. Your codes are ready.")},
spot(d){const L=P.filter(p=>!p.old),n=L.findIndex(p=>p.id===S.spot);S.spot=L[(n+ +d+L.length)%L.length].id;draw()},endlive(){S.live=false;reset("result")},
adj(n,d){const p=prod(+R[1]),v=p.v[+n];if(+d<0&&!av(v))return toast(v.res?"A buyer is paying for this one":"None left");v.on+=+d;log(p,+d<0?`Sold offline 1 ${v.o}`:`Restocked 1 ${v.o}`);draw()},
fee(v){shop.feeBuyer=v==="1";draw();panel()},who(v){S.who=v;reset(v==="buyer"?"shop":"home");panel()}};
/* ---------- drawing and preview panel ---------- */
let C;function draw(nav){if(nav)$("#toast").classList.remove("on");const sc=$(".main")?.scrollTop||0,f=(S.who==="buyer"?B:D)[R[0]];$("#app").innerHTML=(S.offline?`<div class="off">${ic("wifi-slash")}<span>You’re offline. ${R[0]==="checkout"?"Nothing has been charged.":"Prices and stock may be out of date."}</span></div>`:"")+f();$(".main").scrollTop=nav?0:sc;clearInterval(C);if(R[0]==="wait"){let n=180;C=setInterval(()=>{const e=$("[data-cd]");if(!e||!n)return clearInterval(C);n--;e.textContent=Math.floor(n/60)+":"+String(n%60).padStart(2,"0")},1000)}if(nav){const h=$(".main h1");if(h){h.tabIndex=-1;h.focus({preventScroll:true});h.style.outline="none"}}}
function panel(){$("#panel").innerHTML=`<h1>DwaLive prototype</h1><p class="mut">Made-up shop, orders and prices. Stock photos from Unsplash. No real payments or messages.</p>
<fieldset><legend>View as</legend><div class="seg"><button data-a="who" data-v="buyer" aria-pressed="${S.who==="buyer"}">Buyer</button><button data-a="who" data-v="seller" aria-pressed="${S.who==="seller"}">Seller</button></div></fieldset>
<fieldset><legend>When the buyer pays</legend>${[["success","Payment succeeds"],["failed","Payment fails once"],["expired","Buyer runs out of time"],["soldout","Item sells out as they tap Pay"]].map(([k,t])=>`<label><input type="radio" name="oc" value="${k}" ${S.outcome===k?"checked":""}>${t}</label>`).join("")}</fieldset>
<fieldset><legend>Other situations</legend><label><input type="checkbox" id="offl" ${S.offline?"checked":""}>Phone is offline</label><label><input type="checkbox" id="fbx" ${shop.feeBuyer?"checked":""}>Buyer pays the fee</label></fieldset>
<fieldset><legend>Try this</legend><ol class="mut" style="padding-left:18px"><li>As buyer, type <b>D07</b> and buy it.</li><li>As seller, find that order and mark it packed.</li><li>As seller, open Live, Today’s live, and tap Show next product. Then look at the shop as buyer.</li></ol></fieldset>`}
document.addEventListener("click",e=>{const b=e.target.closest("[data-a]");if(!b||b.disabled)return;A[b.dataset.a](b.dataset.v,b.dataset.x);if(b.dataset.a==="who")$("#panel").classList.remove("on")});
$("#open").onclick=()=>$("#panel").classList.toggle("on");
$("#panel").addEventListener("change",e=>{if(e.target.name==="oc")S.outcome=e.target.value;if(e.target.id==="offl")S.offline=e.target.checked;if(e.target.id==="fbx")shop.feeBuyer=e.target.checked;draw()});
$("#app").addEventListener("input",e=>{const k=e.target.dataset.k;if(k)S.buyer[k]=e.target.type==="checkbox"?e.target.checked:e.target.value});
$("#app").addEventListener("change",e=>{if(e.target.dataset.k==="zone"){delete S.err.zone;draw()}});
document.addEventListener("submit",e=>{e.preventDefault();if(e.target.dataset.f==="find")return toast("If that order exists, we’ve texted its link.");
const c=e.target.elements.c.value.toUpperCase().replace(/[^A-Z0-9]/g,"").replace(/^([A-Z]+)(\d)$/,"$10$2");if(!c)return toast("Type a code, like D07");const m=P.filter(p=>p.code===c);S.sel=null;S.qty=1;m.length>1?go("choice"):m.length?go("prod",m[0].id):go("none",c)});
panel();draw();
