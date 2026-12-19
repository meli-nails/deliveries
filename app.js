'use strict';
(() => {
  const cfg = window.DELIBERY_SUPABASE_CONFIG || {};
  const toastEl = document.getElementById('toast');
  const $ = (selector, root=document) => root.querySelector(selector);
  const $$ = (selector, root=document) => [...root.querySelectorAll(selector)];
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const money = value => new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2}).format(Number(value)||0);
  const digits = value => String(value||'').replace(/\D/g,'');
  function whatsappNumber(value) {
    let number=digits(value);
    if(number.startsWith('00')) number=number.slice(2);
    if(number.startsWith('549')) return number;
    if(number.startsWith('54')) return '549'+number.slice(2).replace(/^9/,'');
    if(number.startsWith('0')) number=number.slice(1);
    if(number.length===10) return '549'+number;
    return number;
  }
  const dateFmt = value => value ? new Intl.DateTimeFormat('es-AR',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)) : '—';
  const dayFmt = value => value ? new Intl.DateTimeFormat('es-AR',{dateStyle:'medium'}).format(new Date(value)) : '—';
  const statusLabels = {received:'Recibido',preparing:'Preparando',ready:'Listo para asignar',assigned:'Asignado',picked_up:'Retirado',on_the_way:'En camino',delivered:'Entregado',failed:'Fallido',cancelled:'Cancelado'};
  const roleLabels = {owner:'Propietario',admin:'Administrador',manager:'Gerente',operator:'Operador',dispatcher:'Despachador',cashier:'Caja',driver:'Repartidor'};
  const activeAssignment = ['assigned','accepted','picked_up','on_the_way'];
  const state = {db:null,user:null,company:null,membership:null,branch:null,memberships:[],orders:[],products:[],drivers:[],customers:[],assignments:[],locations:[],events:[],cash:[],currentView:'dashboard',map:null,dashboardMap:null,mapMarkers:[],currentLocation:null,locationRequested:false,channel:null,driver:null,watchId:null,lastGpsSent:0,modal:null,orderPickerMap:null,orderPickerMarker:null};

  function notify(message, error=false) {
    toastEl.textContent=message; toastEl.classList.add('show');
    toastEl.style.borderColor=error?'#9a4960':'#465174';
    clearTimeout(notify.timer); notify.timer=setTimeout(()=>toastEl.classList.remove('show'),3400);
  }
  function showError(message) {
    const box=$('#globalError'); box.textContent=message; box.classList.remove('hidden');
    setTimeout(()=>box.classList.add('hidden'),6500);
  }
  function dbError(error, fallback='No se pudo completar la operación.') {
    console.error(error);
    const msg=error?.message||fallback;
    notify(msg.length>150?fallback:msg,true);
  }

  function setFormBusy(form,busy,label='Procesando...') {
    const button=form.querySelector('button[type="submit"],button:not([type])');
    if(!button) return;
    if(busy) {
      form.dataset.busy='true';
      if(!button.dataset.originalText) button.dataset.originalText=button.textContent;
      button.disabled=true;
      button.textContent=label;
      return;
    }
    delete form.dataset.busy;
    button.disabled=false;
    if(button.dataset.originalText) {
      button.textContent=button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }
  function isDuplicateSignupError(error) {
    const message=[error?.message,error?.code,error?.details,error?.hint].filter(Boolean).join(' ').toLowerCase();
    return /already registered|already exists|duplicate key|users_email_partial_key|database error saving user/.test(message);
  }
  function imageTag(url,alt,cls='') {
    if(!url) return '<div class="order-thumb thumb-placeholder">▧</div>';
    return '<img class="order-thumb '+cls+'" src="'+escapeHtml(url)+'" alt="'+escapeHtml(alt||'Producto')+'" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement(\'div\'),{className:\'order-thumb thumb-placeholder\',textContent:\'▧\'}))">';
  }

  function showAuth(tab='login') {
    $('#authScreen').classList.remove('hidden'); $('#onboardingScreen').classList.add('hidden');
    $('#appShell').classList.add('hidden'); $('#driverScreen').classList.add('hidden');
    $$('#authScreen [data-auth-tab]').forEach(b=>b.classList.toggle('active',b.dataset.authTab===tab));
    $('#loginForm').classList.toggle('hidden',tab!=='login'); $('#registerForm').classList.toggle('hidden',tab!=='register');
    const inviteMode = new URLSearchParams(location.search).has('invite');
    const companyField = $('#registerForm').elements.company;
    companyField.required = !inviteMode;
    companyField.closest('label').classList.toggle('hidden', inviteMode);
    $('#authTitle').textContent=tab==='login'?'Ingresá a tu operación':(inviteMode?'Activá tu cuenta de repartidor':'Creá tu espacio de trabajo');
    $('#authDescription').textContent=tab==='login'?'Administrá pedidos, repartidores y entregas desde un solo lugar.':(inviteMode?'Registrate con tu correo para aceptar la invitación del restaurante.':'Comenzá a organizar los pedidos de tu restaurante.');
  }
  function showOnboarding() {
    $('#authScreen').classList.add('hidden'); $('#appShell').classList.add('hidden'); $('#driverScreen').classList.add('hidden');
    $('#onboardingScreen').classList.remove('hidden');
    const meta=state.user?.user_metadata||{};
    $('#onboardingForm').elements.company.value=meta.restaurant_name||'';
    $('#onboardingForm').elements.full_name.value=meta.full_name||'';
    $('#onboardingForm').elements.phone.value=meta.phone||'';
  }
  function showApp() {
    $('#authScreen').classList.add('hidden'); $('#onboardingScreen').classList.add('hidden'); $('#driverScreen').classList.add('hidden'); $('#appShell').classList.remove('hidden');
  }
  function openModal(title,html) {
    state.modal=title; $('#modalTitle').textContent=title; $('#modalContent').innerHTML=html; $('#modalCard').classList.toggle('order-detail-modal',/^Pedido #/.test(title)); $('#modalLayer').classList.remove('hidden');
    $('#modalCard').scrollTop=0;
  }
  function closeModal() {
    if(state.orderPickerMap){state.orderPickerMap.remove();state.orderPickerMap=null;state.orderPickerMarker=null;}
    $('#modalLayer').classList.add('hidden'); $('#modalCard').classList.remove('order-detail-modal'); $('#modalContent').innerHTML=''; state.modal=null;
  }
  function changeView(view) {
    state.currentView=view;
    $$('.view').forEach(el=>el.classList.toggle('active',el.id==='view-'+view));
    $$('.nav-item').forEach(el=>el.classList.toggle('active',el.dataset.view===view));
    const title=$('.nav-item[data-view="'+view+'"]')?.textContent?.trim()||'Resumen';
    $('#breadcrumbCurrent').textContent=title; $('#pageTitle').textContent=({
      dashboard:'Resumen de operaciones',orders:'Gestión de pedidos',products:'Productos y menú',drivers:'Repartidores',
      customers:'Clientes',map:'Mapa operativo',history:'Historial de entregas',cash:'Caja y liquidaciones',
      reports:'Estadísticas',settings:'Configuración'
    })[view]||title;
    $('#sidebar').classList.remove('open'); $('#mobileBackdrop').classList.remove('open');
    if(view==='map') setTimeout(()=>initMap('operationsMap',true),100);
    if(view==='dashboard') setTimeout(()=>initMap('dashboardMap',false),100);
  }
  async function loadWorkspace() {
    const {data:members,error}=await state.db.from('company_memberships').select('company_id,role,status').eq('user_id',state.user.id).eq('status','active');
    if(error) throw error;
    state.memberships=members||[];
    if(!state.memberships.length) { showOnboarding(); return; }
    state.membership=state.memberships[0];
    const [{data:company,error:companyError},{data:branch,error:branchError},{data:profile}] = await Promise.all([
      state.db.from('companies').select('*').eq('id',state.membership.company_id).single(),
      state.db.from('branches').select('*').eq('company_id',state.membership.company_id).eq('is_active',true).order('created_at').limit(1).maybeSingle(),
      state.db.from('profiles').select('*').eq('id',state.user.id).maybeSingle()
    ]);
    if(companyError) throw companyError; if(branchError) throw branchError;
    state.company=company; state.branch=branch; state.profile=profile;
    if(state.membership.role==='driver') { await loadDriverWorkspace(); return; }
    if(!['owner','admin','manager','operator','dispatcher','cashier'].includes(state.membership.role)) throw new Error('Tu cuenta no tiene un rol habilitado para el panel.');
    showApp(); $('#companyName').textContent=company.name; $('#companyAvatar').textContent=(company.name||'R').trim().charAt(0).toUpperCase();
    $('#userRole').textContent=roleLabels[state.membership.role]||state.membership.role;
    $('#topUserName').textContent=profile?.full_name||state.user.email; $('#userInitial').textContent=(profile?.full_name||state.user.email||'U').charAt(0).toUpperCase();
    $('#todayLabel').textContent=new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'numeric',month:'short'}).format(new Date());
    if(state.membership.role==='cashier') { $('.nav-item').forEach(b=>{if(['products','drivers','settings','map'].includes(b.dataset.view))b.classList.add('hidden')}); $('#newOrderButton').classList.add('hidden'); $('#newOrderButton2').classList.add('hidden'); } if(state.membership.role==='operator') $('.nav-item').forEach(b=>{if(['drivers','settings','cash'].includes(b.dataset.view))b.classList.add('hidden')}); if(state.membership.role==='dispatcher') $('.nav-item').forEach(b=>{if(['products','settings','cash'].includes(b.dataset.view))b.classList.add('hidden')});
    await refreshAll();
    subscribeRealtime();
    changeView('dashboard');
  }
  async function refreshAll() {
    const c=state.company.id;
    const results=await Promise.all([
      state.db.from('orders').select('*,order_items(*)').eq('company_id',c).order('created_at',{ascending:false}).limit(1000),
      state.db.from('products').select('*').eq('company_id',c).order('name'),
      state.db.from('drivers').select('*').eq('company_id',c).order('full_name'),
      state.db.from('customers').select('*').eq('company_id',c).order('updated_at',{ascending:false}).limit(250),
      state.db.from('delivery_assignments').select('*').eq('company_id',c).order('assigned_at',{ascending:false}).limit(250),
      state.db.from('driver_locations').select('*').eq('company_id',c).order('recorded_at',{ascending:false}).limit(500),
      state.db.from('delivery_events').select('*').eq('company_id',c).order('created_at',{ascending:false}).limit(400),
      state.db.from('cash_movements').select('*').eq('company_id',c).order('created_at',{ascending:false}).limit(250)
    ]);
    const [orders,products,drivers,customers,assignments,locations,events,cash]=results;
    const error=results.find(r=>r.error)?.error; if(error) throw error;
    state.orders=orders.data||[]; state.products=products.data||[]; state.drivers=drivers.data||[];
    state.customers=customers.data||[]; state.assignments=assignments.data||[]; state.locations=locations.data||[];
    state.events=events.data||[]; state.cash=cash.data||[];
    renderAll();
  }
  function subscribeRealtime() {
    if(state.channel) state.db.removeChannel(state.channel);
    const companyId=state.company.id;
    state.channel=state.db.channel('delibery-'+companyId)
      .on('postgres_changes',{event:'*',schema:'public',table:'orders',filter:'company_id=eq.'+companyId},()=>refreshAll().catch(dbError))
      .on('postgres_changes',{event:'*',schema:'public',table:'delivery_assignments',filter:'company_id=eq.'+companyId},()=>refreshAll().catch(dbError))
      .on('postgres_changes',{event:'*',schema:'public',table:'driver_locations',filter:'company_id=eq.'+companyId},()=>refreshAll().catch(dbError))
      .subscribe();
  }
  function renderAll() {
    renderDashboard(); renderOrders(); renderProducts(); renderDrivers(); renderCustomers(); renderHistory(); renderCash(); renderReports();
    const pending=state.orders.filter(o=>['received','preparing','ready'].includes(o.status)).length;
    $('#pendingBadge').textContent=pending; $('#pendingBadge').classList.toggle('hidden',pending===0);
    const mobilePending=$('#mobilePendingBadge'); if(mobilePending){mobilePending.textContent=pending>9?'9+':pending;mobilePending.classList.toggle('hidden',pending===0);}
    if(state.currentView==='map') initMap('operationsMap',true);
    if(state.currentView==='dashboard') initMap('dashboardMap',false);
  }
  function renderDashboard() {
    const count=status=>state.orders.filter(o=>o.status===status).length;
    const today=new Date(); today.setHours(0,0,0,0);
    const todays=state.orders.filter(o=>new Date(o.created_at)>=today);
    const icons={
      bag:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l1 13H4L5 8zM9 8a3 3 0 0 1 6 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      clock:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 6v6l4 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
      scooter:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="18" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="19" cy="18" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6 18h7l3-7h3l2 7M10 11h5M13 8h3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      check:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4.5 4.5L19 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    };
    const sparkline='<svg class="stat-sparkline" viewBox="0 0 74 30" aria-hidden="true"><path d="M2 26 13 18 22 21 31 10 40 14 50 5 59 8 72 1" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    const stats=[
      {label:'Pedidos de hoy',value:todays.length,note:'Registrados hoy',icon:icons.bag,tone:'blue'},
      {label:'Pendientes',value:count('received')+count('preparing'),note:'En espera',icon:icons.clock,tone:'sky'},
      {label:'En camino',value:count('on_the_way')+count('picked_up'),note:'En reparto',icon:icons.scooter,tone:'mint'},
      {label:'Entregados',value:count('delivered'),note:'Completados',icon:icons.check,tone:'teal'}
    ];
    $('#dashboardStats').innerHTML=stats.map(s=>'<article class="stat-card metric-'+s.tone+'"><span class="stat-icon">'+s.icon+'</span><div class="stat-copy"><div class="stat-top">'+s.label+'</div><div class="stat-value">'+s.value+'</div><div class="stat-foot">'+s.note+'</div></div>'+sparkline+'</article>').join('');
    const latest=state.orders.slice(0,3);
    $('#recentOrders').innerHTML=latest.length?latest.map(o=>{
      const item=o.order_items?.[0];
      const created=new Date(o.created_at);
      const time=Number.isNaN(created.getTime())?'—':new Intl.DateTimeFormat('es-AR',{hour:'2-digit',minute:'2-digit'}).format(created);
      const thumbnail=item?.image_url?imageTag(item.image_url,item.product_name):'<div class="order-thumb thumb-placeholder">▧</div>';
      return '<div class="recent-order">'+thumbnail+'<div class="recent-order-info"><b>#'+escapeHtml(o.order_number)+' <span>· '+time+'</span></b><small>'+escapeHtml(o.customer_name||'Cliente')+'</small></div><span class="status-pill '+escapeHtml(o.status)+'">'+escapeHtml(statusLabels[o.status]||'Sin estado')+'</span><div class="recent-price">'+money(o.total)+'</div></div>';
    }).join(''):'<div class="empty-state">Todavía no hay pedidos registrados.</div>';
    $('#driverPreview').innerHTML=state.drivers.length?state.drivers.slice(0,5).map(driverLine).join(''):'<div class="empty-state">Agregá repartidores para empezar a organizar el equipo.</div>';
    const states=['received','preparing','ready','assigned','on_the_way','delivered','failed'];
    $('#statusBreakdown').innerHTML=states.map(st=>{
      const n=count(st),pct=state.orders.length?Math.round(n/state.orders.length*100):0;
      return '<div class="break-row"><span>'+statusLabels[st]+'</span><div class="break-track"><i style="width:'+pct+'%"></i></div><b>'+n+'</b></div>';
    }).join('');
  }
  function driverLine(d) {
    const loc=state.locations.find(l=>l.driver_id===d.id);
    const statusText={available:'Disponible',busy:'Ocupado',offline:'Fuera de servicio'}[d.status]||d.status;
    return '<div class="driver-line"><div class="driver-avatar">'+escapeHtml(d.full_name.split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase())+'</div><div class="driver-line-info"><b>'+escapeHtml(d.full_name)+'</b><small>'+escapeHtml(d.vehicle_type)+' · '+(loc?'GPS '+dateFmt(loc.recorded_at):'sin ubicación reciente')+'</small></div><span class="availability '+d.status+'">● '+statusText+'</span></div>';
  }
  function orderActions(o) {
    if(['received','preparing','ready'].includes(o.status)) {
      if(o.status==='received') return '<button class="btn quiet small" data-action="status" data-id="'+o.id+'" data-status="preparing">Preparar</button>';
      if(o.status==='preparing') return '<button class="btn quiet small" data-action="status" data-id="'+o.id+'" data-status="ready">Marcar listo</button>';
      return ['owner','admin','manager','dispatcher'].includes(state.membership?.role)?'<button class="btn primary small" data-action="assign" data-id="'+o.id+'">Asignar</button>':'<button class="btn quiet small" data-action="details" data-id="'+o.id+'">Detalles</button>';
    }
    return '<button class="btn quiet small" data-action="details" data-id="'+o.id+'">Detalles</button>';
  }
  function renderOrderRow(o) {
    const items=(o.order_items||[]).map(i=>'<div class="item-mini">'+(i.image_url?'<img src="'+escapeHtml(i.image_url)+'" alt="'+escapeHtml(i.product_name)+'" onerror="this.style.visibility=\'hidden\'">':'')+'<span>'+i.quantity+' × '+escapeHtml(i.product_name)+'</span></div>').join('')||'—';
    const destination=[o.delivery_address,o.neighborhood,o.locality].filter(Boolean).map(escapeHtml).join(', ');
    const phone=digits(o.customer_phone),wa=whatsappNumber(o.customer_phone),message=encodeURIComponent('Hola '+o.customer_name+', te contactamos por tu pedido #'+o.order_number+' de '+(state.company?.name||'nuestro negocio')+'.');
    const contact=phone.length>=8?'<div class="order-contact-actions"><a class="btn whatsapp small" href="https://wa.me/'+wa+'?text='+message+'" target="_blank" rel="noopener" aria-label="Escribir por WhatsApp a '+escapeHtml(o.customer_name)+'">WhatsApp</a><a class="btn quiet small" href="tel:'+phone+'" aria-label="Llamar a '+escapeHtml(o.customer_name)+'">Llamar</a></div>':'<small>Sin teléfono válido</small>';
    return '<tr><td><strong>#'+o.order_number+'</strong><small>'+dateFmt(o.created_at)+'</small></td><td><strong>'+escapeHtml(o.customer_name)+'</strong><small>'+escapeHtml(o.customer_phone)+'</small>'+contact+'</td><td>'+items+'</td><td>'+destination+'<small>'+(o.latitude!=null?'Ubicación marcada':'Sin coordenadas')+'</small></td><td><strong>'+money(o.total)+'</strong><small>'+escapeHtml(o.payment_method)+'</small></td><td><span class="status-pill '+o.status+'">'+statusLabels[o.status]+'</span></td><td><div class="table-actions">'+orderActions(o)+'</div></td></tr>';
  }
  function renderOrders() {
    const query=($('#orderSearch')?.value||'').toLowerCase(),filter=$('#orderStatusFilter')?.value||'';
    const rows=state.orders.filter(o=>(!filter||o.status===filter)&&(!query||(o.customer_name+' '+o.customer_phone+' '+o.order_number+' '+o.delivery_address).toLowerCase().includes(query)));
    $('#ordersTable').innerHTML=rows.map(renderOrderRow).join('');
    $('#ordersEmpty').classList.toggle('hidden',rows.length>0);
  }
  function renderProducts() {
    $('#productsGrid').innerHTML=state.products.map(p=>'<article class="product-card">'+(p.image_url?'<img class="product-image" src="'+escapeHtml(p.image_url)+'" alt="'+escapeHtml(p.name)+'" loading="lazy" onerror="this.classList.add(\'placeholder\');this.removeAttribute(\'src\');this.alt=\'Sin imagen\'">':'<div class="product-image placeholder">▧</div>')+'<div class="product-body"><b>'+escapeHtml(p.name)+'</b><p>'+escapeHtml(p.category||'Sin categoría')+' · '+(p.is_available?'Disponible':'Pausado')+'</p><div class="product-footer"><strong>'+money(p.price)+'</strong><button class="btn quiet small" data-action="edit-product" data-id="'+p.id+'">Editar</button></div></div></article>').join('');
    $('#productsEmpty').classList.toggle('hidden',state.products.length>0);
  }
  function renderDrivers() {
    $('#driversTable').innerHTML=state.drivers.map(d=>'<tr><td><strong>'+escapeHtml(d.full_name)+'</strong>'+(d.notes?'<small>'+escapeHtml(d.notes)+'</small>':'')+'</td><td>'+escapeHtml(d.phone)+'<small><a class="inline-link" href="tel:'+digits(d.phone)+'">Llamar</a> · <a class="inline-link" target="_blank" rel="noopener" href="https://wa.me/'+whatsappNumber(d.phone)+'">WhatsApp</a></small></td><td>'+escapeHtml(d.vehicle_type)+'</td><td><span class="availability '+d.status+'">● '+({available:'Disponible',busy:'Ocupado',offline:'Fuera de servicio'}[d.status])+'</span></td><td>'+(d.user_id?'<span class="status-pill delivered">Vinculado</span>':'<button class="btn quiet small" data-action="invite-driver" data-id="'+d.id+'">Crear acceso</button>')+'</td><td><div class="table-actions"><button class="btn quiet small" data-action="edit-driver" data-id="'+d.id+'">Editar</button><button class="btn quiet small" data-action="driver-status" data-id="'+d.id+'" data-status="'+(d.status==='offline'?'available':'offline')+'">'+(d.status==='offline'?'Habilitar':'Desactivar')+'</button></div></td></tr>').join('');
    $('#driversEmpty').classList.toggle('hidden',state.drivers.length>0);
  }
  function renderCustomers() {
    const query=($('#customerSearch')?.value||'').toLowerCase();
    const rows=state.customers.filter(c=>(c.full_name+' '+c.phone).toLowerCase().includes(query));
    $('#customersTable').innerHTML=rows.map(c=>{
      const orders=state.orders.filter(o=>o.customer_id===c.id);
      const last=orders[0];
      return '<tr><td><strong>'+escapeHtml(c.full_name)+'</strong><small>'+dayFmt(c.created_at)+'</small></td><td>'+escapeHtml(c.phone)+'</td><td>'+escapeHtml(last?.delivery_address||'Sin dirección')+'<small>'+escapeHtml(last?.neighborhood||last?.locality||'')+'</small></td><td>'+orders.length+'</td><td><a class="inline-link" href="https://wa.me/'+whatsappNumber(c.phone)+'" target="_blank" rel="noopener">WhatsApp ↗</a></td></tr>';
    }).join('');
    $('#customersEmpty').classList.toggle('hidden',rows.length>0);
  }
  function renderHistory() {
    const query=($('#historySearch')?.value||'').toLowerCase(),filter=$('#historyStatusFilter')?.value||'';
    const rows=state.orders.filter(o=>['delivered','failed','cancelled'].includes(o.status)&&(!filter||o.status===filter)&&(!query||(o.customer_name+' '+o.order_number).toLowerCase().includes(query)));
    $('#historyTable').innerHTML=rows.map(o=>{
      const a=state.assignments.find(x=>x.order_id===o.id),d=state.drivers.find(x=>x.id===a?.driver_id);
      return '<tr><td><strong>#'+o.order_number+'</strong></td><td>'+escapeHtml(o.customer_name)+'</td><td>'+escapeHtml(d?.full_name||'Sin asignar')+'</td><td>'+dateFmt(o.created_at)+'</td><td>'+dateFmt(o.delivered_at||a?.completed_at)+'</td><td><span class="status-pill '+o.status+'">'+statusLabels[o.status]+'</span></td></tr>';
    }).join('')||'<tr><td colspan="6" class="empty-state">No hay entregas finalizadas para este filtro.</td></tr>';
  }
  function renderCash() {
    const today=new Date();today.setHours(0,0,0,0);
    const todayRows=state.cash.filter(x=>new Date(x.created_at)>=today);
    const sum=(rows,type)=>rows.filter(x=>x.movement_type===type).reduce((n,x)=>n+Number(x.amount),0);
    $('#cashStats').innerHTML=[
      ['Ingresos de hoy',money(sum(todayRows,'collection')+sum(todayRows,'adjustment'))],
      ['Egresos de hoy',money(sum(todayRows,'payout')+sum(todayRows,'expense'))],
      ['Balance de hoy',money(sum(todayRows,'collection')+sum(todayRows,'adjustment')-sum(todayRows,'payout')-sum(todayRows,'expense'))]
    ].map(s=>'<div class="stat-card"><div class="stat-top">'+s[0]+'</div><div class="stat-value" style="font-size:19px">'+s[1]+'</div><div class="stat-foot">Movimientos registrados</div></div>').join('');
    $('#cashTable').innerHTML=state.cash.map(x=>'<tr><td>'+dateFmt(x.created_at)+'</td><td>'+escapeHtml({collection:'Cobro',payout:'Rendición',expense:'Gasto',adjustment:'Ajuste'}[x.movement_type])+'</td><td>'+escapeHtml(x.description||'—')+'</td><td>'+escapeHtml(x.payment_method)+'</td><td><strong>'+money(x.amount)+'</strong></td></tr>').join('');
    $('#cashEmpty').classList.toggle('hidden',state.cash.length>0);
  }
  function renderReports() {
    const period=$('#reportPeriod')?.value||'30',now=new Date();
    const from=new Date(); if(period==='today') from.setHours(0,0,0,0); else from.setDate(now.getDate()-Number(period));
    const rows=state.orders.filter(o=>new Date(o.created_at)>=from);
    const delivered=rows.filter(o=>o.status==='delivered');
    const sales=delivered.reduce((n,o)=>n+Number(o.total),0);
    const average=delivered.length?sales/delivered.length:0;
    $('#reportStats').innerHTML=[['Pedidos',rows.length],['Entregados',delivered.length],['Facturación entregada',money(sales)],['Ticket promedio',money(average)]].map(s=>'<div class="stat-card"><div class="stat-top">'+s[0]+'</div><div class="stat-value" style="font-size:20px">'+s[1]+'</div><div class="stat-foot">Período seleccionado</div></div>').join('');
    const states=['received','preparing','ready','assigned','picked_up','on_the_way','delivered','failed','cancelled'];
    $('#reportBars').innerHTML=states.map(st=>{const n=rows.filter(o=>o.status===st).length,pct=rows.length?Math.round(n/rows.length*100):0;return '<div class="break-row"><span>'+statusLabels[st]+'</span><div class="break-track"><i style="width:'+pct+'%"></i></div><b>'+n+'</b></div>'}).join('');
  }
  function initMap(elementId,large) {
    if(!window.L) return;
    const el=document.getElementById(elementId); if(!el||!el.isConnected)return;
    let map=elementId==='operationsMap'?state.map:state.dashboardMap;
    if(!map) {
      map=L.map(elementId,{scrollWheelZoom:large,preferCanvas:true}).setView([-26.8241,-65.2226],12);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{
        maxZoom:19,
        attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'
      }).addTo(map);
      if(elementId==='operationsMap') state.map=map; else state.dashboardMap=map;
    }
    setTimeout(()=>map.invalidateSize(),60);
    state.mapMarkers[elementId]?.forEach(m=>map.removeLayer(m)); state.mapMarkers[elementId]=[];
    const pts=[];
    state.orders.filter(o=>o.latitude!=null&&o.longitude!=null&&!['delivered','cancelled'].includes(o.status)).forEach(o=>{
      const marker=L.circleMarker([o.latitude,o.longitude],{
        radius:7,color:'#dbe5ef',weight:2,fillColor:'#64748b',fillOpacity:.95
      }).addTo(map).bindPopup('<b>Pedido #'+o.order_number+'</b><br>'+escapeHtml(o.customer_name)+'<br>'+escapeHtml(statusLabels[o.status]));
      state.mapMarkers[elementId].push(marker);pts.push([o.latitude,o.longitude]);
    });
    const latestByDriver=new Map();
    state.locations.forEach(l=>{if(!latestByDriver.has(l.driver_id))latestByDriver.set(l.driver_id,l)});
    latestByDriver.forEach(l=>{
      const driver=state.drivers.find(d=>d.id===l.driver_id);if(!driver)return;
      const marker=L.circleMarker([l.latitude,l.longitude],{
        radius:9,color:'#f1f5f9',fillColor:'#94a3b8',fillOpacity:1,weight:2
      }).addTo(map).bindPopup('<b>'+escapeHtml(driver.full_name)+'</b><br>GPS: '+dateFmt(l.recorded_at));
      state.mapMarkers[elementId].push(marker);pts.push([l.latitude,l.longitude]);
    });
    if(state.currentLocation){
      const here=state.currentLocation;
      const accuracy=L.circle([here.latitude,here.longitude],{
        radius:Math.min(Math.max(here.accuracy||35,20),250),
        color:'#1688e8',weight:1,opacity:.45,fillColor:'#1688e8',fillOpacity:.10,interactive:false
      }).addTo(map);
      const myMarker=L.circleMarker([here.latitude,here.longitude],{
        radius:8,color:'#ffffff',weight:3,fillColor:'#0879d1',fillOpacity:1
      }).addTo(map).bindPopup('<b>Tu ubicación</b><br>Posición actual de este dispositivo');
      state.mapMarkers[elementId].push(accuracy,myMarker);
      pts.push([here.latitude,here.longitude]);
    }
    if(pts.length) map.fitBounds(pts,{padding:[24,24],maxZoom:14});
    if(!state.locationRequested && navigator.geolocation){
      state.locationRequested=true;
      navigator.geolocation.getCurrentPosition(position=>{
        state.currentLocation={
          latitude:position.coords.latitude,
          longitude:position.coords.longitude,
          accuracy:position.coords.accuracy
        };
        if(state.map)initMap('operationsMap',true);
        if(state.dashboardMap)initMap('dashboardMap',false);
      },()=>{},{
        enableHighAccuracy:true,maximumAge:60000,timeout:12000
      });
    }
  }
  async function sharePublicOrderLink() {
    const button=$('#shareOrderLinkButton');
    if(button?.disabled)return;
    if(!state.db||!state.user||!state.company){
      notify('La sesión del administrador no está lista. Cerrá sesión e ingresá nuevamente.',true);
      return;
    }
    if(button){button.disabled=true;button.textContent='Generando...';}
    openModal('Preparando enlace de pedidos',`
      <div class="public-link-result">
        <p>Estamos generando el enlace seguro para que tus clientes puedan hacer pedidos.</p>
        <p class="muted">Esto puede tardar unos segundos.</p>
      </div>`);
    try {
      let branch=state.branch;
      if(!branch?.id){
        const {data,error}=await state.db.from('branches').select('id').eq('company_id',state.company.id).eq('is_active',true).order('created_at').limit(1).maybeSingle();
        if(error)throw error;
        branch=data;
      }
      if(!branch?.id)throw new Error('Tu empresa todavía no tiene una sucursal activa. Creá o activá una sucursal en Configuración antes de compartir el enlace.');
      const {data,error}=await state.db.rpc('create_public_order_link',{p_branch_id:branch.id});
      if(error)throw error;
      if(typeof data!=='string'||!data.trim())throw new Error('Supabase no devolvió un token válido para el enlace.');
      const url=new URL('pedido.html',window.location.href);
      url.searchParams.set('token',data);
      const link=url.toString();
      openModal('Enlace para recibir pedidos',`
        <div class="public-link-result">
          <div class="success-mark" aria-hidden="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg></div>
          <h3>Tu enlace está listo</h3>
          <p>Compartilo con tus clientes por WhatsApp. El enlace puede reutilizarse para recibir nuevos pedidos. Si generás otro, el anterior dejará de funcionar.</p>
          <label>Enlace público<input id="publicOrderLinkValue" type="url" readonly value="${escapeHtml(link)}"></label>
          <div class="form-actions">
            <button type="button" class="btn quiet" data-close-modal>Cerrar</button>
            <button type="button" class="btn primary" id="copyPublicOrderLink">Copiar enlace</button>
            <a class="btn whatsapp" href="https://wa.me/?text=${encodeURIComponent('Hacé tu pedido acá: '+link)}" target="_blank" rel="noopener">Enviar por WhatsApp</a>
          </div>
        </div>`);
      $('#copyPublicOrderLink').addEventListener('click',async()=>{
        const input=$('#publicOrderLinkValue');
        try { await navigator.clipboard.writeText(link); notify('Enlace copiado.'); }
        catch { input.focus();input.select();document.execCommand('copy');notify('Enlace copiado.'); }
      });
    } catch(error) {
      console.error('Error al generar enlace público:',error);
      const message=error?.message||'No se pudo generar el enlace de pedidos.';
      openModal('No se pudo generar el enlace',`
        <div class="public-link-result">
          <p class="error-text">${escapeHtml(message)}</p>
          <p>Revisá el mensaje y volvé a intentarlo. No se envió ningún enlace.</p>
          <div class="form-actions"><button type="button" class="btn primary" data-close-modal>Entendido</button></div>
        </div>`);
    } finally {
      if(button){button.disabled=false;button.textContent='Compartir enlace';}
    }
  }
  function modalOrder() {
    if(!state.branch){notify('La sucursal principal no está configurada.',true);return;}
    if(!state.products.some(p=>p.is_available)) {notify('Primero agregá al menos un producto al menú.',true);changeView('products');return;}
    const opts=state.products.filter(p=>p.is_available).map(p=>'<option value="'+p.id+'">'+escapeHtml(p.name)+' · '+money(p.price)+'</option>').join('');
    openModal('Nuevo pedido',`
      <form id="orderCreateForm">
        <div class="form-grid">
          <label>Cliente<input name="customer_name" required minlength="2" maxlength="120" placeholder="Nombre y apellido"></label>
          <label>Teléfono<input name="customer_phone" inputmode="tel" required placeholder="381..."></label>
          <label class="full">Dirección y altura<input name="address" required minlength="4" placeholder="Ej. Av. Aconquija 1200"></label>
          <label>Barrio<input name="neighborhood" placeholder="Barrio"></label>
          <label>Localidad<input name="locality" value="San Miguel de Tucumán" required></label>
          <label class="full">Referencias<input name="references" placeholder="Entre calles, color de puerta, piso..."></label>
          <label>Latitud<input name="latitude" type="number" step="any" placeholder="-26.8241"></label>
          <label>Longitud<input name="longitude" type="number" step="any" placeholder="-65.2226"></label>
          <div class="full location-picker-wrap">
            <div class="location-picker-heading"><div><b>Ubicación exacta en el mapa</b><small>Mové el marcador hasta la puerta del cliente o usá el GPS.</small></div><button type="button" id="useCurrentLocation" class="btn quiet small">◎ Mi ubicación</button></div>
            <div id="orderLocationPicker" class="location-picker"></div>
          </div>
          <label>Origen<select name="source"><option value="phone">Teléfono</option><option value="whatsapp">WhatsApp</option><option value="counter">Mostrador</option><option value="web">Web</option><option value="other">Otro</option></select></label>
          <label>Forma de pago<select name="payment_method"><option value="cash">Efectivo</option><option value="transfer">Transferencia</option><option value="card">Tarjeta</option><option value="online">Pago online</option><option value="other">Otro</option></select></label>
          <div class="full"><div class="panel-heading"><div><h3>Productos del pedido</h3><p>Se guarda la imagen y el precio exactos de cada producto seleccionado.</p></div><button type="button" id="addOrderItem" class="btn quiet small">＋ Agregar</button></div><div id="orderItemsEditor"></div></div>
          <label>Envío (ARS)<input name="delivery_fee" type="number" min="0" step="0.01" value="0"></label>
          <label>Descuento (ARS)<input name="discount" type="number" min="0" step="0.01" value="0"></label>
          <label class="full">Observaciones<textarea name="notes" rows="2" placeholder="Sin cebolla, llamar al llegar..."></textarea></label>
          <div class="full field-hint">La ubicación GPS es opcional en la carga manual. Para visualizar este destino en el mapa, cargá las coordenadas exactas. No se inventa una posición a partir del texto de la dirección.</div>
        </div>
        <div class="form-actions"><button type="button" class="btn quiet" data-close-modal>Cancelar</button><button class="btn primary">Guardar pedido</button></div>
      </form>`);
    initializeOrderLocationPicker();
    addOrderItemRow(opts);
    $('#addOrderItem').addEventListener('click',()=>addOrderItemRow(opts));
    $('#orderCreateForm').addEventListener('submit',createOrder);
  }
  function initializeOrderLocationPicker() {
    const element=$('#orderLocationPicker');
    if(!element||!window.L)return;
    const map=L.map(element,{scrollWheelZoom:true}).setView([-26.8241,-65.2226],13);
    state.orderPickerMap=map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'}).addTo(map);
    const latField=$('#orderCreateForm [name=latitude]'),lngField=$('#orderCreateForm [name=longitude]');
    const setPoint=(lat,lng,center=true)=>{
      latField.value=Number(lat).toFixed(6);lngField.value=Number(lng).toFixed(6);
      const point=[Number(lat),Number(lng)];
      if(state.orderPickerMarker)state.orderPickerMarker.setLatLng(point);
      else state.orderPickerMarker=L.marker(point,{draggable:true}).addTo(map);
      state.orderPickerMarker.off('dragend').on('dragend',event=>{
        const p=event.target.getLatLng();latField.value=p.lat.toFixed(6);lngField.value=p.lng.toFixed(6);
      });
      if(center)map.setView(point,16);
    };
    map.on('click',event=>setPoint(event.latlng.lat,event.latlng.lng,false));
    const syncInputs=()=>{
      const lat=Number(latField.value),lng=Number(lngField.value);
      if(latField.value!==''&&lngField.value!==''&&Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180)setPoint(lat,lng,true);
    };
    latField.addEventListener('change',syncInputs);lngField.addEventListener('change',syncInputs);
    if(latField.value!==''&&lngField.value!=='')syncInputs();
    $('#useCurrentLocation').addEventListener('click',()=>{
      if(!navigator.geolocation){notify('Este navegador no ofrece geolocalización.',true);return;}
      navigator.geolocation.getCurrentPosition(pos=>{setPoint(pos.coords.latitude,pos.coords.longitude,true);notify('Ubicación actual marcada.');},
        error=>notify(error.code===1?'Permiso de ubicación denegado.':'No se pudo obtener tu ubicación.',true),
        {enableHighAccuracy:true,timeout:15000,maximumAge:10000});
    });
    setTimeout(()=>map.invalidateSize(),180);
  }
  function addOrderItemRow(options) {
    const wrap=$('#orderItemsEditor'),row=document.createElement('div');row.className='item-editor item-row';
    row.innerHTML='<div class="item-editor-row"><label class="field-label">Producto<select name="product_id">'+options+'<option value="">Producto personalizado</option></select></label><label class="field-label">Cantidad<input name="quantity" type="number" min="1" max="99" value="1" required></label><label class="field-label">Precio<input name="unit_price" type="number" min="0" step="0.01" value="0"></label><button type="button" title="Quitar">×</button></div><label class="field-label custom-name hidden" style="margin-top:8px">Nombre del producto personalizado<input name="custom_name" placeholder="Descripción del producto"></label>';
    row.querySelector('select').addEventListener('change',e=>{const custom=e.target.value==='';row.querySelector('.custom-name').classList.toggle('hidden',!custom);const p=state.products.find(x=>x.id===e.target.value);row.querySelector('[name=unit_price]').value=p?Number(p.price):0;});
    row.querySelector('button').addEventListener('click',()=>{if(wrap.children.length>1)row.remove();else notify('El pedido necesita al menos un producto.',true)});
    row.querySelector('select').dispatchEvent(new Event('change'));wrap.append(row);
  }
  async function createOrder(e) {
    e.preventDefault(); const form=e.currentTarget,fd=new FormData(form);
    const items=$$('.item-row',form).map(row=>{
      const id=row.querySelector('[name=product_id]').value,qty=Number(row.querySelector('[name=quantity]').value);
      return id?{product_id:id,quantity:qty}:{product_id:null,name:row.querySelector('[name=custom_name]').value,unit_price:Number(row.querySelector('[name=unit_price]').value),quantity:qty};
    });
    if(items.some(i=>!i.product_id&&!i.name.trim())){notify('Completá el nombre del producto personalizado.',true);return;}
    const lat=fd.get('latitude')===''?null:Number(fd.get('latitude')),lng=fd.get('longitude')===''?null:Number(fd.get('longitude'));
    const {data,error}=await state.db.rpc('create_order',{p_company_id:state.company.id,p_branch_id:state.branch.id,p_customer_name:fd.get('customer_name'),p_customer_phone:fd.get('customer_phone'),p_address:fd.get('address'),p_neighborhood:fd.get('neighborhood'),p_locality:fd.get('locality'),p_references:fd.get('references'),p_latitude:lat,p_longitude:lng,p_source:fd.get('source'),p_payment_method:fd.get('payment_method'),p_delivery_fee:Number(fd.get('delivery_fee')||0),p_discount:Number(fd.get('discount')||0),p_notes:fd.get('notes'),p_items:items});
    if(error){dbError(error,'No se pudo guardar el pedido. Revisá los datos e intentá nuevamente.');return;}
    closeModal();notify('Pedido creado correctamente.');await refreshAll();changeView('orders');
  }
  function productImagePathFromUrl(url) {
    if(!url) return null;
    try {
      const marker='/storage/v1/object/public/product-images/';
      const pathname=new URL(url).pathname;
      const index=pathname.indexOf(marker);
      if(index<0) return null;
      const path=decodeURIComponent(pathname.slice(index+marker.length));
      return path.startsWith(state.company.id+'/')?path:null;
    } catch { return null; }
  }
  async function uploadProductImage(file) {
    const allowed=['image/jpeg','image/png','image/webp','image/avif'];
    if(!allowed.includes(file.type)) throw new Error('Formato no válido. Usá JPG, PNG, WEBP o AVIF.');
    if(file.size>5*1024*1024) throw new Error('La imagen supera el límite de 5 MB.');
    const extension=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif' })[file.type];
    const id=window.crypto?.randomUUID?.()||('img-'+Date.now()+'-'+Math.random().toString(36).slice(2));
    const path=state.company.id+'/'+id+'.'+extension;
    const {error}=await state.db.storage.from('product-images').upload(path,file,{contentType:file.type,cacheControl:'31536000',upsert:false});
    if(error) throw error;
    const {data}=state.db.storage.from('product-images').getPublicUrl(path);
    return {url:data.publicUrl,path};
  }
  function modalProduct(product=null) {
    openModal(product?'Editar producto':'Nuevo producto',`
      <form id="productForm">
        <div class="form-grid">
          <label>Nombre<input name="name" required minlength="2" maxlength="140" value="${escapeHtml(product?.name||'')}" placeholder="Ej. Hamburguesa completa"></label>
          <label>Categoría<input name="category" value="${escapeHtml(product?.category||'')}" placeholder="Hamburguesas, bebidas..."></label>
          <label>Precio (ARS)<input name="price" type="number" min="0" step="0.01" required value="${Number(product?.price||0)}"></label>
          <div class="full image-upload-field">
            <label for="productImageFile">Foto del producto</label>
            <input id="productImageFile" name="image_file" type="file" accept="image/jpeg,image/png,image/webp,image/avif">
            <small>Elegí una imagen de tu celular o computadora. Máximo 5 MB.</small>
            <div class="product-image-preview-wrap">
              <img id="productImagePreview" class="product-image-preview ${product?.image_url?'':'hidden'}" src="${escapeHtml(product?.image_url||'')}" alt="Vista previa del producto">
              <div id="productImagePlaceholder" class="product-image-preview-placeholder ${product?.image_url?'hidden':''}">La foto aparecerá acá</div>
            </div>
            <button type="button" id="removeProductImage" class="btn quiet small ${product?.image_url?'':'hidden'}">Quitar imagen</button>
          </div>
          <label class="full">Descripción<textarea name="description" rows="2">${escapeHtml(product?.description||'')}</textarea></label>
          <label class="full"><span><input name="is_available" type="checkbox" ${product?.is_available!==false?'checked':''}> Disponible para pedidos</span></label>
        </div>
        <div class="form-actions"><button type="button" class="btn quiet" data-close-modal>Cancelar</button><button class="btn primary" type="submit">Guardar producto</button></div>
      </form>`);
    const form=$('#productForm'),fileInput=$('#productImageFile'),preview=$('#productImagePreview'),placeholder=$('#productImagePlaceholder'),removeButton=$('#removeProductImage');
    let removeExistingImage=false;
    fileInput.addEventListener('change',()=>{
      const file=fileInput.files?.[0];
      if(!file) return;
      if(!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type)){fileInput.value='';notify('Formato no válido. Usá JPG, PNG, WEBP o AVIF.',true);return;}
      if(file.size>5*1024*1024){fileInput.value='';notify('La imagen supera el límite de 5 MB.',true);return;}
      removeExistingImage=false;
      const reader=new FileReader();
      reader.onload=()=>{preview.src=reader.result;preview.classList.remove('hidden');placeholder.classList.add('hidden');removeButton.classList.remove('hidden');};
      reader.readAsDataURL(file);
    });
    removeButton.addEventListener('click',()=>{
      fileInput.value='';removeExistingImage=true;preview.removeAttribute('src');preview.classList.add('hidden');placeholder.classList.remove('hidden');removeButton.classList.add('hidden');
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      if(form.dataset.busy==='true') return;
      const fd=new FormData(form),file=fileInput.files?.[0]||null;
      setFormBusy(form,true,file?'Subiendo imagen...':'Guardando...');
      let uploaded=null;
      try {
        if(file) uploaded=await uploadProductImage(file);
        const payload={company_id:state.company.id,name:String(fd.get('name')||'').trim(),category:String(fd.get('category')||'').trim()||null,price:Number(fd.get('price')),image_url:uploaded?.url||(removeExistingImage?null:(product?.image_url||null)),description:String(fd.get('description')||'').trim()||null,is_available:fd.get('is_available')==='on',updated_at:new Date().toISOString()};
        const q=product?state.db.from('products').update(payload).eq('id',product.id).eq('company_id',state.company.id):state.db.from('products').insert(payload);
        const {error}=await q;
        if(error) throw error;
        const oldPath=productImagePathFromUrl(product?.image_url);
        if(oldPath&&(uploaded||removeExistingImage)) {
          const {error:removeError}=await state.db.storage.from('product-images').remove([oldPath]);
          if(removeError) console.warn('No se pudo eliminar la imagen anterior:',removeError);
        }
        closeModal();notify('Producto guardado.');await refreshAll();
      } catch(error) {
        if(uploaded) await state.db.storage.from('product-images').remove([uploaded.path]);
        dbError(error,'No se pudo guardar el producto ni subir su imagen.');
        setFormBusy(form,false);
      }
    });
  }
  function modalDriver(driver=null) {
    openModal(driver?'Editar repartidor':'Nuevo repartidor',`
      <form id="driverForm"><div class="form-grid">
        <label>Nombre y apellido<input name="full_name" required minlength="2" value="${escapeHtml(driver?.full_name||'')}"></label>
        <label>Teléfono (obligatorio)<input name="phone" required inputmode="tel" value="${escapeHtml(driver?.phone||'')}" placeholder="381..."></label>
        <label>Vehículo<select name="vehicle_type"><option ${(driver?.vehicle_type||'Moto')==='Moto'?'selected':''}>Moto</option><option ${driver?.vehicle_type==='Bicicleta'?'selected':''}>Bicicleta</option><option ${driver?.vehicle_type==='Auto'?'selected':''}>Auto</option><option ${driver?.vehicle_type==='Otro'?'selected':''}>Otro</option></select></label>
        <label>Detalle del vehículo<input name="vehicle_description" value="${escapeHtml(driver?.vehicle_description||'')}" placeholder="Modelo / patente"></label>
        <label class="full">Notas<textarea name="notes" rows="2">${escapeHtml(driver?.notes||'')}</textarea></label>
      </div><div class="form-actions"><button type="button" class="btn quiet" data-close-modal>Cancelar</button><button class="btn primary">Guardar repartidor</button></div></form>`);
    $('#driverForm').addEventListener('submit',async e=>{
      e.preventDefault();const fd=new FormData(e.currentTarget),payload={company_id:state.company.id,full_name:fd.get('full_name').trim(),phone:fd.get('phone').trim(),vehicle_type:fd.get('vehicle_type'),vehicle_description:fd.get('vehicle_description').trim()||null,notes:fd.get('notes').trim()||null,updated_at:new Date().toISOString()};
      const q=driver?state.db.from('drivers').update(payload).eq('id',driver.id).eq('company_id',state.company.id):state.db.from('drivers').insert(payload);
      const {error}=await q;if(error){dbError(error,'No se pudo guardar el repartidor. Verificá que no exista otro con el mismo teléfono.');return;}closeModal();notify('Repartidor guardado.');await refreshAll();
    });
  }
  async function modalAssign(order) {
    const options=state.drivers.filter(d=>d.status!=='offline').map(d=>'<option value="'+d.id+'">'+escapeHtml(d.full_name)+' · '+({available:'Disponible',busy:'Ocupado'}[d.status]||d.status)+'</option>').join('');
    if(!options){notify('Primero agregá un repartidor disponible.',true);changeView('drivers');return;}
    openModal('Asignar repartidor','<form id="assignForm"><p class="field-hint">Pedido #'+order.order_number+' · '+escapeHtml(order.customer_name)+' · '+escapeHtml(order.delivery_address)+'</p><label class="field-label">Repartidor<select name="driver_id" required>'+options+'</select></label><label class="field-label" style="margin-top:10px">Indicaciones<textarea name="notes" rows="2" placeholder="Cobrar en efectivo, llamar al llegar..."></textarea></label><div class="form-actions"><button type="button" class="btn quiet" data-close-modal>Cancelar</button><button class="btn primary">Confirmar asignación</button></div></form>');
    $('#assignForm').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {error}=await state.db.rpc('assign_driver',{p_order_id:order.id,p_driver_id:fd.get('driver_id'),p_notes:fd.get('notes')});if(error){dbError(error);return;}closeModal();notify('Repartidor asignado.');await refreshAll();});
  }
  function modalOrderDetails(order) {
    const a=state.assignments.find(x=>x.order_id===order.id&&activeAssignment.includes(x.status)),driver=state.drivers.find(d=>d.id===a?.driver_id);
    const lines=(order.order_items||[]).map(i=>'<div class="item-mini">'+(i.image_url?'<img src="'+escapeHtml(i.image_url)+'" alt="'+escapeHtml(i.product_name)+'">':'')+'<span>'+i.quantity+' × '+escapeHtml(i.product_name)+' · '+money(i.line_total)+'</span></div>').join('');
    const timeline=state.events.filter(ev=>ev.order_id===order.id).map(ev=>'<div class="driver-line"><span class="secure-dot"></span><div class="driver-line-info"><b>'+escapeHtml(ev.description||ev.event_type)+'</b><small>'+dateFmt(ev.created_at)+'</small></div></div>').join('');
    openModal('Pedido #'+order.order_number,'<div class="form-grid"><div class="full"><span class="status-pill '+order.status+'">'+statusLabels[order.status]+'</span><h3 style="font:700 14px var(--display);margin:12px 0 5px">'+escapeHtml(order.customer_name)+'</h3><p class="field-hint">'+escapeHtml(order.customer_phone)+' · '+escapeHtml(order.delivery_address)+', '+escapeHtml(order.locality)+'</p></div><div class="full"><h3>Productos</h3>'+lines+'</div><div><small class="field-hint">Total del pedido</small><h3>'+money(order.total)+'</h3></div><div><small class="field-hint">Repartidor asignado</small><h3>'+escapeHtml(driver?.full_name||'Sin asignar')+'</h3></div><div class="full"><h3>Historial</h3>'+timeline+'</div></div><div class="form-actions"><button class="btn quiet" data-close-modal>Cerrar</button></div>');
  }
  async function transitionOrder(id,status) {
    const {error}=await state.db.rpc('transition_order',{p_order_id:id,p_status:status,p_notes:'Actualizado desde el panel'});
    if(error){dbError(error,'No se pudo cambiar el estado del pedido.');return;}
    notify('Estado actualizado: '+statusLabels[status]);await refreshAll();
  }
  async function inviteDriver(id) {
    const {data,error}=await state.db.rpc('create_driver_invite',{p_driver_id:id});
    if(error){dbError(error);return;}
    const url=new URL(location.href);url.search='';url.searchParams.set('invite',data);
    openModal('Invitación para el repartidor','<p class="field-hint">Compartí este enlace con el repartidor. El acceso vence en 72 horas y se vincula a una sola cuenta.</p><label class="field-label">Enlace de acceso<input id="driverInviteUrl" readonly value="'+escapeHtml(url.href)+'"></label><div class="form-actions"><button class="btn primary" id="copyInvite">Copiar enlace</button></div>');
    $('#copyInvite').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(url.href);notify('Enlace copiado.')}catch{ $('#driverInviteUrl').select();notify('Copiá el enlace seleccionado.');}});
  }
  function modalCash() {
    const drivers=state.drivers.map(d=>'<option value="'+d.id+'">'+escapeHtml(d.full_name)+'</option>').join('');
    openModal('Registrar movimiento de caja','<form id="cashForm"><div class="form-grid"><label>Tipo<select name="movement_type"><option value="collection">Cobro</option><option value="payout">Rendición a repartidor</option><option value="expense">Gasto</option><option value="adjustment">Ajuste / ingreso</option></select></label><label>Importe (ARS)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Método de pago<select name="payment_method"><option value="cash">Efectivo</option><option value="transfer">Transferencia</option><option value="card">Tarjeta</option><option value="other">Otro</option></select></label><label>Repartidor (opcional)<select name="driver_id"><option value="">No aplica</option>'+drivers+'</select></label><label class="full">Descripción<input name="description" maxlength="250" placeholder="Detalle del movimiento"></label></div><div class="form-actions"><button type="button" class="btn quiet" data-close-modal>Cancelar</button><button class="btn primary">Guardar movimiento</button></div></form>');
    $('#cashForm').addEventListener('submit',async e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const {error}=await state.db.from('cash_movements').insert({company_id:state.company.id,branch_id:state.branch?.id||null,driver_id:fd.get('driver_id')||null,movement_type:fd.get('movement_type'),amount:Number(fd.get('amount')),payment_method:fd.get('payment_method'),description:fd.get('description').trim()||null,created_by:state.user.id});if(error){dbError(error);return;}closeModal();notify('Movimiento guardado.');await refreshAll();});
  }
  async function saveCompanySettings(e) {
    e.preventDefault();const fd=new FormData(e.currentTarget);
    const {error}=await state.db.from('companies').update({name:fd.get('name').trim(),phone:fd.get('phone').trim()||null,email:fd.get('email').trim()||null,timezone:fd.get('timezone'),updated_at:new Date().toISOString()}).eq('id',state.company.id);
    if(error){dbError(error);return;}notify('Configuración guardada.');const {data}=await state.db.from('companies').select('*').eq('id',state.company.id).single();state.company=data;$('#companyName').textContent=data.name;
  }
  async function loadDriverWorkspace() {
    const {data:driver,error}=await state.db.from('drivers').select('*').eq('user_id',state.user.id).maybeSingle();
    if(error) throw error; if(!driver) throw new Error('Tu cuenta todavía no está vinculada a un perfil de repartidor.');
    state.driver=driver; $('#authScreen').classList.add('hidden');$('#onboardingScreen').classList.add('hidden');$('#appShell').classList.add('hidden');$('#driverScreen').classList.remove('hidden');
    $('#driverHello').textContent='Hola, '+driver.full_name.split(' ')[0];$('#driverCompany').textContent=state.company.name;
    await refreshDriverOrders();
  }
  async function refreshDriverOrders() {
    const {data,error}=await state.db.from('delivery_assignments').select('*,orders(*,order_items(*))').eq('driver_id',state.driver.id).in('status',activeAssignment).order('assigned_at',{ascending:false});
    if(error) throw error;
    const rows=data||[];
    $('#driverOrders').innerHTML=rows.length?rows.map(a=>{
      const o=a.orders;const items=(o.order_items||[]).map(i=>'<div class="item-mini">'+(i.image_url?'<img src="'+escapeHtml(i.image_url)+'" alt="'+escapeHtml(i.product_name)+'">':'')+'<span>'+i.quantity+' × '+escapeHtml(i.product_name)+'</span></div>').join('');
      const phone=digits(o.customer_phone),waPhone=whatsappNumber(o.customer_phone),text=encodeURIComponent('Hola '+o.customer_name+', soy el repartidor de '+state.company.name+'. Ya estoy en tu domicilio. ¡Podés salir a recibir tu pedido!');
      let actions='';
      if(a.status==='assigned') actions='<button class="btn primary" data-driver-status="accepted" data-id="'+o.id+'">Aceptar entrega</button>';
      else if(a.status==='accepted') actions='<button class="btn primary" data-driver-status="picked_up" data-id="'+o.id+'">Retiré el pedido</button>';
      else if(a.status==='picked_up') actions='<button class="btn primary" data-driver-status="on_the_way" data-id="'+o.id+'">Iniciar recorrido</button>';
      else if(a.status==='on_the_way') actions='<a class="btn primary" data-driver-arrived="'+o.id+'" target="_blank" rel="noopener" href="https://wa.me/'+waPhone+'?text='+text+'">Avisar que llegué por WhatsApp</a><button class="btn quiet" data-driver-status="delivered" data-id="'+o.id+'">Entregado</button><button class="btn danger" data-driver-status="failed" data-id="'+o.id+'">No pude entregar</button>';
      return '<article class="driver-order-card"><span class="status-pill '+o.status+'">Pedido #'+o.order_number+' · '+statusLabels[o.status]+'</span><h3>'+escapeHtml(o.customer_name)+'</h3><p><b>Dirección:</b> '+escapeHtml(o.delivery_address)+', '+escapeHtml(o.locality)+'<br><b>Referencias:</b> '+escapeHtml(o.address_references||'Sin referencias')+'<br><b>Total:</b> '+money(o.total)+'</p><div class="contact-links"><a href="tel:'+phone+'">Llamar al cliente</a><a class="whatsapp" href="https://wa.me/'+waPhone+'" target="_blank" rel="noopener">WhatsApp</a></div><div class="driver-order-items">'+items+'</div><div class="driver-order-actions">'+actions+'</div></article>';
    }).join(''):'<div class="driver-order-card"><h3>No tenés entregas asignadas</h3><p>Cuando el restaurante te asigne un pedido, va a aparecer acá.</p></div>';
  }
  async function driverStatus(orderId,status) {
    const {error}=await state.db.rpc('driver_update_delivery_status',{p_order_id:orderId,p_status:status});
    if(error){dbError(error,'No se pudo actualizar la entrega.');return;}
    notify('Entrega actualizada.');await refreshDriverOrders();
  }
  function toggleTracking() {
    if(!navigator.geolocation){notify('Este dispositivo no permite obtener ubicación GPS desde el navegador.',true);return;}
    if(state.watchId!==null){navigator.geolocation.clearWatch(state.watchId);state.watchId=null;$('#trackingButton').textContent='Activar GPS';$('#trackingState').textContent='Seguimiento pausado.';return;}
    $('#trackingButton').disabled=true;$('#trackingState').textContent='Esperando permiso y señal GPS…';
    state.watchId=navigator.geolocation.watchPosition(async pos=>{
      $('#trackingButton').disabled=false;$('#trackingButton').textContent='Pausar GPS';$('#trackingState').textContent='Ubicación activa · '+new Date().toLocaleTimeString('es-AR');
      if(Date.now()-state.lastGpsSent<15000)return;state.lastGpsSent=Date.now();
      const {error}=await state.db.rpc('update_driver_location',{p_latitude:pos.coords.latitude,p_longitude:pos.coords.longitude,p_accuracy:pos.coords.accuracy,p_heading:pos.coords.heading,p_speed:pos.coords.speed});
      if(error) console.error('GPS update:',error);
    },err=>{$('#trackingButton').disabled=false;$('#trackingState').textContent=err.code===1?'Permiso de ubicación denegado. Habilitalo en el navegador.':'No se pudo obtener la ubicación GPS.';notify($('#trackingState').textContent,true);navigator.geolocation.clearWatch(state.watchId);state.watchId=null;$('#trackingButton').textContent='Activar GPS';},{enableHighAccuracy:true,maximumAge:10000,timeout:20000});
  }
  async function handleAuthenticatedUser(user) {
    state.user=user;
    if(new URLSearchParams(location.search).has('invite')) {
      const {data,error}=await state.db.rpc('accept_driver_invite',{p_token:new URLSearchParams(location.search).get('invite')});
      if(error) throw error;
      history.replaceState({},'',location.pathname); notify('Cuenta de repartidor vinculada correctamente.');
    }
    await loadWorkspace();
    if(state.company&&state.membership?.role!=='driver') {
      $('#companySettingsForm').elements.name.value=state.company.name;
      $('#companySettingsForm').elements.phone.value=state.company.phone||'';
      $('#companySettingsForm').elements.email.value=state.company.email||'';
      $('#companySettingsForm').elements.timezone.value=state.company.timezone||'America/Argentina/Tucuman';
      $('#accountInfo').innerHTML='<b>Correo:</b> '+escapeHtml(user.email)+'<br><b>Rol:</b> '+escapeHtml(roleLabels[state.membership.role])+'<br><b>Servicio:</b> Delibery Completo<br><b>ID del espacio:</b> '+escapeHtml(state.company.id);
    }
  }
  async function onRegister(e) {
    e.preventDefault();
    const form=e.currentTarget;
    if(form.dataset.busy==='true') return;

    const fd=new FormData(form);
    const email=String(fd.get('email')||'').trim().toLowerCase();
    const fullName=String(fd.get('full_name')||'').trim();
    const companyName=String(fd.get('company')||'').trim();
    const phone=String(fd.get('phone')||'').trim();

    setFormBusy(form,true,'Creando cuenta...');
    try {
      const {data,error}=await state.db.auth.signUp({
        email,
        password:fd.get('password'),
        options:{
          emailRedirectTo:location.href,
          data:{full_name:fullName,phone,restaurant_name:companyName||null}
        }
      });

      if(error) {
        if(isDuplicateSignupError(error)) {
          showAuth('login');
          $('#loginForm').elements.email.value=email;
          notify('Este correo ya tiene un registro iniciado o una cuenta existente. Iniciá sesión; si todavía no confirmaste el correo, usá «Reenviar confirmación».',true);
          return;
        }
        dbError(error,'No se pudo crear la cuenta. Revisá los datos e intentá nuevamente.');
        return;
      }

      // Supabase puede devolver una identidad vacía al proteger la existencia
      // de una dirección que ya está registrada.
      if(data?.user && Array.isArray(data.user.identities) && data.user.identities.length===0) {
        showAuth('login');
        $('#loginForm').elements.email.value=email;
        notify('No se pudo iniciar un registro nuevo con ese correo. Iniciá sesión o reenviá la confirmación si el alta estaba pendiente.',true);
        return;
      }

      if(data.session) {
        state.user=data.user;
        if(new URLSearchParams(location.search).has('invite')) {
          notify('Cuenta creada. Vinculando invitación de repartidor…');
          await handleAuthenticatedUser(data.user);
          return;
        }
        const {error:companyError}=await state.db.rpc('create_company',{
          p_name:companyName,p_full_name:fullName,p_phone:phone||null
        });
        if(companyError) {
          // La cuenta ya existe: conservar la sesión y permitir completar
          // la configuración desde el onboarding sin volver a registrarse.
          try { await handleAuthenticatedUser(data.user); }
          catch(loadError) { dbError(loadError,'La cuenta se creó, pero falta configurar el restaurante. Volvé a ingresar para continuar.'); }
          return;
        }
        notify('Cuenta y restaurante creados.');
        await handleAuthenticatedUser(data.user);
      } else {
        showAuth('login');
        $('#loginForm').elements.email.value=email;
        notify('Cuenta creada. Confirmá tu correo desde el mensaje que te enviamos y luego iniciá sesión para configurar tu restaurante.');
      }
    } catch(error) {
      dbError(error,'No se pudo completar el registro. Verificá tu conexión e intentá nuevamente.');
    } finally {
      setFormBusy(form,false);
    }
  }
  async function onLogin(e) {
    e.preventDefault();
    const form=e.currentTarget;
    if(form.dataset.busy==='true') return;
    const fd=new FormData(form);
    const email=String(fd.get('email')||'').trim().toLowerCase();
    setFormBusy(form,true,'Ingresando...');
    try {
      const {data,error}=await state.db.auth.signInWithPassword({email,password:fd.get('password')});
      if(error) {
        const code=String(error.code||'').toLowerCase();
        if(code==='email_not_confirmed' || /email not confirmed/i.test(error.message||'')) {
          notify('Tu correo todavía no está confirmado. Usá «Reenviar confirmación» y revisá tu bandeja de entrada.',true);
          return;
        }
        if(code==='invalid_credentials' || /invalid login credentials/i.test(error.message||'')) {
          notify('El correo o la contraseña no son correctos.',true);
          return;
        }
        dbError(error,'No se pudo iniciar sesión.');
        return;
      }
      await handleAuthenticatedUser(data.user);
    } catch(error) {
      dbError(error,'No se pudo cargar tu espacio de trabajo.');
    } finally {
      setFormBusy(form,false);
    }
  }
  async function onOnboarding(e) {
    e.preventDefault();
    const form=e.currentTarget;
    if(form.dataset.busy==='true') return;
    const fd=new FormData(form);
    setFormBusy(form,true,'Configurando restaurante...');
    try {
      const {error}=await state.db.rpc('create_company',{
        p_name:String(fd.get('company')||'').trim(),
        p_full_name:String(fd.get('full_name')||'').trim(),
        p_phone:String(fd.get('phone')||'').trim()||null
      });
      if(error) { dbError(error,'No se pudo configurar el restaurante.'); return; }
      notify('Restaurante configurado.');
      await loadWorkspace();
    } catch(error) {
      dbError(error,'No se pudo configurar el restaurante. Revisá los datos e intentá nuevamente.');
    } finally {
      setFormBusy(form,false);
    }
  }
  async function signOut() {
    if(state.channel) await state.db.removeChannel(state.channel);
    if(state.watchId!==null)navigator.geolocation.clearWatch(state.watchId);
    await state.db.auth.signOut();state.user=null;state.company=null;state.membership=null;state.orders=[];
    showAuth('login');
  }
  function exportHistory() {
    const rows=[['Pedido','Cliente','Teléfono','Dirección','Importe','Estado','Creado','Finalizado','Repartidor'],...state.orders.map(o=>{
      const a=state.assignments.find(x=>x.order_id===o.id),d=state.drivers.find(x=>x.id===a?.driver_id);
      return [o.order_number,o.customer_name,o.customer_phone,o.delivery_address,o.total,statusLabels[o.status],o.created_at,o.delivered_at||a?.completed_at||'',d?.full_name||''];
    })];
    const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(';')).join('\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='delibery-historial.csv';a.click();URL.revokeObjectURL(url);
  }
  function bindEvents() {
    $$('#authScreen [data-auth-tab]').forEach(b=>b.addEventListener('click',()=>showAuth(b.dataset.authTab)));
    $('#loginForm').addEventListener('submit',onLogin);$('#registerForm').addEventListener('submit',onRegister);$('#onboardingForm').addEventListener('submit',onOnboarding);
    $('#forgotPassword').addEventListener('click',async()=>{const email=$('#loginForm').elements.email.value.trim();if(!email){notify('Ingresá tu correo electrónico primero.',true);return;}const {error}=await state.db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});if(error)dbError(error);else notify('Te enviamos un enlace para restablecer la contraseña.');});
    $('#resendConfirmation').addEventListener('click',async()=>{
      const email=$('#loginForm').elements.email.value.trim().toLowerCase();
      if(!email){notify('Ingresá tu correo electrónico para reenviar la confirmación.',true);return;}
      const button=$('#resendConfirmation');
      if(button.disabled)return;
      button.disabled=true;button.textContent='Enviando...';
      try {
        const {error}=await state.db.auth.resend({type:'signup',email,options:{emailRedirectTo:location.href}});
        if(error) {
          const message=String(error.message||'').toLowerCase();
          if(/already confirmed|confirmed|not found|rate limit/i.test(message)) {
            notify('No se pudo reenviar el mensaje. Si el correo ya está confirmado, iniciá sesión; si no, esperá un momento y volvé a intentarlo.',true);
          } else dbError(error,'No se pudo reenviar el correo de confirmación.');
        } else {
          notify('Si hay un registro pendiente para ese correo, enviamos una nueva confirmación. Revisá también Spam.');
        }
      } catch(error) {
        dbError(error,'No se pudo reenviar el correo de confirmación.');
      } finally {
        button.disabled=false;button.textContent='Reenviar confirmación';
      }
    });
    $('#logoutButton').addEventListener('click',signOut);$('#logoutOnboarding').addEventListener('click',signOut);$('#driverLogout').addEventListener('click',signOut);
    $('#menuToggle').addEventListener('click',()=>{$('#sidebar').classList.add('open');$('#mobileBackdrop').classList.add('open')});$('#mobileBackdrop').addEventListener('click',()=>{$('#sidebar').classList.remove('open');$('#mobileBackdrop').classList.remove('open')});
    $('#mainNav').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(b)changeView(b.dataset.view)});
    $('#mobileNav').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(b)changeView(b.dataset.view)});
    document.addEventListener('click',e=>{
      const go=e.target.closest('[data-go]');if(go)changeView(go.dataset.go);
      const close=e.target.closest('[data-close-modal]');if(close)closeModal();
      const arrived=e.target.closest('[data-driver-arrived]');
      if(arrived){
        state.db.rpc('driver_mark_arrived',{p_order_id:arrived.dataset.driverArrived})
          .then(({error})=>{if(error)dbError(error,'No se pudo registrar la llegada.');else notify('Llegada registrada. Enviá el aviso desde WhatsApp.');});
      }
      const action=e.target.closest('[data-action]');if(!action)return;
      const {id}=action.dataset;
      if(action.dataset.action==='quick-order')modalOrder();
      if(action.dataset.action==='status')transitionOrder(id,action.dataset.status);
      if(action.dataset.action==='assign'){const o=state.orders.find(x=>x.id===id);if(o)modalAssign(o);}
      if(action.dataset.action==='details'){const o=state.orders.find(x=>x.id===id);if(o)modalOrderDetails(o);}
      if(action.dataset.action==='edit-product'){const p=state.products.find(x=>x.id===id);if(p)modalProduct(p);}
      if(action.dataset.action==='edit-driver'){const d=state.drivers.find(x=>x.id===id);if(d)modalDriver(d);}
      if(action.dataset.action==='invite-driver')inviteDriver(id);
      if(action.dataset.action==='driver-status')state.db.from('drivers').update({status:action.dataset.status,updated_at:new Date().toISOString()}).eq('id',id).eq('company_id',state.company.id).then(({error})=>{if(error)dbError(error);else refreshAll()});
    });
    $('#newOrderButton').addEventListener('click',modalOrder);$('#newOrderButton2').addEventListener('click',modalOrder);$('#shareOrderLinkButton').addEventListener('click',sharePublicOrderLink);
    $('#addProductButton').addEventListener('click',()=>modalProduct());$('#addDriverButton').addEventListener('click',()=>modalDriver());
    $('#addCashButton').addEventListener('click',modalCash);$('#exportHistoryButton').addEventListener('click',exportHistory);
    $('#closeModalButton').addEventListener('click',closeModal);$('#modalLayer').addEventListener('click',e=>{if(e.target===$('#modalLayer'))closeModal()});
    $('#orderSearch').addEventListener('input',renderOrders);$('#orderStatusFilter').addEventListener('change',renderOrders);
    $('#customerSearch').addEventListener('input',renderCustomers);$('#historySearch').addEventListener('input',renderHistory);$('#historyStatusFilter').addEventListener('change',renderHistory);
    $('#reportPeriod').addEventListener('change',renderReports);$('#refreshMapButton').addEventListener('click',()=>refreshAll().then(()=>notify('Mapa actualizado.')).catch(dbError));
    $('#companySettingsForm').addEventListener('submit',saveCompanySettings);
    $('#driverOrders').addEventListener('click',e=>{const b=e.target.closest('[data-driver-status]');if(b)driverStatus(b.dataset.id,b.dataset.driverStatus)});
    $('#trackingButton').addEventListener('click',toggleTracking);
  }
  async function init() {
    if(!cfg.url||!cfg.anonKey||!window.supabase?.createClient){showAuth();notify('Falta configurar la conexión con Supabase.',true);return;}
    state.db=window.supabase.createClient(cfg.url,cfg.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    bindEvents();
    const {data:{session},error}=await state.db.auth.getSession();
    if(error){notify(error.message,true);showAuth();return;}
    if(session){try{await handleAuthenticatedUser(session.user);}catch(err){dbError(err,'No se pudo iniciar el espacio de trabajo.');showAuth();}}
    else showAuth(new URLSearchParams(location.search).has('invite')?'login':'login');
    state.db.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'){showAuth('login');return;}
      if(event==='SIGNED_IN'&&session&&!state.company&&!state.driver) setTimeout(()=>handleAuthenticatedUser(session.user).catch(err=>dbError(err)),0);
    });
  }
  init().catch(err=>{console.error(err);notify(err.message||'Error al iniciar.',true);showAuth();});
})();
