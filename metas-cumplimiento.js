/* BETTER CONTROL · METAS Y CUMPLIMIENTO */
(() => {
  const $m = (s) => document.querySelector(s);
  let metaAreas = [];
  let currentMetaRows = [];

  function isAllowed() {
    try { return typeof isSupervisor === 'function' && isSupervisor(); }
    catch { return false; }
  }

  function isCoord() {
    try { return typeof isGlobal === 'function' && isGlobal(); }
    catch { return false; }
  }

  function todayMX() {
    try {
      return new Intl.DateTimeFormat('en-CA',{
        timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'
      }).format(new Date());
    } catch { return new Date().toISOString().slice(0,10); }
  }

  function rangeMX(dateStr) {
    const start = new Date(`${dateStr}T00:00:00-06:00`);
    const end = new Date(start.getTime()+86400000);
    return {start:start.toISOString(),end:end.toISOString()};
  }

  function escM(v) {
    return String(v ?? '').replace(/[&<>"']/g,c=>({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'
    }[c]));
  }

  function setStatus(msg,type='') {
    const el=$m('#metasStatus'); if(!el)return;
    el.className='metas-status'+(type?' '+type:'');
    el.textContent=msg;
  }

  function setTabVisibility() {
    const tab=$m('#metasTab');
    if(!tab)return;
    tab.classList.toggle('hidden',!isAllowed());
  }

  let revision=0, loaded='', saving=false, lastSession='';
  const session=()=>typeof currentAnalyst!=='undefined' && currentAnalyst && isAllowed()
    ? JSON.stringify([currentAnalyst.id,currentAnalyst.area_id,isCoord()]) : '';
  const globalSelect=()=>$m('#globalAreaSelect');
  const selected=()=>isCoord()
    ? String(globalSelect()?.value || (typeof activeAreaId!=='undefined' && activeAreaId) || '')
    : String(currentAnalyst?.area_id||'');
  const stamp=()=>JSON.stringify([session(),selected(),$m('#metasFecha')?.value]);
  const matches=()=>!!session() && loaded===stamp() && $m('#metasArea')?.value===selected();
  function buttons(){
    for(const id of ['#metasSaveBtn','#metasExcelBtn']){
      const btn=$m(id);
      if(btn)btn.disabled=saving || !matches() || !currentMetaRows.length;
    }
  }
  function clearRows(){
    loaded='';currentMetaRows=[];buttons();
    $m('#metasBody')?.replaceChildren();
    updateSummary();
  }
  function syncAreas(){
    const sel=$m('#metasArea'), top=globalSelect();
    if(!sel || !session())return false;
    if(isCoord()){
      metaAreas=Array.from(top?.options||[],o=>({id:o.value,nombre:o.textContent}))
        .filter(a=>a.id);
      if(!metaAreas.length && typeof crmAreas!=='undefined')
        metaAreas=(crmAreas||[]).filter(a=>a.activo!==false);
    }else{
      metaAreas=[{id:currentAnalyst.area_id,nombre:currentAnalyst.area_nombre||'MI ÁREA'}];
    }
    const key=JSON.stringify(metaAreas);
    if(sel.dataset.areas!==key || sel.options.length!==metaAreas.length){
      sel.replaceChildren(...metaAreas.map(a=>new Option(a.nombre,a.id)));
      sel.dataset.areas=key;
    }
    sel.value=selected();
    sel.disabled=!isCoord();
    $m('#metasPermissionBadge').textContent=isCoord()?'COORDINACIÓN · TODAS LAS ÁREAS':'SUPERVISIÓN · '+metaAreas[0].nombre;
    return !!sel.value;
  }
  async function loadTable(){
    const request=++revision;
    clearRows();
    if(!session())return;
    if(!syncAreas())return setStatus('Selecciona un área en el encabezado del CRM.','error');
    const date=$m('#metasFecha')?.value,areaId=selected(),key=stamp();
    if(!date)return setStatus('Selecciona una fecha.');
    setStatus('Calculando resultados...');
    try{
    const {start,end}=rangeMX(date);
    const [typesRes, metasRes, actsRes]=await Promise.all([
      sb.from('tipos_actividad')
        .select('id,nombre,area_id,activo')
        .eq('area_id',areaId)
        .eq('activo',true)
        .order('nombre')
        .range(0,999),
      sb.from('metas_actividad')
        .select('id,tipo_actividad_id,meta')
        .eq('area_id',areaId)
        .eq('fecha',date)
        .range(0,999),
      sb.from('actividades')
        .select('id,tipo_actividad_id,actividad_manual,inicio')
        .eq('area_id',areaId)
        .gte('inicio',start)
        .lt('inicio',end)
        .range(0,9999)
    ]);

    if(request!==revision || key!==stamp() || areaId!==$m('#metasArea').value)return;
    if(typesRes.error) return setStatus('Actividades: '+typesRes.error.message,'error');
    if(metasRes.error) return setStatus('Metas: '+metasRes.error.message,'error');
    if(actsRes.error) return setStatus('Resultados: '+actsRes.error.message,'error');

    const metas=new Map((metasRes.data||[]).map(x=>[x.tipo_actividad_id,Number(x.meta)||0]));
    const counts=new Map();
    for(const a of (actsRes.data||[])){
      if(!a.tipo_actividad_id) continue;
      counts.set(a.tipo_actividad_id,(counts.get(a.tipo_actividad_id)||0)+1);
    }

    currentMetaRows=(typesRes.data||[]).map(t=>{
      const meta=metas.get(t.id)||0;
      const result=counts.get(t.id)||0;
      const pct=meta>0 ? Math.round((result/meta)*1000)/10 : null;
      return {id:t.id,nombre:t.nombre,meta,result,pct};
    });

    loaded=key;
    renderTable();
    buttons();
    setStatus(`Actualizado · ${currentMetaRows.length} actividades autorizadas.`,'ok');
    }catch(err){
      if(request===revision){clearRows();setStatus('Error al cargar metas. '+err.message,'error');}
    }
  }

  function renderTable() {
    const body=$m('#metasBody'); if(!body)return;
    body.innerHTML=currentMetaRows.map(r=>{
      const pctText=r.pct===null?'—':`${r.pct}%`;
      const width=r.pct===null?0:Math.min(100,Math.max(0,r.pct));
      return `<tr data-meta-row="${r.id}">
        <td>${escM(r.nombre)}</td>
        <td><input class="metas-meta-input" type="number" min="0" step="1" value="${r.meta||''}" data-meta-input="${r.id}" placeholder="0"></td>
        <td><span class="metas-result">${r.result}</span></td>
        <td>
          <div class="metas-compliance">
            <div class="metas-compliance-top"><strong>${pctText}</strong><span class="metas-zero">${r.meta?`${r.result} / ${r.meta}`:'Sin meta'}</span></div>
            <div class="metas-progress ${r.pct>100?'over':''}"><span style="width:${width}%"></span></div>
          </div>
        </td>
      </tr>`;
    }).join('') || '<tr><td colspan="4">No hay actividades activas para esta área.</td></tr>';

    body.querySelectorAll('[data-meta-input]').forEach(inp=>{
      inp.addEventListener('input',()=>{
        const row=currentMetaRows.find(x=>x.id===inp.dataset.metaInput);
        if(!row)return;
        row.meta=Math.max(0,Number(inp.value)||0);
        row.pct=row.meta>0?Math.round((row.result/row.meta)*1000)/10:null;
        renderTable();
      });
    });
    updateSummary();
  }

  function updateSummary() {
    const metaTotal=currentMetaRows.reduce((s,x)=>s+(Number(x.meta)||0),0);
    const resultTotal=currentMetaRows.reduce((s,x)=>s+(Number(x.result)||0),0);
    const pct=metaTotal>0?Math.round((resultTotal/metaTotal)*1000)/10:null;
    if($m('#metasTotalActs')) $m('#metasTotalActs').textContent=currentMetaRows.length;
    if($m('#metasTotalMeta')) $m('#metasTotalMeta').textContent=metaTotal;
    if($m('#metasTotalResult')) $m('#metasTotalResult').textContent=resultTotal;
    if($m('#metasOverallPct')) $m('#metasOverallPct').textContent=pct===null?'—':pct+'%';
  }

  async function saveMetas() {
    if(!matches() || saving || !currentMetaRows.length)return;
    const savedKey=loaded; saving=true;buttons();
    const date=$m('#metasFecha')?.value;
    const areaId=$m('#metasArea')?.value;
    if(!date||!areaId) return;

    const btn=$m('#metasSaveBtn');
    const old=btn?.textContent;
    if(btn){btn.disabled=true;btn.textContent='Guardando...';}

    const payload=currentMetaRows.map(r=>({
      area_id:areaId,
      tipo_actividad_id:r.id,
      fecha:date,
      meta:Math.max(0,Number(r.meta)||0),
      updated_by:currentAnalyst.id,
      updated_at:new Date().toISOString()
    }));

    try{
      const {error}=await sb.from('metas_actividad')
        .upsert(payload,{onConflict:'area_id,tipo_actividad_id,fecha'});
      if(error)throw error;
      if(matches() && loaded===savedKey)setStatus('Metas guardadas correctamente.','ok');
    }catch(err){
      if(matches() && loaded===savedKey)setStatus('No pude guardar metas. '+err.message,'error');
    }finally{
      saving=false;
      if(btn)btn.textContent=old||'Guardar metas';
      buttons();
    }
  }

  function sheetName(name) {
    return String(name||'AREA').replace(/[\\\/\?\*\[\]\:]/g,' ').trim().slice(0,31)||'AREA';
  }

  function exportExcel() {
    if(!matches() || !window.XLSX) return;
    const date=$m('#metasFecha')?.value;
    const areaSel=$m('#metasArea');
    const areaName=areaSel?.selectedOptions?.[0]?.textContent || 'AREA';

    const data=[
      ['Actividad','Meta','Resultado','Cumplimiento'],
      ...currentMetaRows.map(r=>[
        r.nombre,
        Number(r.meta)||0,
        Number(r.result)||0,
        r.meta>0 ? (Number(r.result)||0)/(Number(r.meta)||1) : null
      ])
    ];

    const ws=XLSX.utils.aoa_to_sheet(data);
    ws['!cols']=[{wch:52},{wch:14},{wch:14},{wch:18}];
    ws['!rows']=[{hpt:28}];

    for(let c=0;c<4;c++){
      const addr=XLSX.utils.encode_cell({r:0,c});
      if(ws[addr]) ws[addr].s={
        fill:{fgColor:{rgb:'F2EEE4'}},
        font:{bold:true,color:{rgb:'064C45'},sz:12},
        alignment:{horizontal:'center',vertical:'center'},
        border:{bottom:{style:'medium',color:{rgb:'064C45'}}}
      };
    }

    for(let r=1;r<data.length;r++){
      for(let c=0;c<4;c++){
        const addr=XLSX.utils.encode_cell({r,c});
        if(!ws[addr]) ws[addr]={t:'s',v:''};
        ws[addr].s={
          alignment:{vertical:'center',horizontal:c===0?'left':'center',wrapText:true},
          border:{bottom:{style:'thin',color:{rgb:'D7D3C8'}}}
        };
      }
      const paddr=XLSX.utils.encode_cell({r,c:3});
      if(ws[paddr] && data[r][3]!==null){
        ws[paddr].z='0.0%';
        const pct=data[r][3]*100;
        ws[paddr].s={
          ...ws[paddr].s,
          font:{bold:true,color:{rgb:pct>=100?'064C45':pct>=80?'8C5D1F':'8E2F2F'}},
          fill:{fgColor:{rgb:pct>=100?'E1ECE6':pct>=80?'F2E7D0':'F3DEDA'}}
        };
      }
    }

    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,ws,sheetName(areaName));
    XLSX.writeFile(wb,`METAS_CUMPLIMIENTO_${areaName.replace(/\s+/g,'_')}_${date}.xlsx`);
    setStatus('Excel descargado correctamente.','ok');
  }

  function boot(){
    const sel=$m('#metasArea'), top=globalSelect(), fecha=$m('#metasFecha');
    if(!sel || !fecha)return;
    function profile(){
      const now=session();
      if(now===lastSession)return;
      lastSession=now; ++revision; clearRows();
      sel.replaceChildren();delete sel.dataset.areas;
      setTabVisibility();
      if(!now)return;
      fecha.value=todayMX();
      loadTable();
    }
    function profileOrArea(){
      if(session()!==lastSession)return profile();
      if(session() && (sel.value!==selected() || (isCoord() && sel.disabled)))loadTable();
    }
    top?.addEventListener('change',()=>{if(isCoord())loadTable()});
    if(top)new MutationObserver(profileOrArea).observe(top,{childList:true});
    sel.addEventListener('change',()=>{
      if(!isCoord())return loadTable();
      if(top && top.value!==sel.value && Array.from(top.options).some(o=>o.value===sel.value)){
        top.value=sel.value;
        top.dispatchEvent(new Event('change',{bubbles:true}));
      }else loadTable();
    });
    $m('#metasTab')?.addEventListener('click',loadTable);
    fecha.addEventListener('change',loadTable);
    $m('#metasRefreshBtn')?.addEventListener('click',loadTable);
    $m('#metasSaveBtn')?.addEventListener('click',saveMetas);
    $m('#metasExcelBtn')?.addEventListener('click',exportExcel);
    profile();
    setInterval(profile,800);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);
  else boot();
})();
