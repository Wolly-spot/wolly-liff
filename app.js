/*
 * Wolly LIFF画面（GitHub Pagesに置く）。設定は config.js、画面の種類は index.html の data-app で決まります。
 * 同じファイルを GAS のテスト用画面（Form.html）でも使います（tests/sync-gas.js で gas/LiffApp.html に写す）。
 * 呼び名：user＝メンバー、client＝パートナー
 */
const APP = document.body.dataset.app === 'client' ? 'client' : 'user';
const CFG = window.WOLLY || {};
const TEST = !!CFG.test;
const C = { page: '', q: new URLSearchParams() };
let ID_TOKEN = '';
/* エリア（メンバーの画面）。そのエリアの公式LINEのメニューは ?area=fujimi のように付けて開く。
 * 画面を移るときは URL で引きつぐ（url()）。URL に area がないときは、サーバーが登録したエリア（なければさいたま市）を使う。
 * スマホに覚えるのはやめた（11/30：富士見のメニューを一度開くと、さいたま市の求人一覧が空になったため） */
let AREA = '';
function initArea(){
  if(APP!=='user')return;
  try{localStorage.removeItem('wolly.area')}catch(_){}
  const a=C.q.get('area')||'';
  AREA=/^[a-z]{2,20}$/.test(a)?a:'';
}
/* パートナーの依頼：掲載エリアのえらびかた（使えるエリアが2つ以上のときだけ出す） */
function areaField(areas,cur){
  if(!areas||areas.length<2)return '';
  const opts=areas.map(x=>[x.key,x.name]).concat([['both','すべてのエリア']]);
  cur=cur||'';   /* 新しい依頼は、どれにも印を付けない（えらび忘れで、ちがうエリアに載らないように） */
  return `<div class="fld"><span class="lbl">掲載するエリア<span class="req">必須</span></span><div class="chips">${opts.map(([k,n],i)=>`<label><input type="radio" name="area" value="${esc(k)}" ${k===cur?'checked':''} ${i===0?'required':''}>${esc(n)}</label>`).join('')}</div><div class="warnbox areahint" id="areaHint" hidden></div><p class="note">えらんだエリアのメンバーにお知らせします。「すべてのエリア」はどのエリアにも出ます。</p></div>`;
}
/* 住所（勤務地・所在地）から、そのエリアでも募集できることをすすめる。えらんだエリアに入っていれば出さない
 * addrOf() は今の住所（入力欄が空なら所在地） */
function bindAreaHint(form,areas,addrOf){
  const box=document.getElementById('areaHint');if(!box||!areas||areas.length<2)return;
  const draw=()=>{
    const a=String(addrOf()||'').replace(/\s/g,''),hit=areas.filter(x=>(x.cities||[]).some(c=>a.indexOf(c)>=0));
    const r=form.querySelector('input[name="area"]:checked'),v=r?r.value:'';
    const miss=v==='both'?[]:hit.filter(x=>x.key!==v);
    if(!miss.length){box.hidden=true;box.innerHTML='';return}
    const city=(miss[0].cities||[]).find(c=>a.indexOf(c)>=0)||'';
    box.innerHTML=`<b>${esc(city)}のお仕事は「${esc(miss.map(x=>x.name).join('・'))}」エリアでも募集できます</b>${v?'いまのえらび方だと、このエリアのメンバーには届きません。':'どのエリアに載せるか、えらんでください。'}<div class="areabtns">${miss.map(x=>`<button type="button" class="btn-sub" data-setarea="${esc(x.key)}">${esc(x.name)}にする</button>`).join('')}${v?`<button type="button" class="btn-sub" data-setarea="both">すべてのエリアにする</button>`:''}</div>`;
    box.hidden=false;
  };
  form.addEventListener('change',draw);form.addEventListener('input',e=>{if(e.target.name==='place'||e.target.name==='addr')draw()});
  form.addEventListener('click',e=>{const b=e.target.closest('[data-setarea]');if(!b)return;const r=form.querySelector(`input[name="area"][value="${b.dataset.setarea}"]`);if(r){r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}))}});
  draw();
}
function areaName(areas,k){if(k==='both')return 'すべてのエリア';const x=(areas||[]).find(a=>a.key===k);return x?x.name:''}
const OPT_TIMES = ['平日AM 9:00〜12:00','平日AM 9:00〜15:00','平日AM 9:00〜18:00','土日AM 9:00〜12:00','土日AM 9:00〜15:00','土日AM 9:00〜18:00','行事に合わせて調整したい','短時間ならいつでも可'];
const OPT_JOBS = ['スーパーなどのレジ','イベントや行事のサポート','子供関連（工作や見守り）','配膳、片付けなどの軽作業','チラシ配り、アンケート','配信のお仕事','塾の補助','トリマー・動物病院のケア','美容師スタイリスト','美容師アシスタント','保育士','保育補助スタッフ'];
const AD_TYPES = ['お店・サービスの紹介','クーポン','イベント・教室の告知'];
const AD_CATEGORIES = ['飲食','美容','習い事・教室','子育て','暮らし・医療','その他'];
const CHECK = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const app = document.getElementById('app');

function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function yen(n){return Number(n||0).toLocaleString('ja-JP')+'円'}

/* ---------- 通信：LIFFは GAS の doPost へ fetch、テスト用画面は google.script.run ---------- */
async function call(action,payload){
  if(TEST)return new Promise((ok,ng)=>google.script.run.withSuccessHandler(ok).withFailureHandler(ng).formApi(action,CFG.uid,payload||{}));
  const res=await fetch(CFG.gasUrl,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({app:APP,idToken:ID_TOKEN,action,payload:payload||{}})});
  const j=await res.json();
  if(!j.ok){if(j.code==='auth'){try{liff.logout()}catch(_){}liff.login({redirectUri:location.href})}throw new Error(j.error||'エラーが発生しました。時間をおいて開き直してください。')}
  return j.data;
}
function url(page,extra){
  const q=new URLSearchParams({page});Object.keys(extra||{}).forEach(k=>q.set(k,extra[k]));
  if(AREA&&APP==='user'&&!q.has('area'))q.set('area',AREA);
  if(TEST){q.set('uid',CFG.uid);return CFG.baseUrl+'?'+q.toString()}
  return location.pathname+'?'+q.toString();
}
/* 画面を移る（リンクを押したのと同じにする。読み込み中の表示も出る） */
function go(u){const a=document.createElement('a');a.href=u;document.body.appendChild(a);a.click();a.remove()}
function closeApp(){if(TEST)return toast('テスト用画面です（LINEでは閉じます）');try{liff.closeWindow()}catch(_){}}

/* ---------- 画面の部品 ---------- */
let tt;function toast(m){const t=document.getElementById('toast');t.textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),3000)}
const LOGOS=Object.assign({user:'../img/member_logo.png',client:'../img/partner_logo.jpg'},window.WOLLY_LOGOS||{});
const SURVEY_URL=CFG.surveyUrl||'https://mosa0131.my.canva.site/dahp5myj7vg';
function header(title){
  if(APP==='user')return `<header class="hero"><img class="logo" src="${esc(LOGOS.user)}" alt="Wolly spot"><b>${esc(title)}</b></header>`;
  return `<header class="bar pbar"><img class="plogo" src="${esc(LOGOS.client)}" alt="Wolly spot"><div><b>${esc(title)}</b><span>Wolly パートナー</span></div></header>`;
}
function shell(title,body){document.body.classList.remove('ask-page');document.title=title+'｜Wolly';app.innerHTML=header(title)+`<main class="liff">${body}</main>`;window.scrollTo(0,0)}
function loading(title){shell(title,'<div class="loading" role="status"><span class="spin" aria-hidden="true"></span>読み込み中…</div>')}
/* 送信中は画面全体を覆い、くるくると「送信しています」を出す（二重送信も防ぐ） */
function busy(on,text){
  let o=document.getElementById('busy');
  if(!on){if(o)o.remove();return}
  if(!o){o=document.createElement('div');o.id='busy';o.className='busy';o.setAttribute('role','status');o.setAttribute('aria-live','assertive');document.body.appendChild(o)}
  o.innerHTML=`<div class="busy-in"><span class="spin" aria-hidden="true"></span><b>${esc(text||'送信しています…')}</b><small>画面を閉じずに、そのままお待ちください</small></div>`;
}
function fail(title,e){shell(title,`<div class="ngbox">${esc(e&&e.message?e.message:e)}</div>`)}
function done(title,html,noBack){shell(title,`<div class="center"><div class="done-ic">${CHECK}</div>${html}${noBack?'':'<p><button class="btn-sub" type="button" onclick="closeApp()">LINEに戻る</button></p>'}</div>`)}
function chips(name,opts,sel,type){type=type||'checkbox';return `<div class="chips">${opts.map(o=>`<label><input type="${type}" name="${name}" value="${esc(o)}" ${(sel||[]).indexOf(o)>=0?'checked':''}>${esc(o)}</label>`).join('')}</div>`}
function link(u,t){return u?`<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`:t}
function ymd(d){return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)}
function age(b,on){if(!b)return null;const d=b.split('-').map(Number),n=on?on.split('-').map(Number):[new Date().getFullYear(),new Date().getMonth()+1,new Date().getDate()];let a=n[0]-d[0];if(n[1]<d[1]||(n[1]===d[1]&&n[2]<d[2]))a--;return a}
function toLocal(v){const m=String(v||'').match(/(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})/);return m?`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`:''}
function isNight(s,e){const m=t=>{const x=String(t||'').match(/(\d{1,2}):(\d{2})/);return x?+x[1]*60+ +x[2]:NaN};const a=m(s),b=m(e);if(isNaN(a)||isNaN(b))return false;return a<300||b>1320||b<=a}
/* ---------- 入力の不備：該当する項目を赤で示し、その位置までスクロールする ---------- */
function fieldLabel(f){const l=f.querySelector(':scope>label,:scope>.lbl');return l?l.textContent.replace(/必須/g,'').replace(/[（(][^）)]*[）)]/g,'').trim():''}
function clearErrors(form){form.querySelectorAll('.err').forEach(f=>f.classList.remove('err'));form.querySelectorAll('.errmsg,.formerr').forEach(x=>x.remove())}
function markError(box,msg){if(box.classList.contains('err'))return;box.classList.add('err');const p=document.createElement('p');p.className='errmsg';p.setAttribute('role','alert');p.textContent=msg;box.appendChild(p)}
function goTo(box){box.scrollIntoView({block:'center',behavior:'smooth'});const el=box.querySelector('input:not([type=hidden]),textarea,select');if(el)setTimeout(()=>{try{el.focus({preventScroll:true})}catch(_){}},300)}
/* 画面での確認（必須・形式・下限など）。不備があれば最初の項目を返す */
function checkForm(form){
  let first=null;
  Array.from(form.elements).forEach(el=>{
    if(!el.willValidate||el.checkValidity())return;
    const box=el.closest('.fld')||el.closest('.agree');if(!box||box.classList.contains('err'))return;
    const v=el.validity,lbl=box.classList.contains('agree')?'':fieldLabel(box);
    const msg=box.classList.contains('agree')?'同意が必要です（チェックを入れてください）。'
      :v.valueMissing?(el.type==='radio'||el.type==='checkbox'?lbl+'を選んでください。':lbl+'を入力してください。')
      :v.rangeUnderflow&&el.dataset.minmsg?el.dataset.minmsg
      :v.rangeUnderflow?lbl+'は'+(el.type==='date'||el.type==='datetime-local'?el.min.replace('T',' ')+'以降':el.min+'以上')+'にしてください。'
      :v.typeMismatch?lbl+'の形式を確認してください。':v.tooLong?lbl+'が長すぎます。':el.validationMessage;
    markError(box,msg);first=first||box;
  });
  return first;
}
/* サーバーからのエラー文を、文中に先に出てくる項目名の項目に付ける。どれにも当たらなければフォームの先頭に出す */
function showError(form,msg){
  let hit=null,at=1e9;
  if(/同意/.test(msg)){const r=form.querySelector('.agree input[required]');hit=r?r.closest('.agree'):form.querySelector('.agree')}
  if(!hit)form.querySelectorAll('.fld').forEach(f=>{const l=fieldLabel(f);if(!l)return;const i=msg.indexOf(l);if(i>=0&&i<at){at=i;hit=f}});
  if(hit){markError(hit,msg);goTo(hit);return}
  const top=document.createElement('div');top.className='ngbox formerr';top.setAttribute('role','alert');top.textContent=msg;form.prepend(top);goTo(top);
}
function bindSubmit(form,title,fn){
  form.noValidate=true;
  form.addEventListener('input',e=>{const b=e.target.closest('.err');if(b){b.classList.remove('err');const m=b.querySelector('.errmsg');if(m)m.remove()}});
  form.addEventListener('change',e=>{const b=e.target.closest('.err');if(b){b.classList.remove('err');const m=b.querySelector('.errmsg');if(m)m.remove()}});
  form.addEventListener('submit',async e=>{
    e.preventDefault();clearErrors(form);
    const bad=checkForm(form);
    if(bad){goTo(bad);toast('入力内容を確認してください（赤字の項目）');return}
    const btn=form.querySelector('[type=submit]'),label=btn.textContent;btn.disabled=true;btn.textContent='送信中…';
    busy(true,form.dataset.img?'画像と一緒に送信しています…':'送信しています…');
    try{await fn(new FormData(form))}
    catch(err){const m=err&&err.message?err.message:'エラーが発生しました';showError(form,m);toast('入力内容を確認してください');btn.disabled=false;btn.textContent=label}
    finally{busy(false)}
  });
}
/* ---------- カレンダー（月ごと）。複数の日を選ぶ・その日の予定を見るのに使う ----------
 * o.month 'yyyy-MM'、o.marks {'yyyy-MM-dd':{cls,txt}}、o.sel 選んだ日の Set、o.min/o.max 選べる範囲、o.only marks のある日だけ押せる、o.onTap(日付) */
const WD=['日','月','火','水','木','金','土'];
const CAL_IC='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
function mdw(k){const p=String(k||'').split('-').map(Number);if(p.length<3)return '';const d=new Date(p[0],p[1]-1,p[2]);return (p[1])+'/'+p[2]+'('+WD[d.getDay()]+')'}
function datesText(ks){ks=ks.slice().sort();return ks.length<=3?ks.map(mdw).join('・'):mdw(ks[0])+'〜'+mdw(ks[ks.length-1])+'のうち'+ks.length+'日'}
function addMonth(m,n){const p=m.split('-').map(Number),d=new Date(p[0],p[1]-1+n,1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
function calendar(box,o){
  const today=ymd(new Date());let m=o.month||today.slice(0,7);
  const draw=()=>{
    const p=m.split('-').map(Number),lead=new Date(p[0],p[1]-1,1).getDay(),days=new Date(p[0],p[1],0).getDate();
    let cells='';for(let i=0;i<lead;i++)cells+='<span class="cd empty" aria-hidden="true"></span>';
    for(let d=1;d<=days;d++){
      const k=m+'-'+String(d).padStart(2,'0'),wd=(lead+d-1)%7,mk=(o.marks||{})[k],on=o.sel&&o.sel.has(k);
      const dis=(o.min&&k<o.min)||(o.max&&k>o.max)||(o.only&&!mk);
      cells+=`<button type="button" class="cd${wd===0?' sun':wd===6?' sat':''}${on?' on':''}${mk?' '+mk.cls:''}${k===today?' today':''}" data-d="${k}" ${dis?'disabled':''} ${o.sel?`aria-pressed="${on?'true':'false'}"`:''} aria-label="${p[1]}月${d}日（${WD[wd]}）${mk&&mk.txt?' '+esc(mk.txt):''}"><b>${d}</b>${mk&&mk.txt?`<small>${esc(mk.txt)}</small>`:''}</button>`;
    }
    box.innerHTML=`<div class="cal"><div class="cal-h"><button type="button" class="cal-nav" data-nav="-1" aria-label="前の月">‹</button><b>${CAL_IC}${p[0]}年${p[1]}月</b><button type="button" class="cal-nav" data-nav="1" aria-label="次の月">›</button></div>
      <div class="cal-w" aria-hidden="true">${WD.map((w,i)=>`<span class="${i===0?'sun':i===6?'sat':''}">${w}</span>`).join('')}</div><div class="cal-g">${cells}</div></div>`;
  };
  box.addEventListener('click',e=>{
    const n=e.target.closest('[data-nav]');if(n){m=addMonth(m,+n.dataset.nav);draw();return}
    const c=e.target.closest('[data-d]');if(c&&!c.disabled&&o.onTap){o.onTap(c.dataset.d);draw()}
  });
  draw();
  return {redraw:draw,month:()=>m,days:()=>{const p=m.split('-').map(Number),n=new Date(p[0],p[1],0).getDate(),out=[];for(let d=1;d<=n;d++)out.push(m+'-'+String(d).padStart(2,'0'));return out}};
}
/* 応募締切の決め方（gas/Service.gs の DEADLINE_RULES と同じ） */
const DEADLINE_RULES=[['prev18','前日の18時'],['prev12','前日の12時'],['prev2d18','2日前の18時'],['before24h','勤務開始の24時間前'],['before5h','勤務開始の5時間前'],['before3h','勤務開始の3時間前'],['before2h','勤務開始の2時間前']];
function deadlineFor(date,start,rule){
  const x=String(start||'').match(/(\d{1,2}):(\d{2})/);if(!x)return '';
  const s=+x[1]*60+ +x[2],p=date.split('-').map(Number);
  const at=(back,min)=>{const d=new Date(p[0],p[1]-1,p[2]-back);while(min<0){min+=1440;d.setDate(d.getDate()-1)}return (d.getMonth()+1)+'/'+d.getDate()+'('+WD[d.getDay()]+') '+String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0')};
  return {prev18:at(1,1080),prev12:at(1,720),prev2d18:at(2,1080),before24h:at(1,s),before5h:at(0,s-300),before3h:at(0,s-180),before2h:at(0,s-120)}[rule]||'';
}

function statusBadge(s){const c={採用:'ok',就業済み:'ok',不採用:'ng',選考中:'warn',キャンセル:'',欠勤:'ng',中止:'ng',完了:'ok',掲載中:'ac',審査中:'warn',差し戻し:'ng',掲載準備中:'warn',募集終了:'',掲載終了:'',承認済み:'ok'}[s]||'';return `<span class="badge ${c}">${esc(s)}</span>`}
function jobBox(j){return `<div class="box jobbox">${j.thumb?`<img class="jthumb" src="${esc(j.thumb)}" alt="">`:''}<b>${esc(j.dateLabel)} ${esc(j.start)}〜${esc(j.end)}</b>${esc(j.title)}<br>時給 ${yen(j.wage)}${j.fare&&j.fare!=='なし'?'｜交通費 '+esc(j.fare):''}<br><span class="note">${esc(j.clientName)}｜${esc(j.place)}<br>応募締切 ${esc(j.deadline||'—')}｜求人番号 ${esc(j.id)}${j.license==='あり'?'<br>免許・資格が必要なお仕事です':''}</span>${j.belong?`<span class="note" style="display:block;margin-top:6px">持ち物・服装：${esc(j.belong)}</span>`:''}</div>`}

/* 画像をスマホの中で縮小して JPEG（base64）にする（長い辺 1280px まで） */
function loadImg(file){return new Promise((ok,ng)=>{const r=new FileReader();r.onerror=()=>ng(new Error('画像を読み込めませんでした。'));r.onload=()=>{const img=new Image();img.onerror=()=>ng(new Error('この画像は使えません（JPEGかPNGを選んでください）。'));img.onload=()=>ok(img);img.src=r.result};r.readAsDataURL(file)})}
function toJpeg(img,max,limit){const s=Math.min(1,max/Math.max(img.width,img.height));const cv=document.createElement('canvas');cv.width=Math.round(img.width*s);cv.height=Math.round(img.height*s);const g=cv.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height);g.drawImage(img,0,0,cv.width,cv.height);let q=0.8,d=cv.toDataURL('image/jpeg',q);while(d.length>limit&&q>0.3){q-=0.1;d=cv.toDataURL('image/jpeg',q)}return d}
/* 保存用（長い辺1280px）と、求人一覧用の小さい画像（長い辺360px）を作る */
async function shrink(file){const img=await loadImg(file);return {data:toJpeg(img,1280,1.6e6),thumb:toJpeg(img,360,40000)}}

/* 画像の欄（1枚）：選んだら縮小してプレビューを出し、set(縮小した画像の配列) を呼ぶ。
 * 選ぶたびに input を空にするので、何回でも選びなおせる（同じ input のままだと、スマホで2回目の change が来ないことがある）。「外す」で取り消し */
function bindImages(form,set){
  const inp=document.getElementById('images'),box=document.getElementById('thumbs'),pick=document.getElementById('imgPick'),del=document.getElementById('imgDel');
  const show=v=>{set(v);form.dataset.img=v.length?'1':'';box.innerHTML=v.map(s=>`<img src="${s.thumb}" alt="選んだ画像">`).join('');pick.textContent=v.length?'別の画像にえらびなおす':pick.dataset.label;del.hidden=!v.length};
  pick.dataset.label=pick.textContent;
  inp.addEventListener('change',async e=>{
    e.stopPropagation();
    const files=Array.from(inp.files||[]);inp.value='';
    if(!files.length)return;
    busy(true,'画像を準備しています…');
    try{show([await shrink(files[0])])}catch(err){toast(err.message)}finally{busy(false)}
  });
  del.addEventListener('click',()=>show([]));
}

/* ===================== メンバー ===================== */

/* ---------- U-00 マイページ登録 ---------- */
async function u00(){
  const T='マイページ登録';loading(T);
  let d;try{d=await call('getUser')}catch(e){return fail(T,e)}
  const minor=age(d.birth)!=null&&age(d.birth)<18;
  shell(T,`<form id="f">
  ${d.registered?`<div class="okbox">登録済みです（会員ID：${esc(d.memberId)}）。内容を変更できます。</div>`:''}
  <div class="fld"><label for="name">氏名<span class="req">必須</span></label><input id="name" name="name" value="${esc(d.name)}" autocomplete="name" required></div>
  <div class="fld"><label for="kana">ふりがな<span class="req">必須</span></label><input id="kana" name="kana" value="${esc(d.kana)}" required></div>
  <div class="fld"><label for="birth">生年月日<span class="req">必須</span></label><input id="birth" name="birth" type="date" value="${esc(d.birth)}" required></div>
  <div class="guardian" id="guardian" ${minor?'':'hidden'}><p class="note">18歳未満のため、保護者の情報と同意が必要です。</p>
    <div class="fld"><label for="gName">保護者の氏名<span class="req">必須</span></label><input id="gName" name="gName" value="${esc(d.gName)}"></div>
    <div class="fld"><label for="gTel">保護者の連絡先<span class="req">必須</span></label><input id="gTel" name="gTel" type="tel" value="${esc(d.gTel)}"></div>
    <label class="agree"><input type="checkbox" name="gAgree">保護者の同意を得たうえで登録します</label></div>
  <div class="fld"><span class="lbl">性別<span class="req">必須</span></span>${chips('sex',['女性','男性'],[d.sex],'radio')}</div>
  <div class="fld"><label for="addr">住所（市区町村まで）<span class="req">必須</span></label><input id="addr" name="addr" value="${esc(d.addr)}" required></div>
  <div class="fld"><label for="tel">電話番号<span class="req">必須</span></label><input id="tel" name="tel" type="tel" value="${esc(d.tel)}" required></div>
  <div class="fld"><label for="mail">メールアドレス<span class="req">必須</span></label><input id="mail" name="mail" type="email" value="${esc(d.mail)}" required></div>
  <div class="fld"><span class="lbl">活動できる曜日・時間帯<span class="req">必須</span></span>${chips('times',OPT_TIMES,d.times)}</div>
  <div class="fld"><span class="lbl">希望する仕事<span class="req">必須</span></span>${chips('jobs',OPT_JOBS,d.jobs)}</div>
  <div class="fld"><span class="lbl">お持ちの免許・資格（任意・写真は5枚まで）</span>
    ${(d.licenses||[]).length?`<div class="lic-now">${d.licenses.map((n,i)=>`<label class="agree"><input type="checkbox" name="licKeep" value="${i}" checked>${esc(n)}（登録済み。外すと削除）</label>`).join('')}</div>`:''}
    <div id="licNew" class="lic-new"></div>
    <label class="btn-sub filebtn" for="licFile">免許・資格の写真を追加</label><input id="licFile" type="file" accept="image/&#42;" multiple class="sr">
    <p class="note">保育士証・美容師免許などの写真です。運営だけが確認し、お仕事先には免許・資格の名前だけを伝えます。</p></div>
  <div class="fld"><span class="lbl">ZOOMでの説明（約15分）</span>${chips('zoomWish',['希望する','希望しない'],[d.zoomWish||'希望する'],'radio')}</div>
  <p class="note">入力した情報は運営のスプレッドシート（メンバー台帳）に保存されます。お仕事先へは、応募時に年代・性別・住所（市区町村）・ひとことを、採用が決まったときに会員ID・氏名・電話番号・住所・年齢を伝えます。</p>
  <label class="agree"><input type="checkbox" name="agree" required>${link(CFG.termsUrl,'利用規約')}・${link(CFG.privacyUrl,'プライバシーポリシー')}と、採用時に会員ID・氏名・電話番号・住所・年齢をお仕事先へ伝えることに同意します</label>
  <button class="btn-main" type="submit">${d.registered?'登録内容を更新する':'登録する'}</button></form>`);
  const f=document.getElementById('f');let lic=[];
  const drawLic=()=>{document.getElementById('licNew').innerHTML=lic.map((x,i)=>`<div class="lic-row"><img src="${x.thumb}" alt=""><div class="fld"><label for="licName${i}">免許・資格の名前<span class="req">必須</span></label><input id="licName${i}" data-lic="${i}" value="${esc(x.name)}" placeholder="例：保育士" maxlength="30"></div><button type="button" class="btn-sub" data-licdel="${i}">外す</button></div>`).join('')};
  f.addEventListener('input',e=>{if(e.target.dataset.lic!=null)lic[+e.target.dataset.lic].name=e.target.value});
  f.addEventListener('click',e=>{const b=e.target.closest('[data-licdel]');if(b){lic.splice(+b.dataset.licdel,1);drawLic()}});
  document.getElementById('licFile').addEventListener('change',async e=>{
    const files=Array.from(e.target.files||[]);e.target.value='';
    busy(true,'画像を準備しています…');
    try{const v=await Promise.all(files.map(shrink));lic=lic.concat(v.map(x=>({data:x.data,thumb:x.thumb,name:''})));drawLic()}catch(err){toast(err.message)}finally{busy(false)}
  });
  const fb=f.elements.namedItem('birth');fb.addEventListener('change',()=>{const a=age(fb.value);document.getElementById('guardian').hidden=!(a!=null&&a<18)});
  bindSubmit(f,T,async fd=>{
    if(!fd.get('sex'))throw new Error('性別を選んでください。');
    if(!fd.getAll('times').length)throw new Error('活動できる曜日・時間帯を選んでください。');
    if(!fd.getAll('jobs').length)throw new Error('希望する仕事を選んでください。');
    if(lic.some(x=>!String(x.name).trim()))throw new Error('免許・資格の名前を入力してください。');
    if(fd.getAll('licKeep').length+lic.length>5)throw new Error('免許・資格の写真は5枚までです。');
    const p={name:fd.get('name'),kana:fd.get('kana'),birth:fd.get('birth'),sex:fd.get('sex')||'',addr:fd.get('addr'),tel:fd.get('tel'),mail:fd.get('mail'),
      licenses:{keep:fd.getAll('licKeep'),add:lic.map(x=>({name:x.name,data:x.data}))},
      times:fd.getAll('times'),jobs:fd.getAll('jobs'),zoomWish:fd.get('zoomWish'),gName:fd.get('gName'),gTel:fd.get('gTel'),gAgree:fd.has('gAgree'),agree:fd.has('agree')};
    if(AREA)p.area=AREA;
    const r=await call('saveUser',p);
    done(T,`<b style="font-size:17px">${r.first?'登録が完了しました':'登録内容を更新しました'}</b><p>会員ID：${esc(r.memberId)}</p>
      <div class="survey"><p>Worklistをご覧いただき、希望するお仕事についてのアンケートにもご協力ください。</p><a class="btn-main linkbtn" href="${esc(url('survey'))}">アンケートに回答する</a></div>`,true);
  });
}

/* ---------- U-01 求人一覧（リッチメニュー「Wolly spot worklist」）
 * 上にカレンダー（お仕事のある日に件数）。希望の日をタップすると、その日のお仕事だけが出る。
 * 同じ内容で何日もある求人（まとめ依頼）は1枚のカードにまとめ、日にちを選んでエントリーする */
async function u01(){
  const T='求人一覧';loading(T);
  let l,mine=[];try{[l,mine]=await Promise.all([call('jobList',AREA?{area:AREA}:{}),call('myApps').catch(()=>[])])}catch(e){return fail(T,e)}
  if(!l.length)return shell(T,'<p class="note">いま募集中のお仕事はありません。新着はLINEでお知らせします。</p>');
  /* 自分が応募している求人（選考中・採用・就業済み）。カレンダーとカードに「応募済」を出す */
  const myJob={};(mine||[]).forEach(a=>{if(['選考中','採用','就業済み'].indexOf(a.status)>=0)myJob[a.jobId]=a});
  const groups=[],at={};
  l.forEach(j=>{const k=j.groupId||j.id;if(!(k in at)){at[k]=groups.length;groups.push({key:k,jobs:[]})}groups[at[k]].jobs.push(j)});
  const marks={};l.forEach(j=>{const m=marks[j.date]||(marks[j.date]={cls:'has',n:0});m.n++;m.txt=m.n+'件'});
  Object.keys(myJob).forEach(id=>{const a=myJob[id];if(!a.date)return;const m=marks[a.date]||(marks[a.date]={cls:'has',n:0});m.cls='has mine';m.txt=a.status==='選考中'?'応募済':a.status==='採用'?'採用':'済'});
  const pick=new Set(),focus=C.q.get('group')||'';
  shell(T,`<section class="card calcard"><h2 class="sec">${CAL_IC}お仕事のある日</h2>
    <p class="note">数字の下の「○件」がお仕事のある日です。希望の日をタップすると、その日のお仕事だけが出ます（いくつでも選べます）。</p>
    <div id="cal"></div>${Object.keys(myJob).length?'<p class="legend"><span class="lg has">○件＝お仕事のある日</span><span class="lg mine">✓ 応募済・採用＝あなたが応募した日</span></p>':''}<p class="datesum" id="pickSum" aria-live="polite"></p></section><div id="list"></div>`);
  const card=g=>{
    const j=g.jobs[0],many=g.jobs.length>1;
    const days=many?`<div class="fld"><span class="lbl">${CAL_IC}エントリーする日（いくつでも）</span><div class="chips daychips">${g.jobs.map(x=>`${myJob[x.id]?`<label class="applied"><input type="checkbox" disabled>${esc(mdw(x.date))} 応募済</label>`:`<label><input type="checkbox" name="d-${esc(g.key)}" value="${esc(x.id)}" ${pick.has(x.date)||(!pick.size&&focus===g.key)?'checked':''}>${esc(mdw(x.date))}</label>`}`).join('')}</div></div>`:'';
    return `<article class="card jobcard" id="g-${esc(g.key)}">${j.thumb?`<img class="jthumb" src="${esc(j.thumb)}" alt="">`:''}
    <b class="jdate">${esc(many?datesText(g.jobs.map(x=>x.date)):j.dateLabel)} ${esc(j.start)}〜${esc(j.end)}</b>
    <h2 class="jtitle">${esc(j.title)}</h2>
    ${(()=>{const n=g.jobs.filter(x=>myJob[x.id]).length;return n?`<p class="mybadge">✓ ${many?n+'日分 応募済':'応募済み（'+esc(myJob[j.id].status)+'）'}</p>`:''})()}
    <p class="note">${esc(j.clientName)}｜${esc(j.place)}</p>
    <p class="jpay">時給 ${yen(j.wage)}${j.fare&&j.fare!=='なし'?`<span class="note">交通費 ${esc(j.fare)}</span>`:''}</p>
    <p class="note">募集 ${esc(j.need)}名${many?'（各日）':''}｜応募締切 ${many?'日ごと（はじめの日は '+esc(j.deadline)+'）':esc(j.deadline)}${j.cond==='18歳以上'||j.night?'｜18歳以上':''}${j.license==='あり'?'｜免許・資格が必要':''}</p>
    ${j.belong?`<p class="note">持ち物・服装：${esc(j.belong)}</p>`:''}
    ${days}
    ${many?(g.jobs.every(x=>myJob[x.id])?'<p class="note">すべての日に応募済みです。</p>':`<button class="btn-main" type="button" data-entry="${esc(g.key)}">選んだ日でエントリーする</button>`):myJob[j.id]?`<a class="btn-sub linkbtn" href="${esc(url('u05'))}">応募状況を見る</a>`:`<a class="btn-main linkbtn" href="${esc(url('u03',{job:j.id}))}">エントリーする</a>`}</article>`;
  };
  const drawList=()=>{
    const show=pick.size?groups.filter(g=>g.jobs.some(x=>pick.has(x.date))):groups;
    const ks=Array.from(pick).sort();
    document.getElementById('pickSum').innerHTML=ks.length?`<b>選んだ日：${esc(ks.map(mdw).join('、'))}</b><button type="button" class="linkish" data-clear="1">すべての日を見る</button>`:'';
    document.getElementById('list').innerHTML=show.map(card).join('')||'<p class="note">選んだ日のお仕事はありません。</p>';
  };
  const first=focus&&groups[at[focus]]?groups[at[focus]].jobs[0].date:l[0].date;
  const cal=calendar(document.getElementById('cal'),{month:first.slice(0,7),marks,sel:pick,only:true,onTap:k=>{if(pick.has(k))pick.delete(k);else pick.add(k);drawList()}});
  app.addEventListener('click',e=>{
    if(e.target.closest('[data-clear]')){pick.clear();cal.redraw();drawList();return}
    const b=e.target.closest('[data-entry]');if(!b)return;
    const ids=Array.from(app.querySelectorAll(`input[name="d-${b.dataset.entry}"]:checked`)).map(x=>x.value);
    if(!ids.length){toast('エントリーする日にちを選んでください');return}
    go(url('u03',{jobs:ids.join(',')}));
  });
  drawList();
  if(focus&&document.getElementById('g-'+focus))document.getElementById('g-'+focus).scrollIntoView({block:'start'});
}

/* ---------- U-03 応募確認（?job=1件、または ?jobs=いくつかの日をまとめて） ---------- */
async function u03(){
  const T='応募確認';loading(T);
  const ids=(C.q.get('jobs')||C.q.get('job')||'').split(',').filter(Boolean);
  let d;try{d=await call('getJobs',{jobIds:ids})}catch(e){return fail(T,e)}
  const items=d.items,j=items[0].job,many=items.length>1;
  if(!many&&items[0].closed)return fail(T,new Error(items[0].closed));
  const head=many?`<div class="box jobbox">${j.thumb?`<img class="jthumb" src="${esc(j.thumb)}" alt="">`:''}<b>${esc(j.title)}</b>${esc(j.start)}〜${esc(j.end)}（休憩${esc(j.rest)}分）<br>時給 ${yen(j.wage)}${j.fare&&j.fare!=='なし'?'｜交通費 '+esc(j.fare):''}<br><span class="note">${esc(j.clientName)}｜${esc(j.place)}${j.license==='あり'?'<br>免許・資格が必要なお仕事です':''}</span>${j.belong?`<span class="note" style="display:block;margin-top:6px">持ち物・服装：${esc(j.belong)}</span>`:''}</div>`:jobBox(j);
  if(!d.registered){return shell(T,`${head}<div class="warnbox">応募の前に、マイページ登録をお願いします（1回だけ）。</div><a class="btn-sub" href="${esc(url('u00'))}">マイページ登録へ</a>`)}
  const why=it=>it.closed||(it.check&&!it.check.ok?it.check.msg:'')||(it.dup?'応募済みです':'');
  const okN=items.filter(it=>!why(it)).length;
  const dayList=many?`<div class="fld"><span class="lbl">${CAL_IC}応募する日<span class="req">必須</span></span><div class="daylist">${items.map(it=>{const w=why(it);return `<label class="dayrow${w?' off':''}"><input type="checkbox" name="job" value="${esc(it.id)}" ${w?'disabled':'checked'}><b>${esc(it.job.dateLabel)}</b><small>${w?`<span class="ng-t">${esc(w)}</span>`:'締切 '+esc(it.job.deadline)}</small></label>`}).join('')}</div><p class="note">行けない日はチェックを外してください。採否は日ごとにお知らせします。</p></div>`
    :`<div class="${items[0].check.ok?'okbox':'ngbox'}">${esc(items[0].check.msg)}</div>${items[0].dup?'<div class="warnbox">この求人にはすでに応募済みです。</div>':''}`;
  shell(T,`<form id="f">${head}
  ${j.night?'<p class="note">22時〜翌5時を含むお仕事です（18歳未満の方は応募できません）。</p>':''}
  <div class="fld"><span class="lbl">応募者（登録情報）</span><div class="box">氏名：${esc(d.user.name)}<br>住所：${esc(d.user.addr)}<br>電話：登録済み</div><a href="${esc(url('u00'))}" class="note">登録内容を変更する</a></div>
  ${dayList}
  <div class="fld"><label for="comment">お仕事先へのひとこと（任意）</label><textarea id="comment" name="comment" maxlength="200" placeholder="例：飲食店でのアルバイト経験があります"></textarea></div>
  <p class="note">応募の時点でお仕事先に伝わるのは、年代・性別・住所（市区町村）・ひとことです。会員ID・氏名・電話番号・住所・年齢は、採用が決まったときに伝わります。メールアドレスは伝わりません。給与は勤務日の翌月5日にWollyからお支払いします。</p>
  <label class="agree"><input type="checkbox" name="agree" required>採用時に会員ID・氏名・電話番号・住所・年齢をお仕事先へ伝えることに同意します</label>
  <button class="btn-main" type="submit" ${okN?'':'disabled'}>${many?'選んだ日でエントリーする':'エントリーする'}</button></form>`);
  bindSubmit(document.getElementById('f'),T,async fd=>{
    const pick=many?fd.getAll('job'):[items[0].id];
    if(!pick.length)throw new Error('応募する日を選んでください。');
    const r=await call('applyMany',{jobIds:pick,comment:fd.get('comment')});
    const js=r.apps.map(x=>x.job);
    done('応募完了',`<b style="font-size:17px">応募を受け付けました${js.length>1?'（'+js.length+'日）':''}</b><p class="note">結果はLINEでお知らせします。</p><div class="box" style="text-align:left">${esc(js[0].title)}<br>${esc(js[0].clientName)}｜${esc(js[0].place)}<br>${js.map(x=>`${esc(x.dateLabel)} ${esc(x.start)}〜${esc(x.end)}（求人番号 ${esc(x.id)}）`).join('<br>')}</div>${r.skipped.length?`<div class="warnbox" style="text-align:left">応募できなかった日：<br>${r.skipped.map(x=>esc(x.msg)).join('<br>')}</div>`:''}<p><a class="btn-sub" href="${esc(url('u05'))}">応募状況・出退勤を見る</a></p>`);
  });
}

/* ---------- U-05 応募状況・出退勤（U-06 も同じ画面）
 * 上に今日のお仕事と大きな出退勤ボタン、まんなかに予定のカレンダー（勤務・選考中・出退勤の記録）、下に応募の一覧 ---------- */
const CAL_STATE={採用:['work','勤務'],就業済み:['done','済'],選考中:['wait','選考中']};
async function u05(){
  const T='応募状況・出退勤';loading(T);
  let l,shifts;try{[l,shifts]=await Promise.all([call('myApps'),call('myShifts')])}catch(e){return fail(T,e)}
  const hm=v=>String(v||'').slice(-5);
  const today=shifts.length?'<h2 class="sec">今日のお仕事</h2>'+shifts.map(a=>`<section class="card shift"><b class="jdate">${esc(a.dateLabel)} ${esc(a.start)}〜${esc(a.end)}</b><h3 class="jtitle">${esc(a.title)}</h3><p class="note">${esc(a.clientName)}｜${esc(a.place||'')}</p>
    <div class="punch"><div><span>出勤</span><b>${a.checkin?esc(hm(a.checkin)):'—'}</b></div><div><span>退勤</span><b>${a.checkout?esc(hm(a.checkout)):'—'}</b></div></div>
    <button class="punch-btn in" type="button" data-app="${esc(a.id)}" data-kind="in" ${a.checkin?'disabled':''}><span class="pb-en">CHECK-IN</span>チェックイン（出勤）</button>
    <button class="punch-btn out" type="button" data-app="${esc(a.id)}" data-kind="out" ${!a.checkin||a.checkout?'disabled':''}><span class="pb-en">CHECK-OUT</span>チェックアウト（退勤）</button>
    ${a.checkout?'<p class="okbox">今日の記録は完了しています。お疲れさまでした。</p>':a.checkin?'<p class="note">お仕事が終わったら、チェックアウトを押してください。</p>':'<p class="note">お仕事を始めるときに、チェックインを押してください。</p>'}</section>`).join('')
    :'<div class="box today-none">今日の勤務予定はありません。<span class="note">採用が決まったお仕事の当日に、ここに出勤・退勤のボタンが出ます。</span></div>';
  /* 予定のカレンダー：採用＝勤務、出退勤を記録した日＝済（出勤だけなら出勤中）、選考中 */
  const marks={},rank={in:4,work:3,done:2,wait:1};   // 同じ日に何件かあれば、まだ終わっていないほうを出す
  l.forEach(a=>{
    if(!a.date)return;
    let st=CAL_STATE[a.status];if(!st)return;
    if(a.checkout)st=['done','済'];else if(a.checkin)st=['in','出勤中'];
    const m=marks[a.date];if(!m||rank[st[0]]>rank[m.cls])marks[a.date]={cls:st[0],txt:st[1]};
  });
  const ks=Object.keys(marks).sort(),now=ymd(new Date());
  const firstM=(ks.find(k=>k>=now)||ks[ks.length-1]||now).slice(0,7);
  const row=a=>`<div class="row"><div><b>${esc(a.dateLabel)} ${esc(a.title)}</b><small>${esc(a.clientName)}｜${esc(a.place)}<br>${esc(a.start||'')}${a.start?'〜':''}${esc(a.end||'')}｜${esc(a.jobId)}${a.checkin?'｜出勤 '+esc(hm(a.checkin)):''}${a.checkout?'｜退勤 '+esc(hm(a.checkout)):''}</small></div>${statusBadge(a.status)}</div>`;
  const list=l.length?l.map(row).join(''):'<p class="note">まだ応募はありません。</p>';
  shell(T,today+`<section class="card calcard"><h2 class="sec">${CAL_IC}わたしの予定</h2><div id="cal"></div>
    <p class="legend"><span class="lg work">勤務</span><span class="lg in">出勤中</span><span class="lg done">済（出退勤の記録あり）</span><span class="lg wait">選考中</span></p>
    <div id="dayInfo" aria-live="polite"><p class="note">日にちをタップすると、その日のお仕事と出退勤の時刻が出ます。</p></div></section>`
    +'<h2 class="sec">応募したお仕事</h2>'+list+'<p class="note">押した時刻がそのまま記録されます。押し忘れ・遅刻・キャンセル・欠勤は、Wollyのトークで連絡してください。</p>');
  const sel=new Set();
  calendar(document.getElementById('cal'),{month:firstM,marks,sel,only:true,onTap:k=>{sel.clear();sel.add(k);
    const xs=l.filter(a=>a.date===k&&CAL_STATE[a.status]);
    document.getElementById('dayInfo').innerHTML=`<h3 class="sub">${esc(mdw(k))}のお仕事</h3>`+xs.map(row).join('')+(k===now&&shifts.length?'<p class="note">出勤・退勤は、いちばん上のボタンで記録します。</p>':'');
  }});
  app.querySelectorAll('[data-app]').forEach(b=>b.addEventListener('click',async()=>{
    if(b.dataset.kind==='out'&&!confirm('チェックアウト（退勤）を記録しますか？'))return;
    b.disabled=true;busy(true,'記録しています…');
    try{const r=await call('checkin',{appId:b.dataset.app});toast(r.message);await u05()}catch(e){toast(e.message);b.disabled=false}finally{busy(false)}}));
}

/* ===================== パートナー ===================== */

const TYPE_NAME={job:'求人',ad:'広告'};

/* 依頼の画面を、登録前・承認前に開いたときの案内（未登録なら登録へのボタン、承認待ちなら今の状態） */
function notReady(d,what,type){
  if(!d.registered)return `<div class="warnbox"><b>${what}には、パートナー登録が必要です</b>はじめに会社・お店の情報を登録してください（約3分）。運営が確認して承認すると、ご依頼いただけるようになります。</div>
    <a class="btn-main linkbtn" href="${esc(url('c01',type?{type}:{}))}">パートナー登録へ進む</a>`;
  return `<div class="warnbox"><b>ただいま登録内容を確認しています（状態：${esc(d.status)}）</b>${d.zoomWish==='希望する'?'ZOOM面談のあと、':''}運営が承認すると、メニューが切り替わり、ご依頼いただけるようになります。承認のお知らせはこのトークに届きます。</div>
    <a class="btn-sub" href="${esc(url('c01'))}">登録内容を見る</a>`;
}

/* ---------- C-01 パートナー登録（求人／広告を選んでから入力） ---------- */
async function c01(){
  const T='パートナー登録';loading(T);
  let d;try{d=await call('getClient')}catch(e){return fail(T,e)}
  const type=TYPE_NAME[C.q.get('type')]||'';
  const has=t=>d.registered&&d.types.indexOf(t)>=0;
  if(!type||has(type)){
    if(!d.registered)return shell(T,`<p class="note">ご利用の目的を選んでください。あとからもう一方を追加することもできます。</p>
      <a class="choice" href="${esc(url('c01',{type:'job'}))}"><b>求人で登録</b><span>お仕事の募集を依頼する</span></a>
      <a class="choice" href="${esc(url('c01',{type:'ad'}))}"><b>広告で登録</b><span>街ナビ・クーポンにお店やイベントを載せる</span></a>`);
    const other=['求人','広告'].filter(t=>!has(t));
    return shell(T,`<div class="okbox">パートナー登録済みです（${esc(d.types.join('・'))}／状態：${esc(d.status)}）。</div><div class="box"><b>${esc(d.name)}</b>${esc(d.person)}｜${esc(d.contact)}<br>${esc(d.addr)}</div>
      ${d.status==='承認済み'?'<p class="note">メニューの「依頼する」からご依頼いただけます。</p>':`<p class="note">${d.zoomWish==='希望する'?'ZOOM面談のあと、':''}運営が承認するとメニューが切り替わります。</p>`}
      ${other.map(t=>`<a class="choice" href="${esc(url('c01',{type:t==='求人'?'job':'ad'}))}"><b>${t}でも利用する</b><span>${t==='求人'?'お仕事の募集を依頼する':'街ナビ・クーポンにお店やイベントを載せる'}</span></a>`).join('')}`);
  }
  const ad=type==='広告';
  const adFields=`<div class="fld"><label for="industry">業種（例：美容室・飲食店・学習塾）<span class="req">必須</span></label><input id="industry" name="industry" value="${esc(d.industry||'')}" required></div>
  <div class="fld"><label for="url">お店のURL・SNS（任意）</label><input id="url" name="url" type="url" value="${esc(d.url||'')}" placeholder="https://"></div>`;
  const agree=`<label class="agree"><input type="checkbox" name="agree" required>${link(CFG.termsUrl,'利用規約')}に同意します</label>`;
  if(d.registered){
    shell(T,`<form id="f"><div class="box"><b>${esc(d.name)}</b>${esc(d.person)}｜${esc(d.addr)}</div><p class="note">${type}でのご利用を追加します。</p>${ad?adFields:''}${agree}<button class="btn-main" type="submit">${type}でのご利用を追加する</button></form>`);
  }else{
    shell(T+'（'+type+'）',`<form id="f">
    <div class="fld"><label for="name">会社名・店舗名<span class="req">必須</span></label><input id="name" name="name" required></div>
    <div class="fld"><label for="person">担当者名<span class="req">必須</span></label><input id="person" name="person" required></div>
    <div class="fld"><label for="contact">連絡先（メールまたは電話）<span class="req">必須</span></label><input id="contact" name="contact" required></div>
    <div class="fld"><label for="addr">所在地<span class="req">必須</span></label><input id="addr" name="addr" required></div>
    ${ad?adFields:''}
    <div class="fld"><span class="lbl">ご希望の時期</span>${chips('when',['いつでも大丈夫（すぐにでも）','少し先で調整したい'],['いつでも大丈夫（すぐにでも）'],'radio')}</div>
    <div class="fld"><span class="lbl">ZOOMでの面談</span>${chips('zoomWish',['希望する','希望しない'],['希望する'],'radio')}<p class="note">${ad?'掲載内容やお店の雰囲気':'業務内容や現場の雰囲気'}を、事前にオンラインでうかがいます。</p></div>
    <div class="fld"><label for="note">特記事項（任意）</label><textarea id="note" name="note"></textarea></div>
    ${agree}<button class="btn-main" type="submit">登録を申請する</button></form>`);
  }
  bindSubmit(document.getElementById('f'),T,async fd=>{
    const p={type};['name','person','contact','addr','industry','url','when','zoomWish','note'].forEach(k=>p[k]=fd.get(k));p.agree=fd.has('agree');
    const r=await call('saveClient',p);
    done(T,r.added?`<b style="font-size:17px">${type}でのご利用を追加しました</b>`:`<b style="font-size:17px">登録を申請しました</b><p class="note">${p.zoomWish==='希望する'?'担当者からZOOM面談の日程をご連絡します。':'内容を確認のうえ、承認のご連絡をします。'}</p>`);
  });
}

/* ---------- C-02 依頼する（求人／広告を選ぶ）→ 求人依頼フォーム ---------- */
async function c02(){
  const T='求人依頼';loading(T);
  let d;try{d=await call('getClient')}catch(e){return fail(T,e)}
  if(!d.registered||d.status!=='承認済み')return shell('依頼する',notReady(d,'ご依頼'));
  const job=d.types.indexOf('求人')>=0,ad=d.types.indexOf('広告')>=0;
  if(!job)return c07();
  if(ad&&C.q.get('type')!=='job')return shell('依頼する',`<p class="note">依頼の種類を選んでください。</p>
    <a class="choice" href="${esc(url('c02',{type:'job'}))}"><b>求人を依頼</b><span>お仕事の募集</span></a>
    <a class="choice" href="${esc(url('c07'))}"><b>広告を依頼</b><span>街ナビ・クーポンへの掲載</span></a>`);
  const editId=C.q.get('edit');let j={};
  if(editId){try{j=await call('myJob',{jobId:editId})}catch(e){return fail(T,e)}}
  const tm=new Date();tm.setDate(tm.getDate()+1);
  const fareOn=j.fare&&j.fare!=='なし',fareNum=(String(j.fare||'').match(/([\d,]+)円/)||[])[1];
  shell(editId?'求人依頼の修正':T,`<form id="f">
  ${editId?`<div class="warnbox"><b>運営からの確認事項</b>${esc(j.reason)}</div>`:''}
  ${areaField(d.areas,j.area)}
  <div class="fld"><label for="title">職種・仕事内容<span class="req">必須</span></label><input id="title" name="title" value="${esc(j.title)}" required></div>
  ${editId?`<div class="fld"><label for="date">勤務日<span class="req">必須</span></label><input id="date" name="date" type="date" min="${ymd(tm)}" value="${esc(j.date)}" required></div>`
  :`<div class="fld" id="datesFld"><span class="lbl">勤務日（いくつでも選べます）<span class="req">必須</span></span>
    <p class="note">カレンダーの日にちをタップして選びます。もう一度タップすると外れます。</p>
    <div id="cal"></div>
    <div class="calquick"><button type="button" class="btn-sub" data-q="wd">この月の平日をぜんぶ</button><button type="button" class="btn-sub" data-q="we">この月の土日をぜんぶ</button><button type="button" class="btn-sub" data-q="clr">選んだ日を外す</button></div>
    <p class="datesum" id="datesSum" aria-live="polite"></p></div>`}
  <div class="grid3"><div class="fld"><label for="start">開始<span class="req">必須</span></label><input id="start" name="start" type="time" value="${esc(j.start||'10:00')}" required></div>
  <div class="fld"><label for="end">終了<span class="req">必須</span></label><input id="end" name="end" type="time" value="${esc(j.end||'15:00')}" required></div>
  <div class="fld"><label for="rest">休憩（分）<span class="req">必須</span></label><input id="rest" name="rest" type="number" inputmode="numeric" min="0" step="1" value="${esc(j.rest!=null?j.rest:60)}" required></div></div>
  <p class="note">休憩がない場合は 0 を入れてください。</p>
  <p class="note" id="night" hidden>22時〜翌5時を含むため、18歳未満の方は応募できなくなります。</p>
  <div class="fld"><label for="wage">時給（円）<span class="req">必須</span></label><input id="wage" name="wage" type="number" inputmode="numeric" min="${esc(d.minWage||1)}" value="${esc(j.wage||d.minWage||'')}" data-minmsg="時給は最低賃金（${esc(Number(d.minWage||0).toLocaleString('ja-JP'))}円）以上にしてください。" required><p class="note">最低賃金（${esc(Number(d.minWage||0).toLocaleString('ja-JP'))}円）以上で入力します。</p></div>
  <div class="fld"><label for="need">募集人数（1日あたり）<span class="req">必須</span></label><input id="need" name="need" type="number" inputmode="numeric" min="1" value="${esc(j.need)}" required><p class="note">${editId?'この日に来てほしい人数を入れてください。':'1日に来てほしい人数を入れてください。何日か選んだときも、各日の人数です（合計ではありません）。'}</p></div>
  ${editId?`<div class="fld"><label for="deadline">応募締切<span class="req">必須</span></label><input id="deadline" name="deadline" type="datetime-local" value="${esc(toLocal(j.deadline))}" required><p class="note">勤務開始の2時間前までの日時にしてください。</p></div>`
  :`<div class="fld"><label for="deadlineRule">応募締切（日ごとに自動で決まります）<span class="req">必須</span></label><select id="deadlineRule" name="deadlineRule">${DEADLINE_RULES.map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select><p class="note" id="dlEx">勤務開始の2時間前より前にしてください。</p></div>`}
  <div class="fld"><label for="place">勤務地（空欄なら所在地）</label><input id="place" name="place" value="${esc(j.place)}" placeholder="${esc(d.addr)}"></div>
  <div class="fld"><span class="lbl">応募条件</span>${chips('cond',['条件なし','18歳以上'],[j.cond||'条件なし'],'radio')}</div>
  <div class="fld"><span class="lbl">免許・資格が必要なお仕事<span class="req">必須</span></span>${chips('license',['なし','あり'],[j.license||'なし'],'radio')}<p class="note">例：保育士・美容師・調理師など。「あり」の求人は手数料が25%、「なし」は15%です。</p></div>
  <div class="fld"><span class="lbl">交通費</span>${chips('fareKind',['なし','あり'],[fareOn?'あり':'なし'],'radio')}<div id="fareBox" ${fareOn?'':'hidden'}><label class="sr" for="fareAmount">交通費の上限（円）</label><input id="fareAmount" name="fareAmount" type="number" min="0" placeholder="上限の金額（円）" value="${esc(fareNum?fareNum.replace(/,/g,''):'')}"></div></div>
  <div class="fld"><label for="belong">持ち物・服装・注意事項</label><textarea id="belong" name="belong">${esc(j.belong)}</textarea></div>
  <div class="fld"><span class="lbl">画像（1枚・任意）</span>
    <p class="note">${editId&&j.imageCount?`画像が付いています。えらびなおすと置き換わります。`:'職場の写真など。求人一覧で、求人の右上に表示されます。自動で小さくしてから送ります。'}</p>
    <div class="thumbs" id="thumbs"></div>
    <div class="imgbtns"><label class="btn-sub filebtn" for="images" id="imgPick">画像をえらぶ</label><button type="button" class="btn-sub" id="imgDel" hidden>外す</button></div>
    <input id="images" type="file" accept="image/&#42;" class="sr"></div>
  <div class="fld"><label for="remarks">備考（任意）</label><textarea id="remarks" name="remarks">${esc(j.remarks)}</textarea></div>
  <button class="btn-main" type="submit">内容を確認する</button></form>`);
  const f=document.getElementById('f');let imgs=[];
  bindImages(f,v=>{imgs=v});
  bindAreaHint(f,d.areas,()=>f.elements.namedItem('place').value||d.addr);
  /* 勤務日のカレンダー（新しい依頼のとき） */
  const sel=new Set(),MAXD=31,minD=ymd(tm);
  const sumUp=()=>{
    const ks=Array.from(sel).sort(),s=document.getElementById('datesSum'),ex=document.getElementById('dlEx');if(!s)return;
    s.innerHTML=ks.length?`<b>${CAL_IC}選んだ日：${ks.length}日</b><span>${esc(ks.map(mdw).join('、'))}</span>`:'<span class="note">まだ選んでいません。</span>';
    const r=f.elements.namedItem('deadlineRule').value,st=f.elements.namedItem('start').value;
    ex.textContent=ks.length?`例：${mdw(ks[0])}の締切は ${deadlineFor(ks[0],st,r)}（日ごとに同じ決め方です）`:'勤務日を選ぶと、締切の例が出ます。';
  };
  let cal=null;
  if(!editId){
    cal=calendar(document.getElementById('cal'),{month:minD.slice(0,7),sel,min:minD,onTap:k=>{if(sel.has(k))sel.delete(k);else if(sel.size>=MAXD)toast('勤務日は1回の依頼で'+MAXD+'日までです');else sel.add(k);sumUp();const b=document.getElementById('datesFld');b.classList.remove('err');const m=b.querySelector('.errmsg');if(m)m.remove()}});
    f.addEventListener('click',e=>{const q=e.target.closest('[data-q]');if(!q)return;
      if(q.dataset.q==='clr')sel.clear();
      else cal.days().forEach(k=>{if(k<minD||sel.size>=MAXD)return;const w=new Date(k.split('-')[0],k.split('-')[1]-1,k.split('-')[2]).getDay(),we=w===0||w===6;if((q.dataset.q==='we')===we)sel.add(k)});
      cal.redraw();sumUp()});
    f.addEventListener('change',e=>{if(e.target.name==='deadlineRule'||e.target.name==='start')sumUp()});
    sumUp();
  }
  const nightChk=()=>{document.getElementById('night').hidden=!isNight(f.elements.namedItem('start').value,f.elements.namedItem('end').value)};
  f.elements.namedItem('start').addEventListener('change',nightChk);f.elements.namedItem('end').addEventListener('change',nightChk);nightChk();
  f.addEventListener('change',e=>{if(e.target.name==='fareKind')document.getElementById('fareBox').hidden=e.target.value!=='あり'});
  bindSubmit(f,T,async fd=>{
    const p={jobId:editId||''};['title','start','end','rest','wage','need','place','cond','license','fareKind','fareAmount','belong','remarks'].forEach(k=>p[k]=fd.get(k));
    if(fd.get('area'))p.area=fd.get('area');
    if(editId){p.date=fd.get('date');p.deadline=fd.get('deadline')}
    else{if(!sel.size)throw new Error('勤務日を選んでください（カレンダーの日にちをタップ）。');p.dates=Array.from(sel).sort();p.deadlineRule=fd.get('deadlineRule')}
    p.images=imgs;
    if(!await confirmJob(f,p,{editId,j,d,imgs}))return;
    let r;try{r=await call('requestJob',p)}catch(err){backToForm(f);throw err}
    const ids=r.ids||[r.id];
    done(T,`<b style="font-size:17px">${editId?'修正した依頼を送信しました':'依頼を送信しました'}</b><p>求人番号 ${esc(ids.length>1?ids[0]+'〜'+ids[ids.length-1]+'（'+ids.length+'日分）':ids[0])}</p>${ids.length>1?`<p class="note">${esc(datesText(p.dates))}</p>`:''}<p class="note">内容を確認のうえ、掲載のご連絡をします。</p><p><a class="btn-sub" href="${esc(url('c03'))}">依頼状況を見る</a></p>`);
  });
}

/* 求人依頼の確認画面：入力した内容を見せて「この内容で送る」→ true、「もどって直す」→ false（入力画面にもどる） */
function backToForm(f){const c=document.getElementById('cfm');if(c)c.remove();f.hidden=false}
function confirmJob(f,p,o){
  return new Promise(ok=>{
    busy(false);
    const row=(k,v)=>v?`<div class="cfm-row"><dt>${esc(k)}</dt><dd>${v}</dd></div>`:'';
    const many=!o.editId&&p.dates.length>1;
    const dl=DEADLINE_RULES.find(x=>x[0]===p.deadlineRule);
    const img=o.imgs.length?`<img class="cfm-img" src="${o.imgs[0].thumb}" alt="えらんだ画像">`:esc(o.editId&&o.j.imageCount?'今の画像のまま':'なし');
    const box=document.createElement('div');box.id='cfm';box.className='cfm';
    box.innerHTML=`<p class="warnbox"><b>まだ送っていません。</b>内容を確かめて、下の「この内容で送る」を押してください。</p>
    <dl class="cfm-list">
    ${p.area?row('掲載エリア',esc(areaName(o.d.areas,p.area))):''}
    ${row('職種・仕事内容',esc(p.title))}
    ${row('勤務日',o.editId?esc(mdw(p.date)):`${CAL_IC}<b>${p.dates.length}日</b><br>${esc(p.dates.map(mdw).join('、'))}`)}
    ${row('時間',esc(p.start+'〜'+p.end+'（休憩'+p.rest+'分）'))}
    ${row('時給',esc(yen(p.wage)))}
    ${row('募集人数',`<b>${many?'各日 ':''}${esc(p.need)}名</b>`+(many?`<br><span class="note">${p.dates.length}日で のべ${esc(String(p.need*p.dates.length))}名</span>`:''))}
    ${row('応募締切',esc(o.editId?String(p.deadline).replace('T',' '):(dl?dl[1]:'')+(p.dates.length?'（例：'+mdw(p.dates[0])+'は '+deadlineFor(p.dates[0],p.start,p.deadlineRule)+'）':'')))}
    ${row('勤務地',esc(p.place||o.d.addr||''))}
    ${row('応募条件',esc(p.cond))}
    ${row('免許・資格',esc(p.license==='あり'?'必要（手数料25%）':'いらない（手数料15%）'))}
    ${row('交通費',esc(p.fareKind==='あり'?(p.fareAmount?'あり（上限'+yen(p.fareAmount)+'）':'あり'):'なし'))}
    ${row('持ち物・服装',esc(p.belong))}
    ${row('画像',img)}
    ${row('備考',esc(p.remarks))}
    </dl>
    <button type="button" class="btn-main" data-cfm="send">${o.editId?'この内容で再送信する':'この内容で送る'}</button>
    <button type="button" class="btn-sub" data-cfm="back">もどって直す</button>`;
    f.before(box);f.hidden=true;window.scrollTo(0,0);
    box.addEventListener('click',e=>{const b=e.target.closest('[data-cfm]');if(!b)return;
      if(b.dataset.cfm==='back'){backToForm(f);const sb=f.querySelector('[type=submit]');sb.disabled=false;sb.textContent='内容を確認する';ok(false)}
      else{box.querySelectorAll('button').forEach(x=>x.disabled=true);b.textContent='送信中…';busy(true,o.imgs.length?'画像と一緒に送信しています…':'送信しています…');ok(true)}});
  });
}

/* ---------- C-07 広告依頼（掲載先：街ナビ・クーポン） ---------- */
async function c07(){
  const T='広告依頼';loading(T);
  let d;try{d=await call('getClient')}catch(e){return fail(T,e)}
  if(!d.registered||d.status!=='承認済み')return shell(T,notReady(d,'広告のご依頼','ad'));
  if(d.types.indexOf('広告')<0)return shell(T,`<div class="warnbox">広告のご依頼は、広告でのご利用を追加するとお使いいただけます。</div><a class="btn-main linkbtn" href="${esc(url('c01',{type:'ad'}))}">広告でも利用する</a>`);
  const editId=C.q.get('edit');let a={};
  if(editId){try{a=await call('myAd',{adId:editId})}catch(e){return fail(T,e)}}
  const today=ymd(new Date()),kind=a.adType||AD_TYPES[0];
  shell(editId?'広告依頼の修正':T,`<form id="f">
  ${editId?`<div class="warnbox"><b>運営からの確認事項</b>${esc(a.reason)}</div>`:''}
  <p class="note">メンバー向けの「街ナビ・クーポン」ページに掲載します。運営が内容を確認してからの掲載です。</p>
  ${areaField(d.areas,a.area)}
  <div class="fld"><span class="lbl">掲載の種類<span class="req">必須</span></span>${chips('adType',AD_TYPES,[kind],'radio')}</div>
  <div class="fld"><span class="lbl">カテゴリ<span class="req">必須</span></span>${chips('category',AD_CATEGORIES,[a.category||''],'radio')}</div>
  <div class="fld"><label for="title">掲載タイトル（30字まで）<span class="req">必須</span></label><input id="title" name="title" maxlength="30" value="${esc(a.title)}" required></div>
  <div class="fld"><label for="body">紹介文（400字まで）<span class="req">必須</span></label><textarea id="body" name="body" maxlength="400" required>${esc(a.body)}</textarea></div>
  <div class="fld"><label for="addr">店舗の住所</label><input id="addr" name="addr" value="${esc(a.addr||d.addr)}"></div>
  <div class="fld"><label for="hours">営業時間・定休日（任意）</label><input id="hours" name="hours" value="${esc(a.hours)}"></div>
  <div class="fld"><label for="contact">掲載する連絡先（任意）</label><input id="contact" name="contact" value="${esc(a.contact)}" placeholder="電話番号・URL・Instagramなど（メンバーに見えます）"></div>
  <div class="sub-box" id="couponBox" ${kind==='クーポン'?'':'hidden'}>
    <div class="fld"><label for="coupon">クーポンの内容<span class="req">必須</span></label><input id="coupon" name="coupon" value="${esc(a.coupon)}" placeholder="例：初回カット20％オフ"></div>
    <div class="fld"><label for="couponTerms">利用条件（任意）</label><input id="couponTerms" name="couponTerms" value="${esc(a.couponTerms)}" placeholder="例：「Wollyを見た」とお伝えください"></div>
    <div class="fld"><label for="couponUntil">有効期限<span class="req">必須</span></label><input id="couponUntil" name="couponUntil" type="date" min="${today}" value="${esc(a.couponUntil)}"></div></div>
  <div class="sub-box" id="eventBox" ${kind==='イベント・教室の告知'?'':'hidden'}>
    <div class="fld"><label for="eventAt">イベントの日時<span class="req">必須</span></label><input id="eventAt" name="eventAt" type="datetime-local" value="${esc(toLocal(a.eventAt))}"></div>
    <div class="fld"><label for="eventPlace">場所（任意）</label><input id="eventPlace" name="eventPlace" value="${esc(a.eventPlace)}"></div></div>
  <div class="grid2"><div class="fld"><label for="from">掲載開始日<span class="req">必須</span></label><input id="from" name="from" type="date" min="${today}" value="${esc(a.from)}" required></div>
  <div class="fld"><label for="to">掲載終了日<span class="req">必須</span></label><input id="to" name="to" type="date" min="${today}" value="${esc(a.to)}" required></div></div>
  <div class="fld"><label for="remarks">備考（任意）</label><textarea id="remarks" name="remarks">${esc(a.remarks)}</textarea></div>
  <button class="btn-main" type="submit">${editId?'直して再送信':'依頼を送信'}</button></form>`);
  const f=document.getElementById('f');
  bindAreaHint(f,d.areas,()=>f.elements.namedItem('addr').value||d.addr);
  f.addEventListener('change',e=>{
    if(e.target.name==='adType'){document.getElementById('couponBox').hidden=e.target.value!=='クーポン';document.getElementById('eventBox').hidden=e.target.value!=='イベント・教室の告知'}
  });
  bindSubmit(f,T,async fd=>{
    const p={adId:editId||''};['adType','category','title','body','addr','hours','contact','coupon','couponTerms','couponUntil','eventAt','eventPlace','from','to','remarks'].forEach(k=>p[k]=fd.get(k));
    if(fd.get('area'))p.area=fd.get('area');
    const r=await call('requestAd',p);
    done(T,`<b style="font-size:17px">${editId?'修正した依頼を送信しました':'広告の依頼を送信しました'}</b><p>広告番号 ${esc(r.id)}</p><p class="note">内容を確認のうえ、掲載のご連絡をします。</p><p><a class="btn-sub" href="${esc(url('c03'))}">依頼状況を見る</a></p>`);
  });
}

/* ---------- C-03 依頼状況（求人・広告） ---------- */
async function c03(){
  const T='依頼状況';loading(T);
  let jobs,ads;try{[jobs,ads]=await Promise.all([call('clientJobs'),call('clientAds')])}catch(e){return fail(T,e)}
  const gN={};jobs.forEach(j=>{if(j.groupId)gN[j.groupId]=(gN[j.groupId]||0)+1});const gSeen={};
  const jr=jobs.map(j=>(j.groupId&&!gSeen[j.groupId]&&(gSeen[j.groupId]=1)?`<h3 class="sub">${CAL_IC}まとめ依頼（${gN[j.groupId]}日分）：${esc(j.title)}<a href="${esc(url('c04',{group:j.groupId}))}" class="note">応募者を日ごとにまとめて見る</a></h3>`:'')+`<div class="row"><div><b>${esc(j.dateLabel)} ${esc(j.title)}</b><small>${esc(j.id)}｜応募 ${j.applied}名・採用 ${j.hired}名／募集 ${j.need}名</small>
    ${j.status==='差し戻し'?`<small class="ng-t">確認事項：${esc(j.reason)}</small><a href="${esc(url('c02',{type:'job',edit:j.id}))}" class="note">直して再送信する</a>`:''}
    ${j.applied?`<a href="${esc(url('c04',{job:j.id}))}" class="note">応募者を見る</a>`:''}</div>${statusBadge(j.status)}</div>`).join('');
  const ar=ads.map(a=>`<div class="row"><div><b>${esc(a.title)}</b><small>${esc(a.id)}｜${esc(a.adType)}｜${esc(a.from)}〜${esc(a.to)}</small>
    ${a.status==='差し戻し'?`<small class="ng-t">確認事項：${esc(a.reason)}</small><a href="${esc(url('c07',{edit:a.id}))}" class="note">直して再送信する</a>`:''}
    ${a.canvaUrl?link(a.canvaUrl,'<span class="note">掲載ページを見る</span>'):''}</div>${statusBadge(a.status)}</div>`).join('');
  shell(T,(jr?'<h2 class="sec">求人</h2>'+jr:'')+(ar?'<h2 class="sec">広告</h2>'+ar:'')||'<p class="note">まだ依頼はありません。</p>');
}

/* ---------- C-04 応募者確認・採否回答（?job=1日分、または ?group=まとめ依頼を日ごとに） ---------- */
function c04Section(d,many){
  const j=d.job,rest=Math.max(0,j.need-d.hired);
  return `<div${many?' class="daysec"':''}><b>${esc(j.dateLabel)} ${esc(j.title)}</b><p class="note">${many?esc(j.id)+'｜':''}採用 ${d.hired}名／募集 ${j.need}名${rest?`（あと${rest}名で充足）`:'（充足）'}</p></div>
  ${d.list.map(a=>`<div class="card"><b>${esc(a.id)}　${esc(a.age)}・${esc(a.sex)}${a.minor?'（18歳未満）':''}</b><span class="note" style="display:block">住所：${esc(a.addr)}｜お仕事 ${a.count}回・面談${a.zoom?'済み':'未'}${a.licenses&&a.licenses.length?'<br>免許・資格：'+a.licenses.map(esc).join('、'):''}</span>${a.comment?`<div class="cmt">${esc(a.comment)}</div>`:''}
   ${a.name?`<div class="okbox" style="margin-top:8px"><b>採用確定${a.status!=='採用'?'（'+esc(a.status)+'）':''}</b>会員ID：${esc(a.memberId)}<br>氏名：${esc(a.name)}<br>電話番号：${esc(a.tel)}<br>住所：${esc(a.addr)}<br>年齢：${esc(a.ageNum)}歳</div>`:
     a.status!=='パートナー確認中'?`<p class="note" style="margin-top:6px">${statusBadge(a.status)}</p>`:
     a.answer?`<p class="note" style="margin-top:6px">回答済み：${esc(a.answer)}（運営から本人へ連絡します）</p>`:
     `<div class="chips" style="margin-top:8px">${['採用','不採用'].map(o=>`<label><input type="radio" name="${esc(a.id)}" value="${o}">${o}</label>`).join('')}</div>`}</div>`).join('')||'<p class="note">応募者はまだいません。</p>'}`;
}
async function c04(){
  const T='応募者の確認';loading(T);const job=C.q.get('job')||'',group=C.q.get('group')||'';
  let ds;try{ds=group?await call('groupApplicants',{groupId:group}):[await call('applicants',{jobId:job})]}catch(e){return fail(T,e)}
  const many=!!group;
  const shown=many?ds.filter(d=>d.list.length):ds;
  const pending=[].concat.apply([],ds.map(d=>d.list.filter(a=>a.status==='パートナー確認中'&&!a.answer).map(a=>({a,jobId:d.job.id}))));
  shell(T,`<form id="f">${many?`<p class="note">${CAL_IC} まとめ依頼（${ds.length}日分）の応募者を、日ごとに出しています。応募のない日は出していません。</p>`:''}
  ${shown.map(d=>c04Section(d,many)).join('')||'<p class="note">応募者はまだいません。</p>'}
  <p class="note">採用が確定すると、会員ID・氏名・電話番号・住所・年齢が表示されます。メールアドレスは表示されません。</p>
  <button class="btn-main" type="submit" ${pending.length?'':'disabled'}>回答を送信</button></form>`);
  bindSubmit(document.getElementById('f'),T,async fd=>{
    const by={};pending.forEach(x=>{const v=fd.get(x.a.id);if(v)(by[x.jobId]=by[x.jobId]||{})[x.a.id]=v});
    const keys=Object.keys(by);
    if(!keys.length)throw new Error('採用か不採用を選んでください。');
    for(const k of keys)await call('answer',{jobId:k,answers:by[k]});
    done(T,'<b style="font-size:17px">回答を受け付けました</b><p class="note">運営から応募者へ連絡します。</p>');
  });
}

/* ---------- C-05 無料相談 ---------- */
async function c05(){
  const T='無料相談';loading(T);
  let d;try{d=await call('getClient')}catch(e){return fail(T,e)}
  const reg=d.registered;
  shell(T,`<form id="f">${reg?'<div class="okbox">登録済みの情報を自動で入力しました。</div>':''}
  <div class="fld"><label for="name">会社名・店舗名<span class="req">必須</span></label><input id="name" name="name" value="${esc(reg?d.name:'')}" ${reg?'readonly':''} required></div>
  <div class="fld"><label for="person">担当者名<span class="req">必須</span></label><input id="person" name="person" value="${esc(reg?d.person:'')}" ${reg?'readonly':''} required></div>
  ${reg?'':'<div class="fld"><label for="industry">業種（例：美容室・保育園・飲食店）</label><input id="industry" name="industry"></div>'}
  <div class="fld"><span class="lbl">ご相談内容</span>${chips('kind',['求人','広告（街ナビ・クーポン）','その他'],['求人'],'radio')}</div>
  <div class="fld"><label for="text">ご質問内容<span class="req">必須</span></label><textarea id="text" name="text" required></textarea></div>
  <div class="fld"><label for="wish">ご希望（任意）</label><input id="wish" name="wish"></div>
  <button class="btn-main" type="submit">送信する</button></form>`);
  bindSubmit(document.getElementById('f'),T,async fd=>{
    const p={};['name','person','industry','kind','text','wish'].forEach(k=>p[k]=fd.get(k));
    await call('consult',p);
    done(T,'<b style="font-size:17px">ご相談を受け付けました</b><p class="note">営業時間内に、担当者からLINEのトークで返信します。</p>');
  });
}

/* ===================== アンケート（12/17）：ジャンル別。もとは公式LINEの応答メッセージで聞いていた質問と画像 =====================
 * ノード：{i:画像の番号, q:質問, o:[[答え, 次]]}。文字で答える質問は {i, q, t:'見出し', ph:'例', n:次}。
 * 次が 'E' や 'E:キー' のときはおわり（SURVEY_END のお礼の文を出す）。i はもとの応答メッセージの番号（img/survey/q番号.jpg）
 * もとのチャットでは「経験期間はこのLINEに入力して送ってください」だったところは、この画面で入力する */
const SURVEY_END={
  _:'アンケートにご協力いただき、ありがとうございました😊\nご回答内容は大切に記録させていただきました✨\nあなたに合ったお仕事を、LINEでお届けします🍀',
  period:'アンケートにご協力いただき、ありがとうございました😊\nご回答内容は大切に記録させていただきました✨\nあなたに合うお仕事に出会えることを願っております🍀',
  t_lt1:'アンケートにご協力いただき、ありがとうございました😊\nチャレンジしたいというお気持ち、しっかり受け取りました✨\n\nできるだけ無理のない入客ができるよう、ご希望の内容をサロンへ共有し、ご案内させていただきます🍀\nあなたにぴったりのサロンとの素敵な出会いがありますように😊✨',
  t_last:'アンケートにご回答いただき、ありがとうございます😊\nアンケート内容は大切に記録させていただきました✨\n\n現在、動物業界では動物ケアスタッフ・清掃スタッフともに、ご依頼が少しずつ増えてきています🐶🐱\nぜひ引き続き、ほかのジャンルのアンケートにもご回答ください🍀',
  a_lt6:'アンケートにご協力いただき、ありがとうございます😊\nご回答内容は大切に記録させていただきました✨\n\n動物ケアスタッフのお仕事は、勤務先によっては未経験からスタートできる職場もあります🐶🐱\n今後は、できるだけ無理なく始められる職場も含め、あなたに合ったお仕事をご案内してまいります🍀',
  a_try:'ありがとうございます😊\n「挑戦してみたい！」というお気持ち、とても嬉しいです✨\n\n動物ケアスタッフのお仕事は、勤務先によって仕事内容や研修内容が異なります🐶🐱\nあなたのご経験やご希望に合わせて、できるだけ安心してスタートできる職場をご案内させていただきます🍀\nご希望に合う求人がありましたら優先的にご案内いたしますので、楽しみにお待ちください📩✨',
  a_talk:'まずはアンケートにご回答いただき、ありがとうございました😊\n動物ケアスタッフにご興味をお持ちいただき、ありがとうございます🐶🐱✨\n\n「どんなお仕事があるの？」「未経験でも大丈夫？」など、気になることがございましたら、Wollyのトークにお気軽にご相談ください🍀',
  c_none:'アンケートにご協力いただき、ありがとうございます😊\nご回答内容は大切に記録させていただきました✨\n\n清掃スタッフのお仕事は、未経験から始められる職場も多くあります🧹✨\n今後は、できるだけ無理なくスタートできるお仕事を中心に、ご希望に合った職場をご案内してまいります🍀',
  b_ken:'アンケートにご回答いただき、ありがとうございました😊\n現在は、研修制度のある美容室も増えています✨\n\n今後は、そのようなサロンも含め、あなたに合ったお仕事を幅広くご案内してまいります🍀\nぴったりのサロンが見つかることを願っています😊✨',
  b_noken:'アンケートにご回答いただき、ありがとうございました😊\n研修制度のないサロンや、これまでのご経験を活かしてすぐに活躍できる美容室もたくさんあります✨\n\n今後は、そのようなサロンも含め、ご希望に合ったお仕事やサロンを幅広くご案内してまいります🍀',
  s_ok:'アンケートにご協力ありがとうございました😊\n幅広い技術をお持ちのあなたには、幅広い場所からの依頼をお届けできます。\nあなたに合うお仕事に出会えることを願っております。',
  s_menu:'アンケートにお答えいただき、ありがとうございます😊\n最近の美容業界は、技術やメニューが増え、「現場に出るのが少し不安…」という方も多くいらっしゃいます。\nあなたに無理な入客をお願いすることのないように、共有させていただきます👌',
  s_noken:'アンケートにご回答いただき、ありがとうございます😊\n研修制度のあるサロン以外にも、ご経験やご希望に合わせたお仕事をご案内しております🍀\n今後は、できるだけご希望に合ったサロンやお仕事を優先してご案内させていただきます✨',
  s_student:'アンケートにご回答いただき、ありがとうございました😊\nご回答いただいた内容は大切に記録させていただきました✨\n\nできるだけご希望やご負担の少ないお仕事・サロンをご案内させていただきます🍀\n「ここで働いてみたい😊」と思える素敵な出会いがありますように✨',
  s_general:'アンケートにご回答いただき、ありがとうございます😊\n\nこちらのジャンルは、美容師免許をお持ちの方、または美容学生で今後美容師免許を取得予定の方を対象としております✨\n大変申し訳ございませんが、今回はこちらのジャンルでのご案内ができかねます🙇‍♀️\n\nお手数ですが、ご希望に合うほかのジャンルのアンケートにご回答ください🍀',
  h_try:'アンケートにご協力いただき、ありがとうございました😊\nご回答内容は大切に記録させていただきました✨\n\n保育のお仕事にチャレンジしたいというお気持ち、とても嬉しいです🥰🌼\nその一歩を応援できるよう、ご希望に合ったお仕事を幅広くご案内してまいります🍀\nこれから一緒に、ぴったりのお仕事を見つけていきましょう🎉🌸',
  h_talk:'アンケートにご協力いただき、ありがとうございました😊\nご回答内容は大切に記録させていただきました✨\n\n「自分に合うお仕事はあるかな？」「資格や経験で働けるかな？」など、気になることがございましたら、Wollyのトークにお気軽にご相談ください😊🍀',
  p_first:'アンケートにご協力いただき、ありがとうございました😊\nご回答内容は大切に記録させていただきました✨\n\n保育のお仕事にチャレンジしたいというお気持ち、とても嬉しいです🥰🌼\nその一歩を応援できるよう、ご希望に合ったお仕事を幅広くご案内してまいります🍀\nこれから一緒に、ぴったりのお仕事を見つけていきましょう🎉'
};
const PERIOD={t:'経験期間',ph:'例：3年6か月'};
const YN=(a,b,n)=>[[a,n],[b,n]];
const SURVEYS=[
 {k:'trimmer',name:'トリマー',start:79125089,first:'t1',N:{
  t1:{i:79125282,q:'トリマーとして働いた経験はありますか？',o:[['トリマー経験ある','t2'],['トリマー経験はない','n1']]},
  t2:{i:79125717,q:'シャンプー・ブローはできますか？',o:YN('シャンプーできる','シャンプーできない','t3')},
  t3:{i:79127520,q:'カットまで担当できますか？',o:YN('カットできる','カットはできない','t4')},
  t4:{i:79131274,q:'大型犬も対応できますか？',o:YN('大型犬も対応できる','中型・小型犬のみ','t5')},
  t5:{i:79131731,q:'土・日勤務は可能ですか？',o:YN('土・日勤務可能','平日のみ','t6')},
  t6:{i:79132033,q:'トリマーの経験年数を教えてください。',o:[['1年以上','t7'],['1年未満','E:t_lt1']]},
  t7:Object.assign({i:79135766,q:'経験期間を教えてください。',n:'E:period'},PERIOD),
  n1:{i:79140146,q:'動物は好きですか？',o:YN('全般的に動物好き','苦手な動物もいる','n2')},
  n2:{i:79140922,q:'お世話や掃除のお仕事は可能ですか？',o:YN('お世話、掃除は可能','いいえ、難しいです','n3')},
  n3:{i:79141637,q:'土・日の勤務はできますか？',o:YN('土・日勤務できる時はあります','平日のみの勤務','E:t_last')}}},
 {k:'animal',br:'動物病院の｜動物ケアスタッフ',name:'動物病院の動物ケアスタッフ',start:79161900,first:'a1',N:{
  a1:{i:79161984,q:'ケアスタッフの勤務経験はありますか？',o:[['経験ある','a2'],['経験ない','b1']]},
  a2:{i:79162018,q:'診療補助の経験はありますか？',o:YN('補助の経験有り','補助の経験はない','a3')},
  a3:{i:79162131,q:'愛護動物看護師資格を持っていますか？',o:YN('看護師資格を持っている','看護師資格は持っていない','a4')},
  a4:{i:79162189,q:'掃除や洗濯などの裏方業務は可能ですか？',o:YN('業務可能','裏方業務はできません','a5')},
  a5:{i:79162327,q:'勤続年数を教えてください。',o:[['6ヶ月以上','a6'],['6ヶ月未満','E:a_lt6']]},
  a6:Object.assign({i:79162517,q:'経験期間を教えてください。',n:'E:period'},PERIOD),
  b1:{i:79162985,q:'動物に触れることは好きですか？',o:YN('好き','あまり好きではない','b2')},
  b2:{i:79163109,q:'ケージやトイレの掃除業務は可能ですか？',o:YN('問題ありません','少し不安です','b3')},
  b3:{i:79163202,q:'研修や説明があれば挑戦してみたいですか？',o:[['挑戦してみたい','E:a_try'],['まずは相談したい','E:a_talk']]}}},
 {k:'clean',name:'掃除スタッフ',start:79169010,first:'c1',N:{
  c1:{i:79169222,q:'清掃のお仕事の経験はありますか？',o:YN('清掃業務の経験ある','清掃業務の経験はない','c2')},
  c2:{i:79169397,q:'動物がいる環境でも働けますか？',o:YN('動物がいても大丈夫','動物は苦手','c3')},
  c3:{i:79169537,q:'午前中の勤務はできますか？',o:YN('朝の勤務できます','午後の勤務希望','c4')},
  c4:{i:79169799,q:'トイレ清掃も可能ですか？',o:YN('可能です','難しい','c5')},
  c5:{i:79169969,q:'清掃のお仕事の経験期間を教えてください。',o:[['経験がある','c6'],['経験がない','E:c_none']]},
  c6:Object.assign({i:79169969,q:'経験期間を入力してください。',n:'E:period'},PERIOD)}},
 {k:'bassist',br:'美容師｜アシスタント',name:'美容師アシスタント',start:79175868,first:'b1',N:{
  b1:{i:79175940,q:'美容室勤務の経験はございますか？',o:[['はい','b2'],['いいえ','b9']]},
  b2:{i:79176066,q:'シャンプー台はどちらも対応可能ですか？',o:YN('どちらも対応できる','どちらかだけ入客可能','b3')},
  b3:{i:79176186,q:'カラーの塗布はできますか？',o:YN('カラー塗布は可能です','経験不足で不安','b4')},
  b4:{i:79176375,q:'ブリーチの塗布は対応できますか？',o:YN('ヘルプでの塗布は可能','塗布経験はない','b5')},
  b5:{i:79176539,q:'ブローはできますか？',o:YN('大丈夫です','ドライまでの対応','b6')},
  b6:{i:79176757,q:'受付・電話対応はできますか？（教えてもらえることが前提です）',o:YN('受付、電話対応大丈夫です','受付、電話対応不安です','b7')},
  b7:{i:79176830,q:'土・日勤務は可能ですか？',o:YN('はい可能です','平日のみ','b8')},
  b8:{i:79176869,q:'勤続経験年数を教えてください。',o:[['1年以上','b8t'],['1年未満','b9']]},
  b8t:Object.assign({i:79177004,q:'経験期間を教えてください。',n:'E:period'},PERIOD),
  b9:{i:79299114,q:'研修制度があるサロンはいかがですか？',o:[['働いてみたい','E:b_ken'],['今は希望しない','E:b_noken']]}}},
 {k:'bstylist',br:'美容師｜スタイリスト',name:'美容師スタイリスト',start:79213826,first:'s1',N:{
  s1:{i:79247937,q:'現在スタイリストとして入客できますか？',o:[['入客可能です','s2'],['いいえ','x1']]},
  s2:{i:79248116,q:'スタイリスト歴を教えてください。',o:YN('1年以上','1年未満','s3')},
  s3:{i:79249100,q:'ダブルカラーの入客は可能ですか？',o:YN('入客可能','入客は不安','s4')},
  s4:{i:79249387,q:'メンズカットはできますか？',o:YN('入客可能','入客は不安','s5')},
  s5:{i:79249801,q:'面貸し・業務委託でも可能ですか？',o:YN('契約内容を確認すれば大丈夫','雇用美容室のみ','s6')},
  s6:{i:79250137,q:'入客が難しいメニューはありますか？',o:[['特にない','E:s_ok'],['不安なメニューがある','s7']]},
  s7:{i:79250544,q:'不安なメニューを教えてください（遠慮なくどうぞ）。',t:'不安なメニュー',ph:'例：縮毛矯正、ブリーチを使うカラー',n:'E:s_menu'},
  x1:{i:79255196,q:'美容師免許は持っていますか？',o:[['持ってる','x2'],['持ってない','x3']]},
  x2:{i:79255410,q:'研修制度があるサロンで働いてみたいですか？',o:[['働いてみたい','E:b_ken'],['特に興味ない','E:s_noken']]},
  x3:{i:79256185,q:'就活・アルバイトを探したいですか？',o:[['探したい（美容学生の方）','E:s_student'],['探したい（それ以外の方）','E:s_general']]}}},
 {k:'hoikushi',name:'保育士',start:79387533,first:'h1',N:{
  h1:{i:79324055,q:'保育士資格はお持ちですか？',o:[['資格を持ってる','h2'],['資格は持っていない','h8']]},
  h2:{i:79326668,q:'勤務経験はありますか？',o:[['勤務経験あり','h3'],['勤務経験なし','h9']]},
  h3:{i:79327323,q:'0〜2歳児の担当経験はありますか？',o:YN('担当経験あり','担当経験なし','h4')},
  h4:{i:79327541,q:'連絡帳の記入はできますか？',o:YN('対応できます','いいえ、できません','h5')},
  h5:{i:79327889,q:'午前中の勤務は対応できますか？',o:YN('対応できます','遅番が希望','h6')},
  h6:Object.assign({i:79344553,q:'経験期間を教えてください。',n:'E:period'},PERIOD),
  h8:{i:79338136,q:'子育て支援の研修は受けましたか？',o:YN('修了証を持ってる','受けてない','h9')},
  h9:{i:79338602,q:'0〜2歳と接するお仕事は可能ですか？',o:YN('はい','いいえ','h10')},
  h10:{i:79348869,q:'見守り・遊びサポートはお願いできますか？',o:YN('はい、可能です','少し不安です','h11')},
  h11:{i:79349031,q:'おもちゃの片付け・お掃除はできますか？',o:YN('はい','いいえ','h12')},
  h12:{i:79349186,q:'チャレンジしてみたいですか？',o:[['チャレンジしてみたい','E:h_try'],['相談したい','E:h_talk']]}}},
 {k:'hojo',br:'保育補助｜スタッフ',name:'保育補助スタッフ',start:79387617,first:'p1',N:{
  p1:{i:79383623,q:'研修は受けたことはありますか？',o:YN('ある','ない','p2')},
  p2:{i:79383859,q:'子供と接するお仕事の経験はありますか？',o:YN('ある','経験はない','p3')},
  p3:{i:79385038,q:'午前中からのお仕事は可能ですか？',o:YN('午前からのお仕事可能です','午後からの勤務を希望','p4')},
  p4:{i:79385298,q:'保育補助でのお仕事の経験はありますか？',o:YN('1年以上','1年未満or初めての勤務','p5')},
  p5:{i:79385419,q:'保育補助の経験期間を教えてください。',o:[['経験がある','p6'],['初めて','E:p_first']]},
  p6:Object.assign({i:79385419,q:'経験期間を入力してください。',n:'E:period'},PERIOD)}},
 {k:'shop',br:'地域のショップの｜お手伝い',name:'地域のショップのお手伝い',start:79396093,first:'l1',end:79397124,N:{
  l1:{i:79396159,q:'接客経験はありますか？',o:YN('経験ある','経験ない','l2')},
  l2:{i:79396247,q:'品出し・陳列のお仕事の経験はありますか？',o:YN('経験ある','経験ない','l3')},
  l3:{i:79396450,q:'レジ業務の経験はありますか？',o:YN('経験ある','経験ない','l4')},
  l4:{i:79396783,q:'勤務日数を教えてください。',o:YN('週に4日以上','週に3日以下','l5')},
  l5:{i:79396934,q:'午前と午後の勤務では、どちらが良いですか？',o:YN('午前中の勤務','午後勤務（夕方〜夜も含む）','E')}}},
 {k:'remote',br:'ご自宅での｜リモート業務',name:'ご自宅でのリモート業務',start:79397457,first:'r1',end:79403722,N:{
  r1:{i:79397545,q:'PCは、お持ちですか？',o:YN('持ってる','持ってない','r2')},
  r2:{i:79397638,q:'Excel・Googleスプレッドシートは使ったことがありますか？',o:YN('経験ある','経験ない','r3')},
  r3:{i:79403143,q:'Zoomは利用できますか？',o:YN('Zoom利用できる','利用できない','r4')},
  r4:{i:79403515,q:'日中の作業は可能ですか？',o:YN('日中の作業は可能','夕方〜夜間に作業可能','r5')},
  r5:{i:79403650,q:'PCは普段から利用しますか？',o:YN('よく利用している','あまり利用しない','E')}}},
 {k:'event',name:'イベントスタッフ',start:79404109,first:'e1',N:{
  e1:{i:79404199,q:'イベントスタッフの経験はありますか？',o:YN('はい','いいえ','e2')},
  e2:{i:79404319,q:'立ち仕事の経験はありますか？',o:YN('経験あり','経験ない','E')}}},
 {k:'super',name:'スーパー',start:79412590,first:'m1',end:79412918,N:{
  m1:{i:79412700,q:'スーパーで働いたことはありますか？',o:YN('経験ある','経験なし','m2')},
  m2:{i:79412777,q:'レジ業務の経験はありますか？',o:YN('経験ある','経験ない','m3')},
  m3:{i:79412854,q:'品出し・陳列の経験はありますか？',o:YN('経験ある','経験ない','E')}}},
 {k:'conv',name:'コンビニ',start:79413091,first:'v1',N:{
  v1:{i:79413135,q:'コンビニで働いた経験はありますか？',o:YN('経験ある','経験ない','v2')},
  v2:{i:79413186,q:'コンビニレジの経験はありますか？',o:YN('経験ある','経験ない','v3')},
  v3:{i:79413294,q:'働きやすい方をお選びください。',o:YN('午前の勤務可能です','午後の勤務希望','v4')},
  v4:{i:79413378,q:'夜間の勤務はできますか？',o:YN('はい、可能です','夜間は難しい','E')}}}
];
/* 画像の場所。LIFF は ../img/、テスト用画面・モックは公開ページ（CFG.imgBase があればそれ） */
const SV_IMG=(CFG.imgBase||(TEST?'https://wolly-spot.github.io/wolly-liff/img/':'../img/'))+'survey/';
async function survey(){
  const T='アンケート';
  const k=C.q.get('k')||'';const S=SURVEYS.find(s=>s.k===k);
  if(!S){
    loading(T);
    let mine={};try{mine=await call('mySurveys')||{}}catch(_){mine={}}
    const n=Object.keys(mine).filter(g=>SURVEYS.some(s=>s.k===g)).length;
    shell(T,`<div class="sv-top"><img src="${esc(SV_IMG)}top.jpg" alt="Wollyでは、ジャンル別にアンケートにお答え頂き、その基本情報を記憶させ、皆様に合ったお仕事をLINEからお届けします。やってみたいジャンルを、タップしてアンケートを記憶させて下さい。"></div>
    <p class="sv-lead">やってみたいジャンルをタップして、アンケートに答えてください（いくつでもOK）。${n?`<br><b>${n}つのジャンルに回答ずみです。</b>`:''}</p>
    <ul class="sv-list">${SURVEYS.map(s=>`<li><a href="${esc(url('survey',{k:s.k}))}"><img src="${esc(SV_IMG)}ic_${s.k}.png" alt="" width="56" height="56"><span>${esc(s.br||s.name).replace(/｜/g,'<wbr>')}${mine[s.k]?'<small class="sv-done">✓ 回答ずみ（記録し直せます）</small>':''}</span><i aria-hidden="true">›</i></a></li>`).join('')}</ul>
    <p class="center"><a class="btn-sub linkbtn" href="${esc(url('u01'))}">求人一覧を見る</a></p>`);
    return;
  }
  loading(T);
  /* もう答えたジャンルなら、はじめに「記録し直しますか？」と聞く（同じ人・同じジャンルは1行。記録し直すと上書き） */
  let prevAt='';try{prevAt=(await call('mySurveys')||{})[S.k]||''}catch(_){prevAt=''}
  let redo=false;
  let hist=[];   /* [{node, a}]：答えた順。もどるときは最後を消す */
  /* 途中で画面を閉じた・消したときは、はじめからにする（途中の答えは送らない・残さない）。
     LINEを閉じれば読みなおしになる。スマホの画面を消して5秒より長くたってから戻ったときも、ここで最初にもどす */
  let hiddenAt=0;
  const onVis=()=>{
    if(!document.getElementById('sv-go')&&!app.querySelector('.sv-opt,#sv-f,#sv-send'))return; /* 送ったあと・一覧では何もしない */
    if(document.hidden){hiddenAt=Date.now();return}
    if(hiddenAt&&Date.now()-hiddenAt>5000&&hist.length){hist=[];redo=false;step('');toast('とちゅうで閉じたので、はじめからにしました')}
    hiddenAt=0;
  };
  document.addEventListener('visibilitychange',onVis);
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
  /* 画面が変わるときは、ふわっと消えて（.sv-out）、つぎの画面がふわっと出る（CSS の sv-in） */
  let moving=false;
  const fade=fn=>{if(moving)return;moving=true;const m=app.querySelector('main');if(!m||(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)){fn();moving=false;return}
    m.classList.add('sv-out');setTimeout(()=>{fn();moving=false},220)};
  const node=id=>S.N[id];
  const step=(cur)=>{
    if(!cur){ /* はじめの画面 */
      shell(T,`<div class="sv-card"><img class="sv-img" src="${esc(SV_IMG)}q${S.start}.jpg" alt="${esc(S.name)}"><div class="sv-body"><p class="sv-genre">${esc(S.name)}のアンケート</p><p class="sv-q">あなたに合うお仕事を優先的に配信します。かんたんなアンケートにお答えください。</p><p class="note">${Object.keys(S.N).length<=5?'2〜5問':'5〜9問'}ほど・1分くらいで終わります。</p>${prevAt?`<div class="sv-again"><b>このアンケートは ${esc(String(prevAt).slice(5,16).replace('/','月').replace(' ','日 '))} に回答ずみです。</b><br>記録し直しますか？（前の答えは消えて、新しい答えになります）</div><button class="btn-main" type="button" id="sv-go">記録し直す</button>`:`<button class="btn-main" type="button" id="sv-go">アンケートを始める</button>`}</div></div><p class="center"><a href="${esc(url('survey'))}">‹ ${prevAt?'記録し直さずに、ジャンルの一覧にもどる':'ジャンルの一覧にもどる'}</a></p>`);
      document.getElementById('sv-go').onclick=()=>{redo=!!prevAt;fade(()=>step(S.first))};return;
    }
    if(cur.charAt(0)==='E')return finish(cur.slice(2)||'_');
    const N=node(cur),no=hist.length+1;
    const back=`<button class="btn-sub" type="button" id="sv-back">‹ ひとつ前にもどる</button>`;
    const body=N.o?`<div class="sv-opts">${N.o.map((o,i)=>`<button type="button" class="sv-opt" data-i="${i}">${esc(o[0])}</button>`).join('')}</div>`
      :`<form id="sv-f"><div class="fld"><label for="sv-t">${esc(N.t)}<span class="req">必須</span></label><input id="sv-t" maxlength="200" placeholder="${esc(N.ph||'')}" required></div><button class="btn-main" type="submit">次へ</button></form>`;
    shell(T,`<div class="sv-card"><img class="sv-img" src="${esc(SV_IMG)}q${N.i}.jpg" alt=""><div class="sv-body"><p class="sv-genre">${esc(S.name)}｜質問${no}</p><p class="sv-q">${esc(N.q)}</p>${body}</div></div><p class="center">${back}</p>`);
    document.getElementById('sv-back').onclick=()=>fade(()=>{const h=hist.pop();step(h?h.node:'')});
    if(N.o)app.querySelectorAll('.sv-opt').forEach(b=>b.onclick=()=>{if(moving)return;const o=N.o[+b.dataset.i];b.classList.add('on');hist.push({node:cur,q:N.q,a:o[0]});fade(()=>step(o[1]))});
    else document.getElementById('sv-f').onsubmit=e=>{e.preventDefault();const v=document.getElementById('sv-t').value.trim();if(!v||moving)return;hist.push({node:cur,q:N.q,a:v});fade(()=>step(N.n))};
  };
  const finish=(endKey)=>{
    shell(T,`<div class="sv-card"><div class="sv-body"><p class="sv-genre">${esc(S.name)}のアンケート</p><p class="sv-q">この内容で送ります</p>
      <ol class="sv-sum">${hist.map(h=>`<li><small>${esc(h.q)}</small><b>${esc(h.a)}</b></li>`).join('')}</ol>
      <button class="btn-main" type="button" id="sv-send">この内容で送る</button><p class="center"><button class="btn-sub" type="button" id="sv-back">‹ ひとつ前にもどる</button></p></div></div>`);
    document.getElementById('sv-back').onclick=()=>fade(()=>{const h=hist.pop();step(h.node)});
    document.getElementById('sv-send').onclick=async()=>{
      const send=ow=>call('surveySend',{genre:S.k,answers:hist.map(h=>({q:h.q,a:h.a})),result:endKey,area:AREA,overwrite:ow});
      busy(true,'送信しています…');
      let r;
      try{r=await send(redo)}catch(e){busy(false);return toast(e.message||'送れませんでした')}
      if(r&&r.exists){ /* ほかのスマホなどで、もう答えていた */
        busy(false);
        if(!window.confirm('このアンケートは '+String(r.at||'').slice(5,16)+' に回答ずみです。\n記録し直しますか？（前の答えは消えて、新しい答えになります）'))return;
        busy(true,'送信しています…');
        try{r=await send(true)}catch(e){busy(false);return toast(e.message||'送れませんでした')}
      }
      busy(false);
      const msg=SURVEY_END[endKey]||SURVEY_END._;
      fade(()=>shell(T,`<div class="sv-card">${S.end?`<img class="sv-img" src="${esc(SV_IMG)}q${S.end}.jpg" alt="アンケートにご協力ありがとうございました">`:''}<div class="sv-body"><div class="center"><div class="done-ic">${CHECK}</div><b style="font-size:17px">${r&&r.updated?'記録し直しました':'送信しました'}</b></div><p class="sv-msg">${esc(msg).replace(/\n/g,'<br>')}</p>
        <a class="btn-main linkbtn" href="${esc(url('survey'))}">ほかのジャンルにも答える</a><p class="center"><a class="btn-sub linkbtn" href="${esc(url('u01'))}">求人一覧を見る</a></p></div></div>`));
    };
  };
  step('');
}

/* ===================== 12/25 質問する（?page=ask。公式LINEのメニュー「質問する」から） =====================
 * まなさんの依頼：前は「何かあれば記入してください」だけで、押しても質問が来なかった。
 * 街ナビ／スキマバイト → なにについて → くわしく、をタップでえらぶ。ひとことは書かなくても送れる。
 * 答えがわかっているもの（hint）は、送る前に「もしかして」で見せる。送った質問は「質問」シートと管理者のメールへ。 */
const ASK_IMG=(CFG.imgBase||(TEST?'https://wolly-spot.github.io/wolly-liff/img/':'../img/'))+'ask/';
const ASK_NAVI=[["妊娠・出産","🤰","#FF5FA2",[["妊娠・出産ガイド","view:ninshin"],["産婦人科","view:near?g=obgyn"],["不妊治療の病院","view:near?g=funin"],["妊婦の歯科健診","#dk-mom"],["妊婦健診の助成","#m-5"],["妊婦の給付","#m-2"],["産後ケア","#m-15"],["多胎児サポート","#m-18"]]],["赤ちゃん・健診","👶","#1FB2E8",[["乳幼児健診","#kenshin"],["予防接種","#vaccine"],["幼児の歯科健診","#dk-kid"],["子どもの医療費","#m-3"]]],["急病・病院","🚑","#3D8BFF",[["急患電話マップ","#x-5"],["休日の歯医者さん","#hdent"],["小児科・内科","view:near?g=ped"],["歯医者","view:near?g=dent"],["耳鼻科","view:near?g=ent"],["眼科","view:near?g=eye"],["皮膚科","view:near?g=skin"],["形成外科","view:near?g=plastic"],["整形外科","view:near?g=ortho"],["薬局","view:near?g=pharm"]]],["もらえるお金","💰","#EFB300",[["児童手当","#m-0"],["児童扶養手当","#m-1"],["ひとり親の医療費","#m-4"],["3人乗り自転車","#m-6"],["補聴器の助成","#m-7"],["補装具","#m-8"],["治療用メガネ","#m-9"],["幼稚園の入園料","#m-10"],["幼稚園の預かり保育","#m-11"],["養育費の立替","#m-13"],["養育費の補助","#m-14"],["子育てヘルパー","#m-16"],["ファミサポ","#m-17"]]],["保活・預ける","🏠","#B977FF",[["はじめての保活ガイド","#h-0"],["ほかつのカレンダー","#h-1"],["保育認定ガイド","#h-2"],["ほかつのものさし","#h-3"],["あずかりマップ","#h-4"],["園の見学のしかた","#h-5"],["ほかつのもちもの","#h-6"],["令和9年度の申込み","#h-7"],["ほかつのうらワザ","#h-8"],["一時保育","#ichiji"],["病児・病後児保育","#byouji"],["子育て支援センター","view:near?g=hub"]]],["あそぶ・でかける","🎡","#14ABA3",[["週末どこ行く","view:weekend"],["埼玉県のプール","view:pool"],["駐車場のある公園マップ","view:parkmap"],["家の近くの公園","view:near?g=park"],["ショッピングモール","view:mall"],["地域のお店","#go-shopnews"],["Wolly限定クーポン","#go-coupon"],["児童センター","view:near?g=jidou"],["こども食堂","view:near?g=shokudo"]]],["習い事","🎹","#8E6CFF",[["少年野球","#l-0"],["サッカー","#l-1"],["バスケットボール","#l-2"],["バレーボール","#l-3"],["ソフトボール","#l-4"],["テニス","#l-5"],["卓球","#l-6"],["バドミントン","#l-7"],["スカッシュ","#l-8"],["ゴルフ","#l-9"],["ボルダリング","#l-10"],["乗馬","#l-11"],["水泳","#l-12"],["体操","#l-13"],["剣道","#l-14"],["柔道","#l-15"],["合気道","#l-16"],["空手","#l-17"],["ダンス","#l-18"],["チアリーディング","#l-19"],["バレエ","#l-20"],["演劇・ミュージカル","#l-21"],["ピアノ","#l-22"],["バイオリン","#l-23"],["フルート","#l-24"],["ドラム","#l-25"],["ボーカル","#l-26"],["音楽リトミック","#l-27"],["英語リトミック","#l-28"],["知育リトミック","#l-29"],["運動・ダンスリトミック","#l-30"],["アートリトミック","#l-31"],["総合リトミック","#l-32"],["英会話","#l-33"],["パソコン","#l-34"],["eスポーツ","#l-35"],["そろばん","#l-36"],["学習塾","#l-37"],["書道","#l-38"],["囲碁","#l-39"],["将棋","#l-40"],["華道","#l-41"],["茶道","#l-42"],["自然・農業体験","#l-43"]]],["小学校","🎒","#5A5AEF",[["小学校マップ","view:school?t=e"],["入学準備","view:school?t=e&gg=prep"],["ランドセル","view:school?t=e&gg=randoseru"],["入学準備金","#m-19"],["学童・放課後","view:school?t=e&gg=after"],["学童マップ","view:near?g=gakudo"],["学校生活","view:school?t=e&gg=life"],["教育費・支援","view:school?t=e&gg=money"],["学習サポート","view:school?t=e&gg=study"],["悩み・相談","view:school?t=e&gg=consult"],["進学・転校","view:school?t=e&gg=move"],["特別支援教育","view:school?t=s"]]],["中学校","📘","#4A6CF7",[["中学校マップ","view:school?t=j"],["入学準備","view:school?t=j&gg=prep"],["部活動・放課後","view:school?t=j&gg=club"],["学校生活・学習","view:school?t=j&gg=life"],["教育費・支援","view:school?t=j&gg=money"],["悩み・相談","view:school?t=j&gg=consult"],["転校・進学の手続き","view:school?t=j&gg=move"]]],["高校入学","🌸","#E5508C",[["高校受験・進路","view:school?t=j&gg=exam"],["進学支援金","#m-12"]]],["くらし・あんしん","🛡️","#5B7CA8",[["わたしのスケジュール","#sched"],["いま流行っている病気","#anshin"],["ゴミの日","#gomi"],["きょうのくらしメモ","#kurashi"],["ニュース","#news"]]]];
const ASK_NAVI_URL={saitama:'https://liff.line.me/2007823365-Ckc0dnQW',fujimi:'https://liff.line.me/2007823365-uKMWUp75'};
const ASK=[
 {k:'navi',name:'Wolly街ナビ',sub:'子育て・くらしの情報',ic:'🏠',col:'pink',T:[
  {k:'use',ic:'📱',name:'使いかた',o:[['どこに何があるかわからない'],['マイページの登録のしかた'],['字が小さい・見づらい','マイページの「文字の大きさ」で、大きくできるよ。'],['地図がうまく動かない','地図は、1回タップすると指1本で動かせるよ。'],['そのほか']]},
  {k:'notice',ic:'🔔',name:'お知らせ・朝のLINE',o:[['お知らせが届かない'],['お知らせを止めたい','このトークで「お知らせ停止」と送ると止まるよ。また届けてほしいときは「お知らせ再開」と送ってね。'],['お知らせの内容のこと'],['そのほか']]},
  {k:'wrong',ic:'🗺️',name:'情報がちがう',o:[['病院・お店の情報がちがう'],['教室・習い事の情報がちがう'],['閉店した・なくなっていた'],['そのほか']]},
  {k:'want',ic:'✨',name:'のせてほしい',o:[['お店・教室をのせてほしい'],['イベントをのせてほしい'],['こんな情報がほしい'],['そのほか']]},
  {k:'life',ic:'🌷',name:'子育て・くらしのこと',o:[['保活・園のこと'],['学校のこと'],['病院・健診のこと'],['お金・手当のこと'],['そのほか']]},
  {k:'shop',ic:'🏪',name:'お店・クーポンを出したい',o:[['お店をのせたい'],['クーポンを出したい'],['そのほか']]},
  {k:'other',ic:'💬',name:'そのほか',o:[['そのほか']]}]},
 {k:'spot',name:'スキマバイト',sub:'お仕事さがし・応募',ic:'💼',col:'blue',T:[
  {k:'reg',ic:'📝',name:'登録・マイページ',o:[['登録のしかた',null,'u00'],['登録した内容を直したい','マイページ登録の画面で、いつでも直せるよ。','u00'],['免許・資格の写真のこと'],['そのほか']]},
  {k:'find',ic:'🔍',name:'お仕事のさがしかた',o:[['求人一覧の見かた',null,'u01'],['エントリーのしかた','求人一覧で、気になるお仕事の「エントリーする」を押してね。','u01'],['やってみたいお仕事がない'],['そのほか']]},
  {k:'apply',ic:'📩',name:'応募・採用',o:[['応募したあとはどうなる？','お仕事先が決めたら、LINEでお知らせが届くよ。応募のようすは「応募状況・出退勤」で見られるよ。','u05'],['結果はいつわかる？','お仕事先が決めたら、LINEでお知らせが届くよ。','u05'],['応募を取り消したい'],['そのほか']]},
  {k:'day',ic:'⏰',name:'当日・出退勤',o:[['チェックイン・アウトのしかた','「応募状況・出退勤」の画面の上に出る、大きなボタンを押してね。','u05'],['遅れそう','急ぐときは、このトークに書いて送ってね。',null,1],['場所がわからない','急ぐときは、このトークに書いて送ってね。',null,1],['そのほか']]},
  {k:'cancel',ic:'🙇',name:'キャンセル・お休み',o:[['キャンセルしたい','急ぐときは、このトークに書いて送ってね。',null,1],['体調が悪くて休みたい','急ぐときは、このトークに書いて送ってね。',null,1],['そのほか']]},
  {k:'pay',ic:'💴',name:'お給料',o:[['いつもらえる？','お給料は、はたらいた月の分を、つぎの月の5日にまとめてお支払いするよ。'],['金額のこと'],['交通費のこと'],['そのほか']]},
  {k:'partner',ic:'🏢',name:'お仕事をたのみたい（会社・お店の方）',o:[['求人を出したい'],['そのほか']]},
  {k:'other',ic:'💬',name:'そのほか',o:[['そのほか']]}]}
];
/* ことばの途中で行を変えない（端末の辞書で単語に分け、切れ目にだけ <wbr>。。、）は前のことばにつける） */
function askJb(root){
  if(!root||typeof Intl==='undefined'||!Intl.Segmenter)return;
  const seg=new Intl.Segmenter('ja',{granularity:'word'});
  root.querySelectorAll('.ask-say,.ask-hint p,.ask-crumb,.ask-note,.ask-tile b,.ask-done p,.ask-cat small,.ask .fld label,.ask-nsec b,.ask-nit b').forEach(el=>{
    const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),L=[];let n;while((n=w.nextNode()))L.push(n);
    L.forEach(t=>{const parts=[];let buf='';for(const x of seg.segment(t.data)){const g=x.segment;if(buf&&x.isWordLike&&!/^[、。！？）」』…ー〜]/.test(g)&&!/^[ぁ-ん]{1,2}[、。！？]?$/.test(g)&&!(/[おご]$/.test(buf)&&/^[一-龠]/.test(g))){parts.push(buf);buf=''}buf+=g}if(buf)parts.push(buf);
      if(parts.length<2)return;const f=document.createDocumentFragment();parts.forEach((p,i)=>{if(i)f.appendChild(document.createElement('wbr'));f.appendChild(document.createTextNode(p))});t.parentNode.replaceChild(f,t)});
    el.style.wordBreak='keep-all';el.style.overflowWrap='anywhere';
  });
}
async function ask(){
  const T='質問する';
  const shell0=shell;const shell2=(t,b)=>{shell0(t,b);document.body.classList.add('ask-page');askJb(app)};
  let st={c:null,t:null,o:null};
  const C2=()=>ASK.find(c=>c.k===st.c),T2=()=>C2().T.find(t=>t.k===st.t),O2=()=>T2().o[st.o];
  let moving=false;
  const fade=fn=>{if(moving)return;moving=true;const m=app.querySelector('main');if(!m||(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)){fn();moving=false;return}
    m.classList.add('sv-out');setTimeout(()=>{fn();moving=false},220)};
  const mon=(say)=>`<div class="ask-mon"><img src="${esc(ASK_IMG)}mon_ask.webp" alt="" width="104" height="120"><p class="ask-say">${say}</p></div>`;
  const dots=n=>`<div class="ask-dots" aria-label="${n}／4">${[1,2,3,4].map(i=>`<i class="${i<=n?'on':''}"></i>`).join('')}</div>`;
  const back=`<p class="center"><button class="btn-sub" type="button" id="ask-back">‹ ひとつ前にもどる</button></p>`;
  const crumb=()=>`<p class="ask-crumb">${[C2()&&C2().name,st.t&&T2().name,st.o!=null&&O2()[0]!=='そのほか'?O2()[0]:''].filter(Boolean).map(esc).join(' › ')}</p>`;
  const s1=()=>{st={c:null,t:null,o:null};
    shell2(T,`<div class="ask">${mon('質問ありがとう<br>ございます。<br>なにについて<br>聞きたい？')}${dots(1)}
      <div class="ask-cats">${ASK.map(c=>`<button type="button" class="ask-cat ${c.col}" data-c="${c.k}"><span class="ask-cic">${c.ic}</span><b>${esc(c.name)}</b><small>${esc(c.sub)}</small><i aria-hidden="true">›</i></button>`).join('')}</div>
      <p class="ask-note">わからなければ、どちらでも大丈夫。担当がLINEでお返事するよ。</p></div>`);
    app.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>{st.c=b.dataset.c;fade(s2)});};
  const s2=()=>{st.t=null;st.o=null;const c=C2();
    shell2(T,`<div class="ask ${c.col}">${mon(`${esc(c.name)}の<br>ことだね。<br>どんなこと？`)}${dots(2)}${crumb()}
      <div class="ask-tiles">${c.T.map(t=>`<button type="button" class="ask-tile" data-t="${t.k}"><span>${t.ic}</span><b>${esc(t.name)}</b></button>`).join('')}</div>${back}</div>`);
    app.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{st.t=b.dataset.t;const t=T2();if(t.o.length===1){st.o=0;fade(s4)}else fade(s3)});
    document.getElementById('ask-back').onclick=()=>fade(s1);};
  const s3=()=>{st.o=null;const t=T2();
    shell2(T,`<div class="ask ${C2().col}">${mon(`${t.ic} ${esc(t.name)}<br>だね。<br>いちばん近いのは<br>どれ？`)}${dots(3)}${crumb()}
      <div class="sv-opts">${t.o.map((o,i)=>`<button type="button" class="sv-opt ask-opt" data-o="${i}">${esc(o[0])}</button>`).join('')}</div>${back}</div>`);
    app.querySelectorAll('[data-o]').forEach(b=>b.onclick=()=>{b.classList.add('on');st.o=+b.dataset.o;fade(st.c==='navi'&&st.t==='use'&&O2()[0]==='どこに何があるかわからない'?sN1:s4)});
    document.getElementById('ask-back').onclick=()=>fade(s2);};
  /* 12/25 街ナビ「どこに何があるかわからない」：区分 → 項目 → 街ナビのその場所をひらく */
  const nvUrl=to=>(ASK_NAVI_URL[AREA]||ASK_NAVI_URL.saitama)+'?from=ask&to='+encodeURIComponent(to);
  const nvMore=`<p class="ask-note">見つからないときは、質問してね。</p><p class="center"><button class="btn-sub" type="button" id="ask-nq">見つからないので質問する</button></p>`;
  const sN1=()=>{
    shell2(T,`<div class="ask ${C2().col}">${mon('どのあたりの<br>ことを<br>さがしてる？')}${dots(3)}${crumb()}
      <div class="ask-nsecs">${ASK_NAVI.map(([n,e,c,it],i)=>`<button type="button" class="ask-nsec" data-ns="${i}" style="--k:${c}"><span>${e}</span><b>${esc(n)}</b><small>${it.length}こ</small></button>`).join('')}</div>${nvMore}${back}</div>`);
    app.querySelectorAll('[data-ns]').forEach(b=>b.onclick=()=>fade(()=>sN2(+b.dataset.ns)));
    document.getElementById('ask-nq').onclick=()=>fade(s4);
    document.getElementById('ask-back').onclick=()=>fade(s3);};
  const sN2=i=>{const [n,e,c,it]=ASK_NAVI[i];
    shell2(T,`<div class="ask ${C2().col}">${mon(`${e} ${esc(n)}<br>だね。<br>見たいものを<br>タップしてね！`)}${dots(3)}<p class="ask-crumb">${esc(C2().name)} › ${esc(T2().name)} › ${esc(n)}</p>
      <div class="ask-nits" style="--k:${c}">${it.map(([t,to])=>`<a class="ask-nit" href="${esc(nvUrl(to))}"><b>${esc(t)}</b><i aria-hidden="true">›</i></a>`).join('')}</div>
      <p class="ask-note">タップすると、Wolly街ナビのそのページがひらくよ。</p>${nvMore}${back}</div>`);
    document.getElementById('ask-nq').onclick=()=>fade(s4);
    document.getElementById('ask-back').onclick=()=>fade(sN1);};
  const s4=()=>{const t=T2(),o=O2(),link=o[2],urgent=o[3];let hint=o[1];
    if(hint&&/お知らせ停止/.test(hint)&&AREA==='fujimi')hint=null; /* 富士見のLINEは Webhook がないので「お知らせ停止」は効かない */
    const hintBox=hint?`<div class="ask-hint${urgent?' urgent':''}"><p class="ask-hl">${urgent?'⚡ 急いでいるとき':'💡 もしかして'}</p><p>${esc(hint)}</p>${link?`<a class="btn-sub linkbtn" href="${esc(url(link))}">${link==='u00'?'マイページ登録をひらく':link==='u01'?'求人一覧をひらく':'応募状況・出退勤をひらく'}</a>`:''}${urgent?`<button class="btn-sub" type="button" id="ask-chat">トークにもどって書く</button>`:''}<p class="ask-hs">これで大丈夫なら、送らなくてOKだよ。</p></div>`:'';
    shell2(T,`<div class="ask ${C2().col}">${mon(hint?'わかったよ！<br>まずはこれを<br>見てみてね。':'わかったよ！<br>くわしく書くと、<br>お返事が<br>早くなるよ。')}${dots(4)}${crumb()}${hintBox}
      <form id="ask-f"><div class="fld"><label for="ask-t">${hint?'それでも聞きたいことがあれば':'くわしく教えてね'}<span class="opt">書かなくてもOK</span></label><textarea id="ask-t" maxlength="400" rows="4" placeholder="${o[0]==='そのほか'?'例：〇〇について知りたいです':'例：いつ・どこで・どうなったか など'}"></textarea><small class="ask-cnt"><span id="ask-n">0</span>/400</small></div>
      <button class="btn-main ask-send" type="submit">この内容で質問を送る</button></form>
      <p class="ask-note">お返事は、このLINEのトークに届くよ。営業時間：平日・土 9:00〜16:00、20:00〜23:00（日曜休み）</p>${back}</div>`);
    const ta=document.getElementById('ask-t');ta.oninput=()=>{document.getElementById('ask-n').textContent=ta.value.length};
    const ch=document.getElementById('ask-chat');if(ch)ch.onclick=closeApp;
    document.getElementById('ask-back').onclick=()=>fade(t.o.length===1?s2:(st.c==='navi'&&t.k==='use'&&o[0]==='どこに何があるかわからない'?sN1:s3));
    document.getElementById('ask-f').onsubmit=async e=>{e.preventDefault();if(moving)return;
      const text=ta.value.trim(),c=C2();
      busy(true,'送信しています…');
      let r;try{r=await call('askSend',{cat:c.k,topic:t.k,detail:o[0],text,area:AREA})}catch(er){busy(false);return toast(er.message||'送れませんでした')}
      busy(false);
      /* トークにも質問を残す（担当がトークでお返事しやすいように）。LINEの外・使えないときは何もしない */
      if(!TEST&&typeof liff!=='undefined'){try{if(liff.isInClient&&liff.isInClient()&&liff.getContext&&liff.getContext()&&/utou|room|group/.test(liff.getContext().type||''))await liff.sendMessages([{type:'text',text:('【質問】'+c.name+'｜'+t.name+'｜'+o[0]+(text?'\n'+text:'')).slice(0,1000)}])}catch(_){}}
      fade(()=>shell2(T,`<div class="ask ${c.col}"><div class="ask-done"><div class="done-ic">${CHECK}</div><b>質問を送ったよ！</b><p>担当から、このLINEのトークで順番にお返事するね。<br>少しだけ待っていてね。</p><p class="ask-crumb">${esc(c.name)} › ${esc(t.name)} › ${esc(o[0])}</p></div>
        <button class="btn-main" type="button" onclick="closeApp()">LINEにもどる</button><p class="center"><button class="btn-sub" type="button" id="ask-more">ほかにも質問する</button></p></div>`));
      setTimeout(()=>{const m=document.getElementById('ask-more');if(m)m.onclick=()=>fade(s1)},260);
    };};
  s1();
}

/* ===================== 起動 ===================== */
const PAGES = APP === 'client' ? { c01, c02, c03, c04, c05, c07 } : { u01, u00, u03, u05, u06: u05, checkin: u05, survey, ask };
/* 画面を移るリンク（メニュー・「応募者を見る」など）を押したら、次の画面が出るまで「読み込み中」を出す */
document.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a || a.target === '_blank' || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
  if ((a.getAttribute('href') || '').charAt(0) === '#' || !/^https?:$/.test(a.protocol)) return;
  busy(true, '読み込み中…');
});
window.addEventListener('pageshow', () => busy(false));
(async () => {
  try {
    if (TEST) {
      C.q = new URLSearchParams(CFG.query || ''); C.page = CFG.page || ''; initArea();
      /* テスト用画面の上に、LINEのリッチメニューの代わりになるボタンを出す（URLを打たずに画面を行き来できる） */
      const menu = APP === 'client'
        ? [['c01', 'パートナー登録'], ['c02', '依頼する'], ['c03', '依頼状況'], ['c05', '無料相談']]
        : [['u01', '求人一覧'], ['u00', 'マイページ登録'], ['u05', '応募状況・出退勤'], ['survey', 'アンケート'], ['ask', '質問する']];
      /* 誰として操作するかを切り替える（別の会社・別の人として試すため） */
      const who = APP === 'client' ? 'パートナー' : 'メンバー', pre = APP === 'client' ? 'TEST-CLIENT-' : 'TEST-USER-';
      const swap = n => { const q = new URLSearchParams(CFG.query || ''); q.set('page', C.page || Object.keys(PAGES)[0]); q.set('uid', pre + n); q.delete('edit'); return CFG.baseUrl + '?' + q.toString(); };
      document.getElementById('test').innerHTML = `<div class="test">テスト用画面（LINE接続前）｜いまの${who}：<b>${esc(CFG.uid)}</b></div>`
        + `<nav class="testwho" aria-label="${who}を切り替え"><span>${who}を切り替え：</span>${[1, 2, 3, 4, 5].map(n => `<a href="${esc(swap(n))}" ${CFG.uid === pre + n ? 'aria-current="true"' : ''}>${who}${n}</a>`).join('')}</nav>`
        + `<nav class="testmenu" aria-label="テスト用メニュー">${menu.map(([pg, label]) => `<a href="${esc(url(pg))}" ${pg === C.page ? 'aria-current="page"' : ''}>${label}</a>`).join('')}</nav>`;
    } else {
      if (!CFG.gasUrl || !CFG.liff || !CFG.liff[APP]) { app.innerHTML = '<main class="liff"><div class="ngbox">config.js の gasUrl と LIFF ID が設定されていません。</div></main>'; return; }
      await liff.init({ liffId: CFG.liff[APP] });
      if (!liff.isLoggedIn()) { liff.login({ redirectUri: location.href }); return; }
      ID_TOKEN = liff.getIDToken();
      if (!ID_TOKEN) throw new Error('LINEの情報を取得できませんでした。LIFFアプリのスコープに openid を設定してください。');
      C.q = new URLSearchParams(location.search); C.page = C.q.get('page') || ''; initArea();
    }
    (PAGES[C.page] || Object.values(PAGES)[0])();
  } catch (e) {
    app.innerHTML = `<main class="liff"><div class="ngbox">${esc(e.message || e)}</div></main>`;
  }
})();
