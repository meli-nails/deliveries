'use strict';
(() => {
  const cfg=window.DELIBERY_SUPABASE_CONFIG||{};
  const params=new URLSearchParams(location.search);
  const token=params.get('token')||'';
  const $=s=>document.querySelector(s);
  const state={db:null,menu:null,cart:new Map(),map:null,marker:null,latitude:null,longitude:null,busy:false};
  const money=value=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2}).format(Number(value)||0);
  const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  function toast(message,error=false){const el=$('#publicOrderToast');el.textContent=message;el.classList.toggle('error',error);el.classList.add('show');setTimeout(()=>el.classList.remove('show'),3500);}
  function show(id){['publicOrderLoading','publicOrderUnavailable','publicOrderSuccess','publicOrderContent'].forEach(x=>$('#'+x).classList.toggle('hidden',x!==id));}
  function renderProducts(){
    const products=state.menu.products||[];
    $('#publicProductGrid').innerHTML=products.length?products.map(p=>'<article class="public-product-card">'+(p.image_url?'<img src="'+esc(p.image_url)+'" alt="'+esc(p.name)+'" loading="lazy">':'<div class="public-product-placeholder">D</div>')+'<div class="public-product-info"><b>'+esc(p.name)+'</b>'+(p.description?'<p>'+esc(p.description)+'</p>':'')+'<div><strong>'+money(p.price)+'</strong><button type="button" class="btn primary small" data-add-product="'+p.id+'">Agregar</button></div></div></article>').join(''):'<div class="empty-state">Este negocio todavía no tiene productos disponibles.</div>';
  }
  function renderCart(){
    const items=[...state.cart.values()];
    $('#publicCartCount').textContent=items.length?items.reduce((n,x)=>n+x.quantity,0)+' producto(s)':'Todavía no agregaste productos';
    $('#publicCartItems').innerHTML=items.length?items.map(i=>'<div class="public-cart-item"><div><b>'+esc(i.name)+'</b><small>'+money(i.price)+' c/u</small></div><div class="public-qty"><button type="button" data-cart-change="'+i.id+'" data-delta="-1" aria-label="Quitar uno">−</button><b>'+i.quantity+'</b><button type="button" data-cart-change="'+i.id+'" data-delta="1" aria-label="Agregar uno">+</button></div><strong>'+money(i.price*i.quantity)+'</strong></div>').join(''):'<div class="empty-state">Elegí productos del menú para comenzar.</div>';
    $('#publicCartTotal').textContent=money(items.reduce((n,i)=>n+i.price*i.quantity,0));
  }
  function addProduct(id,delta=1,notify=false){
    const p=state.menu.products.find(x=>x.id===id);if(!p)return;
    const current=state.cart.get(id),quantity=(current?.quantity||0)+delta;
    if(quantity<=0)state.cart.delete(id);
    else if(quantity<=99)state.cart.set(id,{id:p.id,name:p.name,price:Number(p.price),quantity});
    else return;
    renderCart();
    if(notify&&delta>0)toast('Se agregó '+p.name+' a tu pedido.');
  }
  function initMap(){
    const el=$('#publicOrderMap');if(!el||!window.L)return;
    state.map=L.map(el,{scrollWheelZoom:false}).setView([-26.8241,-65.2226],12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(state.map);
    const setPoint=(lat,lng)=>{
      state.latitude=Number(lat);state.longitude=Number(lng);
      const point=[state.latitude,state.longitude];
      if(state.marker)state.marker.setLatLng(point);else state.marker=L.marker(point).addTo(state.map);
      $('#publicLocationStatus').textContent='Ubicación marcada correctamente.';
    };
    state.map.on('click',e=>setPoint(e.latlng.lat,e.latlng.lng));
    $('#publicUseLocation').addEventListener('click',()=>{
      if(!navigator.geolocation){toast('Este navegador no ofrece geolocalización.',true);return;}
      navigator.geolocation.getCurrentPosition(pos=>{setPoint(pos.coords.latitude,pos.coords.longitude);state.map.setView([state.latitude,state.longitude],16);},
        err=>toast(err.code===1?'Tenés que permitir el acceso a tu ubicación.':'No se pudo obtener tu ubicación.',true),
        {enableHighAccuracy:true,timeout:15000,maximumAge:10000});
    });
    setTimeout(()=>state.map.invalidateSize(),180);
  }
  async function submit(e){
    e.preventDefault();if(state.busy)return;
    const items=[...state.cart.values()];
    if(!items.length){toast('Agregá al menos un producto.',true);return;}
    const form=e.currentTarget,fd=new FormData(form),button=$('#publicSubmitOrder');
    state.busy=true;button.disabled=true;button.textContent='Enviando…';
    try{
      const {data,error}=await state.db.rpc('create_public_order',{
        p_token:token,p_customer_name:fd.get('customer_name'),p_customer_phone:fd.get('customer_phone'),
        p_address:fd.get('address'),p_neighborhood:fd.get('neighborhood'),p_locality:fd.get('locality'),
        p_references:fd.get('references'),p_latitude:state.latitude,p_longitude:state.longitude,
        p_payment_method:fd.get('payment_method'),p_notes:fd.get('notes'),
        p_items:items.map(i=>({product_id:i.id,quantity:i.quantity}))
      });
      if(error)throw error;
      $('#publicOrderSuccessText').textContent='Tu solicitud #'+data.order_number+' fue recibida. El negocio se comunicará con vos por WhatsApp o teléfono para confirmarla.';
      show('publicOrderSuccess');window.scrollTo({top:0,behavior:'smooth'});
    }catch(error){
      console.error(error);toast(({ORDER_LINK_UNAVAILABLE:'Este enlace ya no está activo. Pedí uno nuevo al negocio.',PRODUCT_NOT_AVAILABLE:'Uno de los productos ya no está disponible. Actualizá la página y revisá el menú.',INVALID_CUSTOMER_PHONE:'Revisá el número de teléfono.',INVALID_ADDRESS:'Completá una dirección válida.'})[error.message]||'No se pudo enviar el pedido. Revisá los datos e intentá nuevamente.',true);
    }finally{state.busy=false;button.disabled=false;button.textContent='Enviar solicitud de pedido';}
  }
  async function init(){
    if(!cfg.url||!cfg.anonKey||!window.supabase?.createClient||token.length!==64){show('publicOrderUnavailable');return;}
    state.db=window.supabase.createClient(cfg.url,cfg.anonKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await state.db.rpc('get_public_order_menu',{p_token:token});
    if(error||!data){show('publicOrderUnavailable');return;}
    state.menu=data;$('#publicCompanyName').textContent=data.company_name;$('#publicBranchName').textContent=[data.branch_name,data.locality].filter(Boolean).join(' · ');
    renderProducts();renderCart();show('publicOrderContent');initMap();$('#publicOrderForm').addEventListener('submit',submit);
    $('#publicProductGrid').addEventListener('click',e=>{const b=e.target.closest('[data-add-product]');if(b)addProduct(b.dataset.addProduct,1,true);});
    $('#publicCartItems').addEventListener('click',e=>{const b=e.target.closest('[data-cart-change]');if(b)addProduct(b.dataset.cartChange,Number(b.dataset.delta));});
  }
  init().catch(error=>{console.error(error);show('publicOrderUnavailable');});
})();