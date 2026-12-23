const $=id=>document.getElementById(id);
let enabled=false,selected=[],urls=[],revision='',receipts=[],previewed=false,busy=false;
const message=s=>$('status').textContent=s;
async function api(path,body){const r=await fetch(path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});const data=await r.json();if(!r.ok)throw Error(data.error||'通信に失敗しました');return data;}
function invalidate(){urls.forEach(URL.revokeObjectURL);urls=[];selected=[];receipts=[];revision='';previewed=false;$('viewer').hidden=true;$('viewer').srcdoc='';$('reserve').disabled=true;}
$('files').onchange=invalidate;
$('month').onchange=()=>{invalidate();const [y,m]=$('month').value.split('-').map(Number);if(y&&m)$('date').value=`${y}-${String(m).padStart(2,'0')}-${new Date(Date.UTC(y,m,0)).getUTCDate()}T00:00`;};
function lock(value){busy=value;for(const id of ['files','month','date','preview','save','reserve'])$(id).disabled=value;$('reserve').disabled=value||!enabled||!previewed;}
$('preview').onclick=async()=>{invalidate();lock(true);try{
 if(!/^20\d\d-(0[1-9]|1[0-2])$/.test($('month').value))throw Error('号の年月を指定してください');
 const files=Array.from($('files').files);if(!files.length||files.length>300)throw Error('1〜300ページを選んでください');
 const numbered=files.map(file=>{const m=file.name.match(/^p-(\d+)\.webp$/i);if(!m)throw Error('ファイル名は p-01.webp の形式にしてください');return {file,n:Number(m[1])};}).sort((a,b)=>a.n-b.n);
 if(numbered.some((x,i)=>x.n!==i+1))throw Error('ページ番号の重複または抜けがあります');
 if(files.some(f=>f.size>10*1024*1024)||files.reduce((n,f)=>n+f.size,0)>150*1024*1024)throw Error('画像の容量上限を超えています');
 for(const {file} of numbered){const url=URL.createObjectURL(file);urls.push(url);const image=new Image();image.src=url;await image.decode();}
 selected=numbered.map(x=>x.file);revision=crypto.randomUUID().replaceAll('-','');
 const template=await (await fetch('/preview.html')).text();
 const [year,month]=$('month').value.split('-').map(Number);
 const cfg={site:{title:'月刊身仕度'},issues:[{id:$('month').value,label:`${year}年${month}月号`,pages:selected.length,latest:true}],previewPages:urls};
 $('viewer').srcdoc=template.replace('/*EDITOR_CONFIG*/','window.MIJITAKU_CONFIG='+JSON.stringify(cfg).replaceAll('<','\\u003c')+';');$('viewer').hidden=false;previewed=true;message(`${selected.length}ページの誌面を読み込みました。`);
 }catch(e){invalidate();message(e.message);}finally{lock(false);}};
$('reserve').onclick=()=>{if(!previewed||!enabled)return;const when=new Date($('date').value+':00+09:00');if(!Number.isFinite(+when)||+when<=Date.now())return message('未来の公開日時を指定してください');$('summary').textContent=`${$('month').value}号・${selected.length}ページ / ${$('date').value.replace('T',' ')}（日本時間）`;$('confirm').showModal();};
$('close').onclick=()=>$('confirm').close();
const base64=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
$('save').onclick=async()=>{if(busy)return;$('confirm').close();lock(true);try{
 for(let i=0;i<selected.length;i++){message(`画像を保存しています ${i+1} / ${selected.length}`);if(!receipts[i])receipts[i]=(await api('/api/uploads',{revision,page:i+1,content:await base64(selected[i])})).receipt;}
 await api('/api/reservations',{revision,issueId:$('month').value,publishAt:new Date($('date').value+':00+09:00').toISOString(),images:receipts});message('予約を保存しました。');invalidate();await refresh();
 }catch(e){message(e.message+'\n通信が途切れた場合は、一覧を更新して保存結果を確認してください。');}finally{lock(false);}};
const labels={reserved:'予約中',processing:'公開反映待ち',published:'公開済み',cancelled:'取消済み',failed:'失敗'};
async function refresh(){try{const data=await api('/api/reservations');enabled=data.enabled;$('jobs').replaceChildren();for(const j of data.jobs){const li=document.createElement('li');li.textContent=`${j.issueId} / ${labels[j.status]} / ${new Date(j.publishAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})}（日本時間）${j.error?' / '+j.error:''}`;if(enabled&&['reserved','processing'].includes(j.status)){for(const [action,label] of [['publish-now','今すぐ公開'],...(j.status==='reserved'?[['cancel','取消']]:[])]){const b=document.createElement('button');b.textContent=label;b.onclick=async()=>{if(!confirm(`${j.issueId}を「${label}」しますか？`))return;b.disabled=true;try{await api(`/api/reservations/${j.revision}/${action}`,{});await refresh();message(action==='publish-now'?'公開処理を依頼しました。反映まで時間がかかることがあります。':'予約を取り消しました。');}catch(e){message(e.message);b.disabled=false;}};li.append(b);}}$('jobs').append(li);}if(!enabled)message('ログイン済みです。予約保存は動作確認が終わるまで停止しています。');else if(['接続を確認しています。','ログイン済みです。予約保存は動作確認が終わるまで停止しています。'].includes($('status').textContent))message('ログイン済みです。誌面と公開日時を指定してください。');$('reserve').disabled=!enabled||!previewed||busy;}catch(e){message(e.message);}}
$('refresh').onclick=refresh;refresh();
