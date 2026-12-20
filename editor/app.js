import {changeTextSize} from './text-size.js?v=52';
import {createInlineEditor} from './inline-editor.js?v=57';
import {DEFAULT_PAGE_SETTINGS,normalizePageSettings,pageGeometry,applyPageSettings} from './page-settings.js?v=57';
import {saveDraft,readDraft,readRecovery,readBackupAction,saveBackupAction,commitRestoration,backupFilename,makeProject,validateProject,bytesToBase64,base64ToBytes} from './storage.js?v=56';
import {createWebZip} from './web-export.js?v=57';
import {glyphPosition,italicMatrix,paginate,pageSvg,missingCharacters,createPdf,graphemes,prefaceLength,plainText,textUnits,rubyMatches} from './layout.js?v=63';
import {buildBook,moveItem,imageSvg,readImageFile} from './book.js?v=63';
import {readPdfFile,restorePdfSizes} from './pdf-import.js?v=21';
const $=id=>document.getElementById(id);
let font,fontBytes,proof,currentPage=0,busy=false,objectUrl,revision=0,pdfFile,sharing=false,pdfOutput=null;
let webFile=null,webUrl=null;
let clearedProject=null;
let recoveryProject=null,backupSnapshotAt=null;
let temporaryMode=false,recoveryTemporary=false;
const temporaryNotice='一時的に開いています。自動保存はされません。閉じる前に「バックアップを保存」で保存してください。';
let previewMode='single',proofStartSide='odd';
let draftReady=false,draftDirty=false,draftTimer=null,draftChain=Promise.resolve(),draftVersion=0,customFont=null,currentFontName='ZENオールド明朝',backupFile=null,backupUrl=null;
let pageSettings={...DEFAULT_PAGE_SETTINGS},settingsDraft=null,settingsItemId=null;
const pageFields=['top','bottom','inner','outer'];
function closePageSettings(){settingsDraft=null;settingsItemId=null;$('page-settings-panel').hidden=true;$('open-page-settings').setAttribute('aria-expanded','false');}
function loadPageSettingsDraft(){
  const scope=$('page-scope').value,item=selectedItem();settingsItemId=item?.id;
  settingsDraft={...(item?.pageSettings||pageSettings)};
  if(scope==='selected'&&item?.kind==='pdf'){
    const first=item.pdf.pages[0];
    settingsDraft={...pageSettings,...(item.pdfRatio||(item.pdfFit==='cover'?pageSettings:{mode:'free',ratioWidth:1,ratioHeight:(first.pageHeight||first.height)/(first.pageWidth||first.width)}))};
  }
  renderPageSettings();
}
function renderPageSettings(){
  if(!settingsDraft)return;
  const scope=$('page-scope').value,selected=selectedItem(),targets=items.filter(i=>scope==='all'||(scope==='without-pdf'?i.kind!=='pdf':i.id===settingsItemId));
  const pdfOnly=targets.length>0&&targets.every(i=>i.kind==='pdf');
  $('margin-fields').disabled=pdfOnly;
  for(const key of pageFields)$('margin-'+key).disabled=pdfOnly;
  $('page-target-info').textContent=scope==='selected'?`対象：${selected?.title||'タイトル未入力'}（この項目の全ページ）${pdfOnly?' ／ PDFの比率のみ変更':''}`:`対象：${targets.length}項目${pdfOnly?' ／ PDFの比率のみ変更':''}`;
  $('page-mode').value=settingsDraft.mode;$('free-ratio').hidden=settingsDraft.mode!=='free';
  for(const [id,key] of [['ratio-width','ratioWidth'],['ratio-height','ratioHeight'],...pageFields.map(k=>['margin-'+k,k])]){
    const field=$(id);field.value=String(Number(settingsDraft[key].toFixed(pageFields.includes(key)?1:3)));field.dataset.savedValue=field.value;
  }
  $('page-settings-error').hidden=true;updatePageInfo();
}
function readPageControls(){
  if(!settingsDraft)throw new Error('設定を開いてください。');
  const next={...settingsDraft,mode:$('page-mode').value};
  const pairs=[...($('page-mode').value==='free'?[['ratio-width','ratioWidth'],['ratio-height','ratioHeight']]:[]),...($('margin-fields').disabled?[]:pageFields.map(k=>['margin-'+k,k]))];
  for(const [id,key] of pairs){const field=$(id);if(field.value!==field.dataset.savedValue){next[key]=field.value.trim()===''?NaN:Number(field.value);if(pageFields.includes(key)&&Number.isFinite(next[key]))next[key]=Math.round(next[key]*10)/10;}}
  return normalizePageSettings(next);
}
function updatePageInfo(){
  try{const s=readPageControls();$('page-settings-info').textContent=s.mode==='silver'?'白銀比（1：√2）':`幅：高さ＝${$('ratio-width').value}：${$('ratio-height').value}`;$('page-settings-error').hidden=true;}
  catch(error){$('page-settings-error').textContent=error.message;$('page-settings-error').hidden=false;}
}
function commitPageSettings(){
  if(busy||!settingsDraft)return;
  try{
    saveCurrent();const value=readPageControls(),scope=$('page-scope').value;
    const candidates=applyPageSettings(items,{scope,selectedId:settingsItemId,settings:value});
    // Verify completed items before committing; unfinished manuscripts can remain drafts.
    const ready=candidates.filter(i=>i.kind==='text'?i.body.trim():i.kind==='toc'?i.entries.some(e=>e.title?.trim()):true);
    if(ready.length)buildBook(ready,{font,resolveFont:resolveItemFont,startSide:$('start-side').value,pageSettings});
    items=candidates;if(scope!=='selected')pageSettings={...value};
    closePageSettings();invalidate();
    if(ready.length===items.length)typeset(false);
    message('指定した範囲に適用しました。PDFには比率だけを反映しています。');
  }catch(error){$('page-settings-error').textContent=error.message;$('page-settings-error').hidden=false;}
}
$('open-page-settings').addEventListener('click',()=>{if(busy)return;if(settingsDraft){closePageSettings();return;}$('page-settings-panel').hidden=false;$('open-page-settings').setAttribute('aria-expanded','true');loadPageSettingsDraft();});
$('cancel-page-settings').addEventListener('click',closePageSettings);
$('page-scope').addEventListener('change',loadPageSettingsDraft);
$('page-mode').addEventListener('change',()=>{$('free-ratio').hidden=$('page-mode').value!=='free';updatePageInfo();});
for(const id of ['ratio-width','ratio-height',...pageFields.map(k=>'margin-'+k)])$(id).addEventListener('input',updatePageInfo);
$('apply-page-settings').addEventListener('click',commitPageSettings);
$('reset-page-settings').addEventListener('click',()=>{if(busy)return;settingsDraft={...DEFAULT_PAGE_SETTINGS};renderPageSettings();$('page-settings-info').textContent='初期設定を表示しています。「適用する」で確定します。';});

let serial=1;
const newText=()=>({id:'item-'+serial++,kind:'text',title:'',author:'',body:'',indent:true,combineDigits:true,autoPunctuationSpace:false});
let items=[newText()],selectedId=items[0].id;
const selectedItem=()=>items.find(i=>i.id===selectedId);
function saveCurrent(){const item=selectedItem();if(item?.kind==='text')Object.assign(item,inputs());}
function renderList(){
  const list=$('book-list');list.replaceChildren();
  items.forEach((item,index)=>{
    const li=document.createElement('li');li.className='book-row'+(item.id===selectedId?' selected':'');
    const select=document.createElement('button');select.type='button';select.className='item-select';select.dataset.action='select';select.dataset.id=item.id;select.setAttribute('aria-current',item.id===selectedId?'true':'false');
    const name=document.createElement('span');name.className='item-name';name.textContent=`${String(index+1).padStart(2,'0')}　${item.title|| (item.kind==='text'?'タイトル未入力':'画像ページ')}`;
    const detail=document.createElement('span');detail.className='item-detail';const section=proof?.sections.find(s=>s.id===item.id);detail.textContent=(item.kind==='pdf'?`${item.tocInclude===false?'作品外PDF（目次なし）':'作品PDF'}・${item.pdf.pages.length}ページ`+(item.author?'・'+item.author:''):item.kind==='toc'?'目次':item.kind==='text'?(item.layout==='reader'?'読者寄稿':item.layout==='afterword'?'あとがき':'本文')+(item.author?'・'+item.author:''):item.kind==='blank'?'白紙・1ページ（目次なし）':'画像')+(section?`・${section.start}〜${section.start+section.count-1}ページ`:'');select.append(name,detail);li.append(select);
    const controls=document.createElement('div');controls.className='item-controls';
    for(const [action,label,glyph,disabled] of [['up','前へ移動','↑',index===0],['down','後ろへ移動','↓',index===items.length-1],['remove','削除','削除',false]]){
      const button=document.createElement('button');button.type='button';button.dataset.action=action;button.dataset.id=item.id;button.setAttribute('aria-label',`${item.title||'ページ'}を${label}`);button.textContent=glyph;button.disabled=busy||disabled;controls.append(button);
    }
    select.disabled=busy;li.append(controls);list.append(li);
  });
  $('preview-button').textContent=items.length>1?'並び順で確認':'縦書きで確認';
}
let inlineEditor;
function renderEditor(){
  closePageSettings();syncFontChoice();
  const item=selectedItem();const image=item?.kind==='image',toc=item?.kind==='toc',pdf=item?.kind==='pdf',blank=item?.kind==='blank';$('manuscript-form').hidden=image||toc||pdf||blank;$('blank-editor').hidden=!blank;$('image-editor').hidden=!image;$('toc-editor').hidden=!toc;$('pdf-editor').hidden=!pdf;if(toc)renderToc();
  $('input-heading').textContent=toc?'目次を作る':image?'画像を入れる':item?.layout==='reader'?'読者寄稿を入れる':item?.layout==='afterword'?'あとがきを入れる':'原稿を入れる';
  if(blank)$('input-heading').textContent='白紙ページ';
  if(pdf){const extra=item.tocInclude===false;$('input-heading').textContent=extra?'作品外PDFを入れる':'PDF作品を入れる';$('pdf-kind').value=extra?'extra':'work';$('pdf-fit').value=item.pdfFit||'contain';$('pdf-title').value=item.title;$('pdf-author').value=item.author||'';$('pdf-description').textContent=`${item.pdf.name}・全${item.pdf.pages.length}ページ`;$('pdf-toc-help').textContent=(extra?'このPDFは目次の自動取り込みから除外します。':'このPDFは1作品として、タイトルと作者名を目次に取り込みます。')+' すでに作った目次へ反映するには、目次の「並べた作品から取り込む」を押してください。';document.querySelector('label[for="pdf-title"]').textContent=extra?'一覧に表示する名前':'作品タイトル（一覧・目次用）';$('pdf-author').closest('.field').hidden=extra;}
  $('afterword-help').hidden=item?.layout!=='afterword';
  $('reader-fields').hidden=item?.layout!=='reader';$('preface').value=item?.preface||'';updatePrefaceCount();
  $('title').maxLength=1000;
  if(image){$('image-title').value=item.title;$('image-fit').value=item.fit;$('image-description').textContent=`${item.image.name}・${item.image.width} × ${item.image.height}px。1枚を1ページにします。`;}
  else if(item?.kind==='text'){for(const id of ['title','author','body'])$(id).value=item[id];$('indent').checked=item.indent;$('combine-digits').checked=item.combineDigits;if($('punctuation-space'))$('punctuation-space').checked=item.autoPunctuationSpace===true;}
  $('char-count').textContent=image?'':graphemes(plainText($('body').value||'').replace(/\s/g,'')).length.toLocaleString('ja')+'字';
  inlineEditor?.render();
}
function selectItem(id){saveCurrent();selectedId=id;scheduleDraft();renderEditor();renderList();if(proof){const index=proof.pages.findIndex(p=>p.itemId===id);if(index>=0){currentPage=index;showPage();}}}
function message(text,error=false){$('status').textContent=text;$('status').classList.toggle('error',error);}
function setBusy(value){busy=value;$('undo-import').disabled=value;$('preview-button').disabled=value||!font;$('sample-button').disabled=value;$('export').disabled=value||!proof;$('export-web').disabled=value||!proof;$('font-file').disabled=value;$("font-choice").disabled=value;$("italic-font-choice").disabled=value;for(const control of document.querySelectorAll('.page-settings input,.page-settings select,.page-settings button'))control.disabled=value||(!value&&$('margin-fields').disabled&&control.id.startsWith('margin-'));for(const id of ['import-project','backup-project','save-draft','clear-project','undo-clear','add-blank','blank-preview','add-toc','toc-import','toc-add','toc-preview','add-text','add-reader','add-image','add-afterword','replace-image','image-preview','add-pdf','replace-pdf','pdf-preview','pdf-title','pdf-author','pdf-kind','pdf-fit'])$(id).disabled=value;renderList();if(selectedItem()?.kind==='toc')renderToc();}
function inputs(){return {preface:$('preface').value,title:$('title').value,author:$('author').value,body:$('body').value,indent:$('indent').checked,startSide:$('start-side').value,combineDigits:$('combine-digits').checked,autoPunctuationSpace:$('punctuation-space')?.checked===true};}
function updatePrefaceCount(){$('preface-count').textContent=prefaceLength($('preface').value)+' / 150文字';}
function invalidate(){clearLayoutCheck();saveCurrent();scheduleDraft();updatePrefaceCount();revision++;proof=null;pdfFile=null;$('export').disabled=true;$('export-web').disabled=true;$('download-area').hidden=true;$('web-download-area').hidden=true;webFile=null;$('proof-note').textContent='内容を変更しました。「並び順で確認」で更新してください。';$('page-info').textContent='変更は未反映';$('char-count').textContent=graphemes(plainText($('body').value).replace(/\s/g,'')).length.toLocaleString('ja')+'字';renderList();}
function showPage(){
  if(!proof)return;
  const area=$('paper-area'),spread=previewMode==='spread',range=previewRange(currentPage,proof.pages.length,proofStartSide,spread);
  area.classList.toggle('is-spread',spread);area.replaceChildren();
  const draw=index=>{
    const figure=document.createElement('figure');figure.className='preview-leaf';
    if(index<0||index>=proof.pages.length){figure.classList.add('outside-page');figure.setAttribute('aria-label','範囲外・出力されません');const blank=document.createElement('div');blank.className='blank-leaf';blank.textContent='範囲外';figure.append(blank);return figure;}
    const page=proof.pages[index];figure.innerHTML=page.kind==='image'?imageSvg(page):pageSvg(page,font,{label:`${page.itemTitle} ${index+1}ページ目`});
    const caption=document.createElement('figcaption');caption.textContent=`${index+1}ページ・${page.itemTitle}`;figure.append(caption);return figure;
  };
  if(spread){area.append(draw(range.left),draw(range.right));}else area.append(draw(currentPage));
  $('page-info').textContent=`${range.start+1}${range.end!==range.start?'〜'+(range.end+1):''} / ${proof.pages.length} ページ`;
  $('previous').disabled=range.start===0;$('next').disabled=range.end===proof.pages.length-1;
  for(const [id,text] of [['previous','前'],['next','次']]){const label=text+'の'+(spread?'見開き':'ページ');$(id).setAttribute('aria-label',label);$(id).title=label;}
}
function previewRange(index,total,startSide,spread){
  if(!spread)return {start:index,end:index,left:index,right:index};
  const odd=(index+(startSide==='even'?1:0))%2===0;
  const left=odd?index:index+1,right=left-1;
  return {left,right,start:Math.max(0,right),end:Math.min(total-1,left)};
}
$('preview-mode').addEventListener('change',()=>{previewMode=$('preview-mode').value;document.querySelector('main').classList.toggle('spread-preview',previewMode==='spread');$('spread-help').hidden=previewMode!=='spread';showPage();});
function insertPunctuationSpaces(text){
  // Keep source markup intact; ruby readings and combined glyphs are indivisible.
  textUnits(text);
  const rubyByStart=new Map(rubyMatches(text).map(match=>[match.index,match]));
  const units=[];
  for(let i=0;i<text.length;){
    const sizeTag=text.slice(i).match(/^\[Q=[0-9]+(?:\.[0-9]+)?\]|^\[\/Q\]/u);
    if(sizeTag){i+=sizeTag[0].length;if(sizeTag[0]==='[/Q]'&&units.length)units.at(-1).end=i;continue;}
    const ruby=rubyByStart.get(i),combined=text.slice(i).match(/^\[\[([^\[\]\n]+)\]\]/u);
    if(ruby){i+=ruby[0].length;units.push({text:ruby[1],end:i});continue;}
    if(combined){i+=combined[0].length;units.push({text:combined[1],end:i});continue;}
    const char=String.fromCodePoint(text.codePointAt(i));i+=char.length;
    if(/[｛{]/u.test(char))continue;
    if(/[｝}]/u.test(char)){if(units.length)units.at(-1).end=i;continue;}
    units.push({text:char,end:i});
  }
  const positions=[];
  const noSpaceBefore=/^[\s!?！？‼⁇⁈⁉、。，．・：；）)\]｝}〕〉》」』】〙〗〟’”｠»ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶー〜～…‥]/u;
  for(let i=0;i<units.length-1;i++){
    if(/[!?！？‼⁇⁈⁉]$/u.test(units[i].text)&&!noSpaceBefore.test(units[i+1].text))positions.push(units[i].end);
  }
  for(let i=positions.length-1;i>=0;i--)text=text.slice(0,positions[i])+'　'+text.slice(positions[i]);
  return text;
}
function typeset(scroll=false){
  if(!font&&items.some(i=>i.kind!=='image')){message('フォントの準備が終わるまでお待ちください。');return null;}
  try{
    saveCurrent();
    const prepared=items.map(item=>item.kind==='text'&&item.autoPunctuationSpace
      ?{...item,body:insertPunctuationSpaces(item.body),preface:insertPunctuationSpaces(item.preface||'')}:item);
    // Spacing is now manuscript text, so do not add virtual spaces during layout.
    const next=buildBook(prepared.map(item=>({...item,autoPunctuationSpace:false})),{font,resolveFont:resolveItemFont,startSide:$('start-side').value,pageSettings});
    const changed=prepared.some((item,index)=>item!==items[index]&&(item.body!==items[index].body||item.preface!==(items[index].preface||'')));
    if(changed){
      items=prepared;renderEditor();updatePrefaceCount();revision++;scheduleDraft();
    }
    proof=next;renderLayoutCheck(proof);proofStartSide=$('start-side').value;currentPage=Math.max(0,proof.pages.findIndex(p=>p.itemId===selectedId));showPage();$('export').disabled=busy;$('export-web').disabled=busy;renderList();
    $('proof-note').textContent=`${proof.sections.length}作品・全${proof.pages.length}ページ`;
    $('download-area').hidden=true;$('web-download-area').hidden=true;webFile=null;pdfFile=null;message('組版できました。ページを確認してPDFを作れます。');
    if(scroll&&window.innerWidth<=760)$('preview-heading').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
    return proof;
  }catch(error){clearLayoutCheck();proof=null;$('export').disabled=true;$('export-web').disabled=true;message(error.message,true);return null;}
}
async function loadFont(bytes,name,custom=false){
  const candidate=window.fontkit.create(new Uint8Array(bytes));
  if(!candidate.layout||!candidate.unitsPerEm)throw new Error('このフォント形式は使えません。TTFまたはOTFを選んでください。');
  if(!candidate.hasGlyphForCodePoint('あ'.codePointAt(0)))throw new Error('日本語の文字を含むフォントを選んでください。');
  font=candidate;fontBytes=new Uint8Array(bytes);currentFontName=name;customFont=custom?{name,data:bytesToBase64(fontBytes)}:null;$('font-name').textContent=`使用フォント：${name}`;invalidate();
  syncFontChoice();
}
const fontCache=new Map();
async function prepareFont(choice,data){
  const key=choice==='custom'?data?.data:choice;
  if(!key)throw new Error('読み込んだフォントがありません。');
  if(fontCache.has(key))return fontCache.get(key);
  let bytes;
  if(choice==='custom')bytes=base64ToBytes(data.data);
  else{const response=await fetch('assets/'+(choice==='gothic'?'ZenKakuGothicAntique-Regular.ttf':'ZenOldMincho-Regular.ttf'));if(!response.ok)throw new Error('フォントを読み込めませんでした。');bytes=new Uint8Array(await response.arrayBuffer());}
  const parsed=window.fontkit.create(bytes);if(!parsed.layout||!parsed.hasGlyphForCodePoint(12354))throw new Error('日本語フォントを選んでください。');
  parsed.sourceBytes=bytes;fontCache.set(key,parsed);return parsed;
}
function resolveItemFont(item){
  const choice=item.fontChoice||'legacy';
  const base=choice==='legacy'?font:fontCache.get(choice==='custom'?item.fontData?.data:choice);
  if(!base)throw new Error('フォントの準備中です。');
  const result=Object.create(base);result.sourceBytes=base.sourceBytes||fontBytes;
  result.bodyScale=choice==='gothic'||(choice==='legacy'&&currentFontName==='ZEN角ゴシック Antique')?21/22:1;
  result.italicFont=item.italicFont&&item.italicFont!=='same'?fontCache.get(item.italicFont):base;
  return result;
}
function syncFontChoice(){
  const item=selectedItem(),choice=item?.fontChoice||'legacy';
  $('font-choice').value=choice==='legacy'?(currentFontName==='ZENオールド明朝'?'mincho':currentFontName==='ZEN角ゴシック Antique'?'gothic':'custom'):choice;
  $('italic-font-choice').value=item?.italicFont||'same';
  const basePt=item?.layout==='afterword'?20:22;
  const standardPt=basePt*($('font-choice').value==='gothic'?21/22:1);
  $('standard-size-info').textContent='本文の標準：約'+(standardPt*101.6/72).toFixed(1)+'Q（'+(item?.layout==='afterword'?'あとがき・':'')+($('font-choice').value==='gothic'?'ゴシック':$('font-choice').value==='mincho'?'明朝':'読み込んだフォント')+'）';

  $('font-name').textContent='この作品の基本フォント：'+({mincho:'ZENオールド明朝',gothic:'ZEN角ゴシック Antique',custom:item?.fontData?.name||currentFontName}[$('font-choice').value]);
}
for(const id of ['font-choice','italic-font-choice'])$(id).addEventListener('change',async()=>{
  if(busy)return;const item=selectedItem(),choice=$(id).value;if(!item||item.kind!=='text')return;
  setBusy(true);
  try{if(choice!=='same')await prepareFont(choice,item.fontData);item[id==='font-choice'?'fontChoice':'italicFont']=choice;invalidate();syncFontChoice();message('この作品のフォントを変更しました。プレビューを更新してください。');}
  catch(error){syncFontChoice();message(error.message,true);}finally{setBusy(false);}
});
$('manuscript-form').addEventListener('submit',event=>{event.preventDefault();if(!busy)typeset(true);});
$('image-preview').addEventListener('click',()=>{if(!busy)typeset(true);});
$('add-text').addEventListener('click',()=>{
  if(busy)return;saveCurrent();const current=selectedItem();
  if(!(current?.kind==='text'&&!current.title&&!current.author&&!current.body)){const item=newText();items.push(item);selectedId=item.id;}
  renderEditor();invalidate();$('title').focus();message('本文を追加しました。タイトル・作者・本文を入力してください。');
});
const blankTocEntry=()=>({title:'',author:'',reader:false});
function tocFromItems(){return items.filter(i=>(i.kind==='text'||(i.kind==='pdf'&&i.tocInclude!==false))&&i.title?.trim()).map(i=>({title:i.title,author:i.layout==='afterword'?'':i.author||'',reader:i.layout==='reader'}));}
function renderToc(){
  const item=selectedItem();if(item?.kind!=='toc')return;const host=$('toc-entries');host.replaceChildren();
  item.entries.forEach((entry,index)=>{
    const row=document.createElement('div');row.className='toc-entry';
    const heading=document.createElement('strong');heading.textContent=`${index+1}番目`;row.append(heading);
    for(const [key,labelText,max] of [['title','タイトル',54],['author','作者名',18]]){
      const label=document.createElement('label');label.textContent=labelText;
      const input=document.createElement('input');input.type='text';input.maxLength=1000;input.value=entry[key];input.dataset.index=index;input.dataset.field=key;input.disabled=busy;label.append(input);row.append(label);addCombineTools(input,labelText);
    }
    const label=document.createElement('label');label.className='check';const input=document.createElement('input');input.type='checkbox';input.checked=entry.reader;input.dataset.index=index;input.dataset.field='reader';input.disabled=busy;label.append(input,document.createTextNode('読者寄稿'));row.append(label);
    for(const [action,text,disabled] of [['up','前へ',index===0],['down','後ろへ',index===item.entries.length-1],['remove','削除',false]]){const button=document.createElement('button');button.type='button';button.textContent=text;button.dataset.index=index;button.dataset.action=action;button.disabled=busy||disabled;row.append(button);}
    host.append(row);
  });
  $('toc-add').disabled=busy||item.entries.length>=10;
}
$('add-toc').addEventListener('click',()=>{
  if(busy)return;saveCurrent();let entries=tocFromItems();if(entries.length>10){message('目次に取り込む作品は10項目以内にしてください。',true);return;}
  if(!entries.length)entries=Array.from({length:8},blankTocEntry);
  if(items.length===1&&items[0].kind==='text'&&!items[0].title&&!items[0].author&&!items[0].body&&!items[0].preface)items=[];
  const item={id:'item-'+serial++,kind:'toc',title:'目次',entries};items.push(item);selectedId=item.id;renderEditor();invalidate();message('目次を追加しました。項目の順番・タイトル・作者名を確認してください。');
});
$('toc-import').addEventListener('click',()=>{
  if(busy)return;const item=selectedItem();if(item?.kind!=='toc')return;const entries=tocFromItems();
  if(!entries.length||entries.length>10){message('タイトルのある作品を1〜10項目、先に追加してください。',true);return;}
  if(item.entries.some(e=>e.title||e.author)&&!window.confirm('目次の入力内容を、現在の作品名・作者名・順番で置き換えますか？'))return;
  item.entries=entries;renderToc();invalidate();
});
$('toc-add').addEventListener('click',()=>{const item=selectedItem();if(busy||item?.kind!=='toc'||item.entries.length>=10)return;item.entries.push(blankTocEntry());renderToc();invalidate();});
$('toc-entries').addEventListener('input',event=>{const {index,field}=event.target.dataset,item=selectedItem();if(busy||item?.kind!=='toc'||!field)return;item.entries[Number(index)][field]=field==='reader'?event.target.checked:event.target.value;invalidate();});
$('toc-entries').addEventListener('click',event=>{
  const {index,action}=event.target.dataset,item=selectedItem();if(busy||item?.kind!=='toc'||!action)return;const n=Number(index);
  if(action==='remove'){if((item.entries[n].title||item.entries[n].author)&&!window.confirm('この目次項目を削除しますか？'))return;item.entries.splice(n,1);}
  else{const next=n+(action==='up'?-1:1);if(next<0||next>=item.entries.length)return;[item.entries[n],item.entries[next]]=[item.entries[next],item.entries[n]];}
  renderToc();invalidate();
});
$('toc-preview').addEventListener('click',()=>{if(!busy)typeset(true);});
$('blank-preview').addEventListener('click',()=>{if(!busy)typeset(true);});
$('add-blank').addEventListener('click',()=>{
  if(busy)return;saveCurrent();
  if(items.length>=300){message('項目数は300以内にしてください。',true);return;}
  if(items.length===1&&items[0].kind==='text'&&!items[0].title&&!items[0].author&&!items[0].body&&!items[0].preface)items=[];
  const item={id:'item-'+serial++,kind:'blank',title:'白紙ページ'};
  const position=items.findIndex(i=>i.id===selectedId);
  items.splice(position+1,0,item);selectedId=item.id;renderEditor();invalidate();
  message('選んでいた項目の直後に白紙を1ページ挿入しました。「並び順で確認」で位置を確認できます。');
});
$('add-reader').addEventListener('click',()=>{
  if(busy)return;saveCurrent();
  const item={...newText(),layout:'reader',preface:''};
  if(items.length===1&&items[0].kind==='text'&&!items[0].title&&!items[0].author&&!items[0].body&&!items[0].preface)items=[];
  items.push(item);selectedId=item.id;renderEditor();invalidate();$('title').focus();message('読者寄稿を追加しました。前書き・タイトル・作者名・本文を入力してください。');
});
$('add-afterword').addEventListener('click',()=>{
  if(busy)return;saveCurrent();
  const item={...newText(),layout:'afterword',title:'あとがき'};
  if(items.length===1&&!items[0].title&&!items[0].author&&!items[0].body&&items[0].kind==='text')items=[];
  items.push(item);selectedId=item.id;renderEditor();invalidate();$('body').focus();
  message('あとがきを追加しました。本文と作者名を入力してください。');
});
$('book-list').addEventListener('click',event=>{
  const button=event.target.closest('button[data-action]');if(!button||busy)return;const {action,id}=button.dataset;
  if(action==='select'){selectItem(id);return;}
  saveCurrent();if(action==='remove'){
    const item=items.find(i=>i.id===id);if(!item)return;
    if((item.kind==='image'||item.title||item.body||item.author||item.preface)&&!window.confirm(`「${item.title||'このページ'}」を削除しますか？`))return;
    items=items.filter(i=>i.id!==id);if(!items.length)items=[newText()];if(!items.some(i=>i.id===selectedId))selectedId=items[0].id;renderEditor();
  }else items=moveItem(items,id,action==='up'?-1:1);
  invalidate();message('並び順を更新しました。「並び順で確認」で全体を確認できます。');
});
let imageRequest={replaceId:null};
let pdfReplaceId=null;
function choosePdf(id=null){if(busy)return;pdfReplaceId=id;$('pdf-files').value='';$('pdf-files').click();}
$('add-pdf').addEventListener('click',()=>choosePdf());
$('replace-pdf').addEventListener('click',()=>{if(selectedItem()?.kind==='pdf')choosePdf(selectedId);});
$('pdf-preview').addEventListener('click',()=>{if(!busy)typeset(true);});
$('pdf-kind').addEventListener('change',()=>{const item=selectedItem();if(busy||item?.kind!=='pdf')return;if($('pdf-kind').value==='extra')item.tocInclude=false;else delete item.tocInclude;renderEditor();invalidate();message('PDFの種類を変更しました。作成済みの目次には「並べた作品から取り込む」で反映してください。');});
for(const id of ['pdf-title','pdf-author'])$(id).addEventListener('input',()=>{const item=selectedItem();if(busy||item?.kind!=='pdf')return;item.title=$('pdf-title').value;item.author=$('pdf-author').value;invalidate();});
$('pdf-files').addEventListener('change',async event=>{
  const file=event.target.files[0];if(!file||busy)return;saveCurrent();setBusy(true);
  try{
    const pdf=await readPdfFile(file,(n,total)=>message(`PDFを読み込んでいます… ${n} / ${total} ページ`));
    const replacement=items.find(i=>i.id===pdfReplaceId);
    const item=replacement?{...replacement,pdf}:{id:'item-'+serial++,kind:'pdf',title:file.name.replace(/\.pdf$/i,'').slice(0,100),author:'',pdf};
    const empty=items.length===1&&items[0].kind==='text'&&!items[0].title&&!items[0].author&&!items[0].body&&!items[0].preface;
    const candidate=replacement?items.map(i=>i.id===replacement.id?item:i):[...(empty?[]:items),item];
    // Validate page count without rejecting unrelated unfinished manuscripts.
    const knownCount=candidate.reduce((n,i)=>n+(i.kind==='pdf'?i.pdf.pages.length:1),0);
    if(knownCount>300)throw new Error('全体を300ページ以内にしてください。');
    items=candidate;selectedId=item.id;renderEditor();invalidate();
    const result=typeset(false);if(result)message(`${pdf.pages.length}ページのPDFを追加しました。作品の位置と見開きを確認してください。`);else message('PDFは追加済みです。'+$('status').textContent,true);
  }catch(error){message(error.message||'PDFを読み込めませんでした。',true);}
  finally{setBusy(false);$('pdf-files').value='';}
});
function chooseImage(replaceId=null){if(busy)return;imageRequest={replaceId};$('image-files').multiple=!replaceId;$('image-files').value='';$('image-files').click();}
$('add-image').addEventListener('click',()=>chooseImage());
$('replace-image').addEventListener('click',()=>{const item=selectedItem();if(item?.kind==='image')chooseImage(item.id);});
$('image-files').addEventListener('change',async event=>{
  const files=Array.from(event.target.files||[]);if(!files.length)return;saveCurrent();setBusy(true);let added=0;const errors=[];
  try{
    for(const file of files){
      try{
        const image=await readImageFile(file);
        if(imageRequest.replaceId){const item=items.find(i=>i.id===imageRequest.replaceId);if(item){item.image=image;selectedId=item.id;added++;}break;}
        if(items.length===1&&items[0].kind==='text'&&!items[0].title&&!items[0].author&&!items[0].body)items=[];
        const item={id:'item-'+serial++,kind:'image',title:file.name.replace(/\.[^.]+$/,''),fit:'contain',image};items.push(item);selectedId=item.id;added++;
      }catch(error){errors.push(`${file.name}：${error.message}`);}
    }
    renderEditor();invalidate();
    if(added){const result=typeset(false);if(result)message(`${added}枚の画像を入れました。${errors.length?' 読み込めなかった画像：'+errors.join(' / '):'並び順と収め方を確認してください。'}`,errors.length>0);else message('画像は追加済みです。'+$('status').textContent,true);}
    else message(errors.join(' / '),true);
  }finally{setBusy(false);}
});
for(const id of ['image-title','image-fit'])$(id).addEventListener(id==='image-title'?'input':'change',()=>{
  const item=selectedItem();if(item?.kind!=='image')return;item.title=$('image-title').value;item.fit=$('image-fit').value;invalidate();
});
for(const id of ['title','author','body','preface'])$(id).addEventListener('input',invalidate);
for(const id of ['indent','start-side','combine-digits','punctuation-space'])$(id)?.addEventListener('change',invalidate);
function replaceTextRange(input,start,end,text,selectStart,selectEnd){
  input.value=input.value.slice(0,start)+text+input.value.slice(end);input.focus();input.setSelectionRange?.(selectStart,selectEnd);input.dispatchEvent(new window.Event('input',{bubbles:true}));
}
function combineText(input){
  if(busy)return;
  const start=input.selectionStart,end=input.selectionEnd,selected=input.value.slice(start,end);
  if(rubyAt(input,start,end)){message('ルビのある文字は、先にルビを解除してから組文字にしてください。',true);return;}
  if(!selected||graphemes(selected).length>4||/[\s\[\]]/u.test(selected)){message('横に並べたい1〜4文字を選択してください。空白・改行・括弧 [[ ]] は含められません。',true);return;}
  for(const match of input.value.matchAll(/\[\[([^\n]*?)\]\]/g))if(start<match.index+match[0].length&&end>match.index){message('すでに組文字になっています。変更する場合は一度解除してください。',true);return;}
  replaceTextRange(input,start,end,'[['+selected+']]',start+2,end+2);message('選んだ文字を組文字にしました。プレビューで確認してください。');
}
function uncombineText(input){
  if(busy)return;
  const start=input.selectionStart,end=input.selectionEnd;
  for(const match of input.value.matchAll(/\[\[([^\n]*?)\]\]/g)){
    const first=match.index,last=first+match[0].length;
    if(start>=first&&end<=last){replaceTextRange(input,first,last,match[1],first,first+match[1].length);message('手動の組文字を解除しました。数字2桁の自動処理は「組み方・フォント」で切り替えられます。');return;}
  }
  message('解除したい [[組文字]] の中にカーソルを置いてください。',true);
}
function addCombineTools(input,label){
  const bar=document.createElement('div');bar.className='combine-tools';bar.style.marginTop='8px';
  for(const [text,action] of [['組文字にする',combineText],['組文字を解除',uncombineText],['ルビを付ける',rubyText],['ルビを解除',unrubyText]]){
    const button=document.createElement('button');button.type='button';button.textContent=text;button.setAttribute('aria-label',label+'：'+text);button.addEventListener('pointerdown',event=>event.preventDefault());button.addEventListener('click',()=>action(input));bar.append(button);
  }
  input.parentElement.append(bar);
}
function rubyAt(input,start=input.selectionStart,end=input.selectionEnd){
  return rubyMatches(input.value).find(m=>start===end?start>=m.index&&start<m.index+m[0].length:start<m.index+m[0].length&&end>m.index);
}
function rubyText(input){
  if(busy)return;
  let start=input.selectionStart,end=input.selectionEnd;const existing=rubyAt(input,start,end);
  if(existing&&(start<existing.index||end>existing.index+existing[0].length)){message('ルビは1か所ずつ変更してください。',true);return;}
  const base=existing?existing[1]:input.value.slice(start,end);
  if(!base||graphemes(base).length>20||/[\s\[\]｜《》]/u.test(base)){message('ルビを付ける1〜20文字を選択してください。組文字・空白・改行は含められません。',true);return;}
  for(const m of input.value.matchAll(/\[\[([^\n]*?)\]\]/g))if(start<m.index+m[0].length&&end>m.index){message('組文字を解除してからルビを付けてください。',true);return;}
  const reading=window.prompt('「'+base+'」の読み仮名を入力してください。',existing?.[2]||'');if(reading===null)return;
  if(!reading.trim()||/[\s\[\]《》｜]/u.test(reading.trim())){message('読み仮名には空白・改行・ルビの記号を含めないでください。',true);return;}
  const marked=existing?.[0].startsWith('《')?'《'+base+'《'+reading.trim()+'》》':'｜'+base+'《'+reading.trim()+'》';
  try{textUnits(marked);}catch(error){message(error.message,true);return;}
  if(existing){start=existing.index;end=start+existing[0].length;}
  replaceTextRange(input,start,end,marked,start+1,start+1+base.length);message('ルビを付けました。プレビューで確認してください。');
}
function unrubyText(input){
  if(busy)return;const match=rubyAt(input);
  if(!match){message('解除したいルビの指定内にカーソルを置いてください。',true);return;}
  replaceTextRange(input,match.index,match.index+match[0].length,match[1],match.index,match.index+match[1].length);message('ルビを解除しました。');
}
for(const [id,label] of [['title','作品タイトル'],['author','作者名'],['preface','まえがき'],['pdf-title','PDFの目次用タイトル'],['pdf-author','PDFの目次用作者名']]){const input=$(id);input.maxLength=id==='preface'?2000:1000;addCombineTools(input,label);}
function applySelectionSize(reset=false){
  if(busy)return;
  const input=$('body');
  try{
    const result=changeTextSize(input.value,input.selectionStart,input.selectionEnd,reset?null:Number($('selection-size').value));
    textUnits(result.text);
    replaceTextRange(input,0,input.value.length,result.text,result.start,result.end);
    message(reset?'選択部分を本文の標準サイズに戻しました。プレビューで確認してください。':'選択部分の級数を変更しました。プレビューで確認してください。');
  }catch(error){message(error.message,true);}
}
for(const id of ['size-selection','unsize-selection'])$(id).addEventListener('pointerdown',event=>event.preventDefault());
$('size-selection').addEventListener('click',()=>applySelectionSize());
$('unsize-selection').addEventListener('click',()=>applySelectionSize(true));
$('ruby-selection').addEventListener('click',()=>rubyText($('body')));
$('unruby-selection').addEventListener('click',()=>unrubyText($('body')));
$('combine-selection').addEventListener('click',()=>combineText($('body')));
$('uncombine-selection').addEventListener('click',()=>uncombineText($('body')));
$('previous').addEventListener('click',()=>{if(!proof)return;const range=previewRange(currentPage,proof.pages.length,proofStartSide,previewMode==='spread');if(range.start>0){currentPage=range.start-1;showPage();}});
$('next').addEventListener('click',()=>{if(!proof)return;const range=previewRange(currentPage,proof.pages.length,proofStartSide,previewMode==='spread');if(range.end<proof.pages.length-1){currentPage=range.end+1;showPage();}});
$('sample-button').addEventListener('click',async()=>{
  if(selectedItem()?.kind!=='text')return;
  if($('body').value.trim()&&!window.confirm('入力中の原稿を試しの原稿に置き換えますか？'))return;
  setBusy(true);
  try{const response=await fetch('sample.json');if(!response.ok)throw new Error('試しの原稿を読み込めませんでした。');const sample=await response.json();for(const id of ['title','author','body'])$(id).value=sample[id];invalidate();typeset(true);}
  catch(error){message(error.message,true);}finally{setBusy(false);}
});
$('font-file').addEventListener('change',async event=>{
  const file=event.target.files[0];if(!file)return;setBusy(true);
  try{if(file.size>20*1024*1024)throw new Error('20MB以下のフォントを選んでください。');const data={name:file.name,data:bytesToBase64(new Uint8Array(await file.arrayBuffer()))};await prepareFont('custom',data);const item=selectedItem();item.fontChoice='custom';item.fontData=data;invalidate();syncFontChoice();message('フォントを切り替えました。「縦書きで確認」で更新できます。');}
  catch(error){message('フォントを読み込めませんでした。'+error.message,true);}finally{setBusy(false);}
});
function pdfName(fallback){
  const raw=($('pdf-name').value.trim()||fallback||'身仕度_本文').replace(/(?:\.pdf)+$/i,'');
  return (raw.replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g,'_').replace(/[. ]+$/g,'').slice(0,120)||'身仕度')+'.pdf';
}
function updatePdfName(){
  if(!pdfOutput||$('download-area').hidden)return;
  const name=pdfName(pdfOutput.title);
  pdfFile=typeof File==='function'?new File([pdfOutput.blob],name,{type:'application/pdf'}):null;
  $('save-link').download=name;
  $('pdf-file-info').textContent=`${name} · ${Math.max(1,Math.round(pdfOutput.blob.size/1024)).toLocaleString('ja')} KB · ${pdfOutput.pages}ページ`;
}
$('pdf-name').addEventListener('input',()=>{updatePdfName();scheduleDraft();});
$('export').addEventListener('click',async()=>{
  if(busy||!proof)return;const snapshot=proof,savedRevision=revision;setBusy(true);
  $('export').textContent='PDFを作成中…';
  try{
    const bytes=await createPdf(snapshot,fontBytes,font,window.fontkit,window.PDFLib,(page,total)=>message(`PDFを作成しています… ${page} / ${total}`));
    if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    const name=pdfName(snapshot.title);
    pdfOutput={blob:new Blob([bytes],{type:'application/pdf'}),title:snapshot.title,pages:snapshot.pages.length};
    pdfFile=typeof File==='function'?new File([bytes],name,{type:'application/pdf'}):null;
    const link=$('download-link');link.href=objectUrl;link.removeAttribute('download');
    $('save-link').href=objectUrl;$('save-link').download=name;
    let canShare=false;try{canShare=!!(pdfFile&&navigator.share&&navigator.canShare?.({files:[pdfFile]}));}catch{}
    $('share-pdf').hidden=!canShare;
    $('pdf-file-info').textContent=`${name} · ${Math.max(1,Math.round(bytes.length/1024)).toLocaleString('ja')} KB · ${snapshot.pages.length}ページ`;
    $('save-help').textContent=canShare?'「共有して保存」を押し、「ファイルに保存」を選んでください。「PDFを開く」からも共有メニューを使えます。':'「PDFを開く」を押して、PDF画面の共有メニューから「ファイルに保存」を選んでください。パソコンでは「ダウンロード」も使えます。';
    $('download-area').hidden=false;
    message(savedRevision===revision?'PDFができました。下の保存方法を選んでください。まだ端末への保存は完了していません。':'変更前の原稿でPDFを作成しました。変更後はもう一度組版してください。');
    $('download-area').scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(error){message('PDFを作れませんでした。'+error.message,true);}finally{$('export').textContent='PDFを作る';setBusy(false);}
});
$('share-pdf').addEventListener('click',async()=>{
  if(!pdfFile||sharing)return;sharing=true;$('share-pdf').disabled=true;
  try{
    // Call the native share sheet directly in this fresh tap, before any await.
    await navigator.share({files:[pdfFile]});
    message('共有画面を閉じました。「ファイルに保存」を選んだ場合は、保存先でPDFを確認してください。');
  }catch(error){
    message(error.name==='AbortError'?'共有をキャンセルしました。PDFは下のボタンからもう一度保存できます。':'共有画面を開けませんでした。「PDFを開く」から保存するか、SafariかChromeでこのページを開いてください。',error.name!=='AbortError');
  }finally{sharing=false;$('share-pdf').disabled=false;}
});
$('export-web').addEventListener('click',async()=>{
  if(busy||!proof)return;const snapshot=proof,version=revision;setBusy(true);
  $('web-download-area').hidden=true;webFile=null;$('export-web').textContent='画像を作成中…';
  try{
    const blob=await createWebZip(snapshot,font,(page,total)=>message(`サイト用画像を作成しています… ${page} / ${total}`),()=>{if(version!==revision)throw new Error('原稿が変更されました。並び順を確認して、もう一度作成してください。');});
    const name=pdfName(snapshot.title).replace(/\.pdf$/i,'_web.zip');
    webFile=typeof File==='function'?new File([blob],name,{type:'application/zip'}):null;
    if(webUrl)URL.revokeObjectURL(webUrl);webUrl=URL.createObjectURL(blob);
    $('save-web').href=webUrl;$('save-web').download=name;
    let canShare=false;try{canShare=!!(webFile&&navigator.share&&navigator.canShare?.({files:[webFile]}));}catch{}
    $('share-web').hidden=!canShare;
    $('web-file-info').textContent=`${name} · ${snapshot.pages.length}ページ · ${Math.max(1,Math.round(blob.size/1024)).toLocaleString('ja')} KB`;
    $('web-download-area').hidden=false;message('サイト用画像ができました。ZIPを保存して展開してください。');
    $('web-download-area').scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(error){message(error.message,true);}finally{$('export-web').textContent='サイト用画像を作る';setBusy(false);}
});
$('share-web').addEventListener('click',async()=>{
  if(!webFile||sharing)return;sharing=true;$('share-web').disabled=true;
  try{await navigator.share({files:[webFile]});message('共有画面を閉じました。保存先でZIPを確認してください。');}
  catch(error){message(error.name==='AbortError'?'保存をキャンセルしました。':'共有できませんでした。「ZIPをダウンロード」から保存してください。',error.name!=='AbortError');}
  finally{sharing=false;$('share-web').disabled=false;}
});
function projectSnapshot(){saveCurrent();return makeProject({pageSettings,items,selectedId,startSide:$('start-side').value,pdfName:$('pdf-name').value,font:customFont});}
function scheduleDraft(){
  if(temporaryMode){draftDirty=true;draftVersion++;$('draft-status').textContent=temporaryNotice;$('backup-area').hidden=true;return;}
  if(!draftReady)return;draftDirty=true;draftVersion++;$('draft-status').textContent='下書きを保存中…';
  clearTimeout(draftTimer);draftTimer=setTimeout(()=>flushDraft(),500);
  $('backup-area').hidden=true;
}
function flushDraft(){
  if(temporaryMode)return draftChain;
  clearTimeout(draftTimer);if(!draftReady||!draftDirty)return draftChain;
  const version=draftVersion,data=structuredClone(projectSnapshot());
  draftChain=draftChain.catch(()=>{}).then(()=>saveDraft(data)).then(()=>{
    if(version===draftVersion){draftDirty=false;$('draft-status').textContent='下書き保存済み · '+new Date().toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'});}
  }).catch(()=>{$('draft-status').textContent='下書きを保存できません。「バックアップを保存」からファイルを保存してください。';});return draftChain;
}
async function restoreProject(data,beforeApply){
  const state=validateProject(data);await restorePdfSizes(state.items,window.PDFLib);let bytes,name;
  if(state.font){bytes=base64ToBytes(state.font.data);name=state.font.name;}
  else{const r=await fetch('assets/ZenOldMincho-Regular.ttf');if(!r.ok)throw new Error('フォントを読み込めませんでした。');bytes=new Uint8Array(await r.arrayBuffer());name='ZENオールド明朝';}
  const candidate=window.fontkit.create(bytes);if(!candidate.layout||!candidate.hasGlyphForCodePoint('あ'.codePointAt(0)))throw new Error('編集データのフォントを読み込めませんでした。');
  candidate.sourceBytes=bytes;
  for(const item of state.items){if(item.fontChoice&&item.fontChoice!=='legacy')await prepareFont(item.fontChoice,item.fontData);if(item.italicFont&&item.italicFont!=='same')await prepareFont(item.italicFont);}
  if(beforeApply)await beforeApply(state);
  const wasReady=draftReady;draftReady=false;
  try{
    pageSettings=state.pageSettings;closePageSettings();font=candidate;fontBytes=bytes;currentFontName=name;customFont=state.font;items=state.items;selectedId=state.selectedId;
    serial=Math.max(0,...items.map(i=>Number(i.id.match(/^item-(\d+)$/)?.[1]||0)))+1;
    $('start-side').value=state.startSide;$('pdf-name').value=state.pdfName;$('font-name').textContent='使用フォント：'+name;
    syncFontChoice();
    renderEditor();invalidate();renderList();$('paper-area').replaceChildren();$('proof-note').textContent='下書きを復元しました。「並び順で確認」で誌面を表示できます。';
  }finally{draftReady=wasReady;}
}
$('save-draft').addEventListener('click',async()=>{
  if(!temporaryMode){scheduleDraft();flushDraft();return;}
  if(busy||sharing)return;setBusy(true);document.querySelector('main').inert=true;
  try{await commitRestoration(projectSnapshot(),recoveryProject);temporaryMode=false;recoveryTemporary=false;draftReady=true;draftDirty=false;$('temporary-warning').hidden=true;displayRecovery();$('draft-status').textContent='この端末に下書きを保存しました。自動保存を再開しました。';}
  catch(error){message('下書きを保存できませんでした。'+temporaryNotice,true);}
  finally{document.querySelector('main').inert=false;setBusy(false);}
});
function clearGeneratedFiles(){
  for(const url of [objectUrl,webUrl,backupUrl])if(url)URL.revokeObjectURL(url);
  objectUrl=webUrl=backupUrl=null;pdfFile=pdfOutput=webFile=backupFile=null;backupSnapshotAt=null;
  for(const id of ['download-area','web-download-area','backup-area'])$(id).hidden=true;
  for(const id of ['download-link','save-link','save-web','download-backup']){$(id).removeAttribute('href');$(id).removeAttribute('download');}
  for(const id of ['pdf-file-info','web-file-info','backup-info'])$(id).textContent='';
}
function resetProofDisplay(){
  currentPage=0;previewMode='single';proofStartSide=$('start-side').value;
  $('preview-mode').value='single';document.querySelector('main').classList.remove('spread-preview');$('spread-help').hidden=true;
  $('paper-area').classList.remove('is-spread');$('paper-area').replaceChildren();
  $('page-info').textContent='まだ組版していません';$('next').disabled=$('previous').disabled=true;
  for(const [id,label] of [['next','次のページ'],['previous','前のページ']]){$(id).setAttribute('aria-label',label);$(id).title=label;}
  clearGeneratedFiles();
}
async function clearProject(){
  if(busy||sharing)return;
  if(!window.confirm('制作データをクリアして、新しい号を作りますか？\n\n原稿・画像・PDF・目次・並び順・ファイル名と、この端末の下書きを空にします。フォントは引き継ぎます。\n\n必要な内容は、先に「バックアップを保存」でダウンロード保存してください。保存済みのPDF・ZIP・編集データのファイルは消えません。\n\nこのページを閉じる・再読み込みするまでは、直前のクリアを元に戻せます。'))return;
  const previous=structuredClone(projectSnapshot()),wasReady=draftReady;
  const blank={id:'item-1',kind:'text',title:'',author:'',body:'',indent:true,combineDigits:true,autoPunctuationSpace:false};
  const fresh=makeProject({items:[blank],selectedId:blank.id,startSide:'odd',pdfName:'',font:customFont});
  clearTimeout(draftTimer);draftVersion++;draftReady=false;setBusy(true);document.querySelector('main').inert=true;
  try{
    // Wait for every earlier autosave before committing the empty draft.
    await draftChain.catch(()=>{});if(!temporaryMode)await saveDraft(fresh);
    clearedProject=previous;pageSettings={...DEFAULT_PAGE_SETTINGS};closePageSettings();items=fresh.items;selectedId=blank.id;serial=2;
    $('start-side').value='odd';$('pdf-name').value='';renderEditor();invalidate();resetProofDisplay();
    for(const id of ['image-files','pdf-files','project-file','font-file'])$(id).value='';
    for(const id of ['image-title','pdf-title','pdf-author'])$(id).value='';
    for(const id of ['image-description','pdf-description'])$(id).textContent='';$('toc-entries').replaceChildren();
    draftDirty=temporaryMode;draftReady=true;$('undo-clear').hidden=$('undo-clear-help').hidden=false;
    $('draft-status').textContent=temporaryMode?temporaryNotice:'制作データをクリアしました。新しい号を作れます。';
    $('proof-note').textContent='原稿・画像・PDFを追加して「並び順で確認」を押してください。';
    message('制作データをクリアしました。フォントは引き継いでいます。');
  }catch(error){draftReady=wasReady;$('draft-status').textContent='クリアできませんでした。制作データは残しています。';message('下書きを更新できなかったため、クリアしませんでした。編集データを保存してからお試しください。',true);}
  finally{document.querySelector('main').inert=false;setBusy(false);}
}
async function undoClear(){
  if(busy||sharing||!clearedProject)return;
  if(!window.confirm('現在の編集内容を、直前のクリア前の内容に戻しますか？\nクリア後に入力した内容は置き換わります。'))return;
  setBusy(true);document.querySelector('main').inert=true;
  try{
    await flushDraft();await restoreProject(clearedProject);resetProofDisplay();draftReady=true;scheduleDraft();await flushDraft();
    if(!draftDirty){clearedProject=null;$('undo-clear').hidden=$('undo-clear-help').hidden=true;message('クリア前の制作データを戻しました。「並び順で確認」で誌面を表示できます。');}
    else message('制作データは画面に戻しましたが、下書きを保存できません。「バックアップを保存」からファイルを保存してください。',true);
  }catch(error){message('元に戻せませんでした。'+error.message,true);}
  finally{document.querySelector('main').inert=false;setBusy(false);}
}
$('clear-project').addEventListener('click',clearProject);
$('undo-clear').addEventListener('click',undoClear);
$('backup-project').addEventListener('click',()=>{
  if(busy||sharing)return;
  try{
    const data=projectSnapshot();validateProject(data);
    const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),name=backupFilename(pdfName('身仕度').replace(/\.pdf$/i,''));
    if(blob.size>250*1024*1024)throw new Error('復元できる容量は250MBまでです。取り込んだPDF・画像を軽くしてから保存してください。');
    backupSnapshotAt=data.savedAt;
    backupFile=typeof File==='function'?new File([blob],name,{type:'application/json'}):null;
    if(backupUrl)URL.revokeObjectURL(backupUrl);backupUrl=URL.createObjectURL(blob);$('download-backup').href=backupUrl;$('download-backup').download=name;
    let canShare=false;try{canShare=!!(backupFile&&navigator.share&&navigator.canShare?.({files:[backupFile]}));}catch{}
    $('share-backup').hidden=!canShare;$('backup-info').textContent=name+' · '+(blob.size/1024/1024).toFixed(1)+'MB · '+data.items.length+'項目';$('backup-area').hidden=false;
    message('バックアップを用意しました。下の共有またはダウンロードから、ファイルの保存を完了してください。');
  }catch(error){message('バックアップを作れませんでした。'+error.message,true);}
});
function displayBackupAction(record){
  if(!record||!Number.isFinite(Date.parse(record.at)))return;
  const snapshot=Number.isFinite(Date.parse(record.snapshotAt))?'（内容：'+new Date(record.snapshotAt).toLocaleString('ja-JP')+'時点）':'';
  $('backup-status').textContent='最後の書き出し操作：'+new Date(record.at).toLocaleString('ja-JP')+snapshot+'。保存の完了は、保存先でファイルを確認してください。';
}
async function recordBackupAction(snapshotAt){
  const record={at:new Date().toISOString(),snapshotAt};displayBackupAction(record);
  try{await saveBackupAction(record);}catch{$('backup-status').textContent+=' この操作時刻を端末に記録できませんでした。';}
}
$('download-backup').addEventListener('click',()=>{if(backupUrl&&backupSnapshotAt)void recordBackupAction(backupSnapshotAt);});
$('share-backup').addEventListener('click',async()=>{
  if(!backupFile||sharing)return;sharing=true;$('share-backup').disabled=true;
  const snapshotAt=backupSnapshotAt;
  try{await navigator.share({files:[backupFile]});await recordBackupAction(snapshotAt);message('共有画面を閉じました。保存先でバックアップファイルを確認してください。');}
  catch(error){message(error.name==='AbortError'?'保存をキャンセルしました。':'共有できませんでした。バックアップをダウンロードして保存してください。',error.name!=='AbortError');}
  finally{sharing=false;$('share-backup').disabled=false;}
});
$('import-project').addEventListener('click',()=>{if(!busy&&!sharing){$('project-file').value='';$('project-file').click();}});
function displayRecovery(){
  $('recovery-area').hidden=!recoveryProject;
  if(recoveryProject){const at=Date.parse(recoveryProject.savedAt);$('recovery-info').textContent='直前の復元前：'+(Number.isFinite(at)?new Date(at).toLocaleString('ja-JP')+' · ':'')+recoveryProject.items.length+'項目。'+(recoveryTemporary?'この画面を閉じるまで戻せます。':'再読み込み後も戻せます。')+'退避は最新1件で、次の復元時に更新されます。';}
}
async function restoreBackup(data){
  const previous=validateProject(projectSnapshot()),wasReady=draftReady;
  // Freeze editing, drain older writes, and persist both states before changing the screen.
  clearTimeout(draftTimer);draftReady=false;
  let openedTemporarily=false;
  try{await draftChain.catch(()=>{});await restoreProject(data,async state=>{
    try{await commitRestoration(state,previous);}
    catch(error){
      if(!window.confirm('端末への保存に失敗しました。自動保存なしで一時的に開きますか？\n\n以前の下書きは変更しません。画面上の復元前の内容は、ページを閉じるまで戻せます。\n開いた内容は、閉じる・再読み込みする前に「バックアップを保存」でファイルに保存してください。'))throw error;
      openedTemporarily=true;
    }
    recoveryProject=previous;
  });}
  catch(error){draftReady=wasReady;throw error;}
  temporaryMode=openedTemporarily;recoveryTemporary=openedTemporarily;
  $('temporary-warning').hidden=!temporaryMode;
  draftVersion++;draftDirty=temporaryMode;draftReady=true;resetProofDisplay();displayRecovery();
  clearedProject=null;$('undo-clear').hidden=$('undo-clear-help').hidden=true;
  $('draft-status').textContent=temporaryMode?temporaryNotice:'バックアップから復元し、この端末の下書きにも保存しました。';
  message(temporaryMode?temporaryNotice+'「並び順で確認」で誌面を確認できます。':'復元しました。「並び順で確認」で誌面を確認してください。間違えた場合は「復元前の状態に戻す」を押してください。',temporaryMode);
}
$('undo-import').addEventListener('click',async()=>{
  if(busy||sharing||!recoveryProject)return;
  if(!window.confirm('直前の復元前の状態に戻しますか？現在の内容も退避するので、再び切り替えられます。'))return;
  setBusy(true);document.querySelector('main').inert=true;
  try{await restoreBackup(recoveryProject);}catch(error){message('戻せませんでした。'+error.message,true);}
  finally{document.querySelector('main').inert=false;setBusy(false);if(draftDirty)scheduleDraft();}
});
$('project-file').addEventListener('change',async event=>{
  const file=event.target.files?.[0];if(!file||busy||sharing)return;
  setBusy(true);document.querySelector('main').inert=true;
  try{
    if(file.size>250*1024*1024)throw new Error('編集データは250MB以下にしてください。');
    const data=validateProject(JSON.parse(await file.text()));
    if(!window.confirm('このバックアップ（'+data.items.length+'項目）から復元しますか？現在の内容は、この端末に自動退避します。退避は最新1件です。'))return;
    await restoreBackup(data);
  }catch(error){message('復元できませんでした。'+error.message+' 退避・保存に失敗した場合は、内容を置き換えません。',true);}
  finally{document.querySelector('main').inert=false;setBusy(false);if(draftDirty)scheduleDraft();}
});
window.addEventListener('beforeunload',event=>{if(draftDirty){flushDraft();event.preventDefault();event.returnValue='';}});
window.addEventListener('pagehide',()=>flushDraft());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushDraft();});
async function init(){
  setBusy(true);let saved=null,storageError=false;
  try{saved=await readDraft();}catch{storageError=true;}
  try{
    if(saved){await restoreProject(saved);$('draft-status').textContent='保存した下書きを復元しました。';message('前回の編集内容を復元しました。');}
    else{const response=await fetch('assets/ZenOldMincho-Regular.ttf');if(!response.ok)throw new Error('フォントを読み込めませんでした。');await loadFont(await response.arrayBuffer(),'ZENオールド明朝');$('draft-status').textContent=storageError?'自動保存を使えません。「バックアップを保存」からファイルを保存してください。':'編集すると、この端末に下書きを自動保存します。';message('原稿を入れて「縦書きで確認」を押してください。');}
    draftReady=true;
    try{recoveryProject=await readRecovery();displayRecovery();displayBackupAction(await readBackupAction());}catch{$('backup-status').textContent='バックアップ書き出し記録・復元前の退避を読み込めませんでした。';}
  }catch(error){$('draft-status').textContent='下書きの読み込みに失敗しました。再読み込みしてお試しください。';message(error.message,true);}
  finally{setBusy(false);}
}
const modelContext=document.modelContext;
if(modelContext?.registerTool){
  const lifecycle=new AbortController();
  const tools=[{
    name:'set_manuscript_and_preview',title:'原稿を入れて組版する',description:'タイトル・作者・本文を画面に入力し、縦書きプレビューを更新する。PDF保存は行わない。',
    inputSchema:{type:'object',properties:{title:{type:'string',maxLength:54},author:{type:'string',maxLength:18},body:{type:'string',minLength:1,maxLength:50000}},required:['title','author','body'],additionalProperties:false},
    annotations:{readOnlyHint:false,untrustedContentHint:true},
    execute(input){if(busy||!font)throw new Error('フォントの準備中です。');if(selectedItem()?.kind!=='text')throw new Error('本文の編集画面を選んでください。');if(!input||typeof input.title!=='string'||typeof input.author!=='string'||typeof input.body!=='string')throw new Error('タイトル・作者・本文を文字列で指定してください。');const next=paginate(input);const missing=missingCharacters(next,font);if(missing.length)throw new Error('フォントにない文字があります。');for(const id of ['title','author','body'])$(id).value=input[id];invalidate();const result=typeset();if(!result)throw new Error($('status').textContent);return {pages:result.pages.length,title:result.title};}
  },{
    name:'read_typesetting_status',title:'組版の状態を確認する',description:'現在のプレビューのページ数と表示位置を確認する。原稿を変更しない。',
    inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,untrustedContentHint:true},
    execute(){return {ready:!!font,hasPreview:!!proof,pages:proof?.pages.length||0,currentPage:proof?currentPage+1:0,items:items.map(i=>({id:i.id,kind:i.kind,title:i.title})),selectedId};}
  }];
  for(const tool of tools){try{Promise.resolve(modelContext.registerTool(tool,{signal:lifecycle.signal})).catch(()=>{});}catch{}}
  window.addEventListener('pagehide',()=>lifecycle.abort(),{once:true});
}
renderEditor();renderList();init();



inlineEditor=createInlineEditor({host:$('inline-image-host'),getItem:selectedItem,isBusy:()=>busy,changed:invalidate,getFrame:pic=>{saveCurrent();const item=selectedItem();const doc=buildBook([item],{font,resolveFont:resolveItemFont,startSide:$('start-side').value,pageSettings});return doc.pages[pic.page-1]?.images?.find(i=>i.clip)?.clip;}});
inlineEditor.render();
$('inline-image-panel').addEventListener('toggle',()=>{if($('inline-image-panel').open)inlineEditor.render();});








// Check visible ink, not advance boxes: punctuation hanging inside the paper is valid.
function checkPageLayout(page,fallbackFont){
 const width=page.width||768.24,height=page.height||768.24*Math.SQRT2,tolerance=.5,found=new Set();
 const outside=b=>b.x<-tolerance||b.y<-tolerance||b.x+b.width>width+tolerance||b.y+b.height>height+tolerance;
 const intersect=(a,b)=>Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>tolerance&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>tolerance;
 const label=c=>c.role==='ruby'?'ルビ':c.role==='title'?'タイトル':c.role==='author'?'作者名':c.role==='caption'?'画像注釈':'本文';
 const ink=[];
 for(const cell of page.cells||[]){
  const f=page.font||fallbackFont,{run,scale,pad,baseline,sideways}=glyphPosition(f,cell);let pen=0;
  for(let i=0;i<run.glyphs.length;i++){
   const b=run.glyphs[i].bbox,p=run.positions[i],x=cell.x+pad+(pen+p.xOffset)*scale,y=baseline-p.yOffset*scale;pen+=p.xAdvance;
   if(!(b.maxX>b.minX&&b.maxY>b.minY))continue;
   let points=[[b.minX,b.minY],[b.minX,b.maxY],[b.maxX,b.minY],[b.maxX,b.maxY]].map(([gx,gy])=>[x+gx*scale,y-gy*scale]);
   if(sideways){const cx=cell.x+cell.size/2,cy=cell.y+cell.size/2;points=points.map(([a,b])=>[cx-(b-cy),cy+(a-cx)]);}
   if(cell.italic){const [a,b,c,d,e,f]=italicMatrix(cell);points=points.map(([x,y])=>[a*x+c*y+e,b*x+d*y+f]);}
   const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),rect={x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)};
   if(outside(rect))found.add(label(cell)+'がページ端で切れる可能性があります');
   ink.push({rect,cell});
  }
 }
 const visibleImage=r=>{const c=r.clip||{x:0,y:0,width,height},x=Math.max(r.x,c.x),y=Math.max(r.y,c.y),right=Math.min(r.x+r.width,c.x+c.width),bottom=Math.min(r.y+r.height,c.y+c.height);return {x,y,width:Math.max(0,right-x),height:Math.max(0,bottom-y)};};
 const images=(page.images||[]).map(r=>r.clip?visibleImage(r):r);
 for(const r of images)if(r.width>0&&r.height>0&&outside(r))found.add('画像の表示範囲がページ端からはみ出しています');
 // Whole-page imported images/PDFs intentionally clip or fit to their page.
 for(const a of ink.filter(x=>x.cell.role==='caption')){
  if(ink.some(b=>b.cell!==a.cell&&b.cell.role!=='caption'&&intersect(a.rect,b.rect)))found.add('画像注釈が本文・見出し・ルビと重なる可能性があります');
  if(images.some(b=>intersect(a.rect,b)))found.add('画像注釈が画像と重なる可能性があります');
 }
 return [...found];
}
function clearLayoutCheck(){const panel=document.getElementById('layout-check');if(panel){panel.replaceChildren();panel.hidden=true;}}
function renderLayoutCheck(doc){
 let panel=document.getElementById('layout-check');if(!panel){panel=document.createElement('details');panel.id='layout-check';panel.className='proof-details';document.getElementById('paper-area').before(panel);}
 panel.hidden=false;panel.replaceChildren();const summary=document.createElement('summary');panel.append(summary);let count=0,skipped=0;
 const list=document.createElement('ul');
 for(const [index,page] of doc.pages.entries()){
  if(page.kind==='image'){skipped++;continue;}
  const warnings=checkPageLayout(page,font);if(!warnings.length)continue;count+=warnings.length;
  const li=document.createElement('li'),button=document.createElement('button');button.type='button';button.textContent=`「${page.itemTitle}」作品内${page.itemPage}ページ目（全体${index+1}ページ）`;
  button.addEventListener('click',()=>{if(proof!==doc)return;currentPage=index;showPage();$('paper-area').scrollIntoView({block:'start',behavior:'smooth'});});li.append(button,document.createTextNode('：'+warnings.join('／')));list.append(li);
 }
 summary.textContent=count?`組版チェック：要確認 ${count}件`:'組版チェック：今回の検査で問題は見つかりませんでした';panel.open=count>0;
 const note=document.createElement('p');note.textContent='ページ端で切れる文字・ルビ・画像と、画像注釈の重なりを検査します。句読点のぶら下げや指定どおりのトリミングは警告しません。文字の形の外接枠で判定するため、重なりは誌面でも確認してください。'+(skipped?` 貼り付けPDF・画像 ${skipped}ページの内部は検査対象外です。`:'');panel.append(note,list);
}


$('pdf-fit').addEventListener('change',()=>{const item=selectedItem();if(busy||item?.kind!=='pdf')return;item.pdfFit=$('pdf-fit').value;invalidate();message('PDFの収め方を変更しました。「並び順で確認」で確認してください。');});

