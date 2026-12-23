import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertCircle, ArrowRight, BarChart3, Bell, ChevronDown, Clock3, CloudOff, LayoutGrid, LogOut, Menu, Minus, Moon, Package, Plus, ReceiptText, RefreshCw, Search, ShoppingBag, ShoppingCart, Store, Sun, Trash2, Truck, Users, Wifi, X } from 'lucide-react';
import { available, change, client, configError, demoProfile, demoSnapshot, emptyLocal, expiringProducts, loadSnapshot, localDate, message, money, newId, pendingTicket, read, rpc, stamp, totalOf, write } from './data';
import type { Line, Local, Product, Profile, Ticket } from './data';
import { ExpiryNotifications, Inventory, Modal, Operations, Reports, Team, TicketDetail } from './sections';
import './style.css';

const authRedirect = (mode: string) => location.origin + '/?auth=' + mode;
const authParam = new URLSearchParams(location.search).get('auth');
const passwordEmailEnabled = import.meta.env.VITE_ENABLE_PASSWORD_EMAIL === 'true';
const demo = !client && !configError;
const menu = [
  { id:'pos',label:'Punto de venta',icon:LayoutGrid },
  { id:'inventory',label:'Inventario',icon:Package,admin:true },
  { id:'purchases',label:'Compras',icon:Truck,admin:true },
  { id:'sales',label:'Historial de ventas',icon:ReceiptText },
  { id:'reports',label:'Reportes',icon:BarChart3,admin:true },
  { id:'notifications',label:'Notificaciones',icon:Bell,admin:true },
  { id:'team',label:'Usuarios',icon:Users,admin:true },
] as const;
type View = (typeof menu)[number]['id'];
type PageLocation = { view:View; inventorySearch:string };

function currentPage(): PageLocation {
  const requested=new URLSearchParams(location.search).get('view');
  const view=menu.find(item=>item.id===requested)?.id??'pos';
  const filter=history.state?.inventorySearch;
  return { view,inventorySearch:view==='inventory'&&typeof filter==='string'?filter:'' };
}

function savePage(page:PageLocation,replace:boolean) {
  const url=new URL(location.href);
  if(page.view==='pos') url.searchParams.delete('view');
  else url.searchParams.set('view',page.view);
  const state={...history.state,inventorySearch:page.inventorySearch};
  if(replace) history.replaceState(state,'',url);
  else history.pushState(state,'',url);
}

function Login({ mode, setMode, notice, onDone, themeControl }: { mode: string; setMode: (mode: string) => void; notice: string; onDone: () => void; themeControl: React.ReactNode }) {
  const [feedback,setFeedback] = useState('');
  const [busy,setBusy] = useState(false);
  const update = ['recovery','invite','password'].includes(mode);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!client) return;
    setBusy(true);
    setFeedback('');
    try {
      const email = String(form.get('email') ?? '').trim();
      const password = String(form.get('password') ?? '');
      if (update && password !== form.get('confirm')) throw Error('Las contraseñas deben coincidir.');
      const response = mode === 'forgot'
        ? await client.auth.resetPasswordForEmail(email,{ redirectTo:authRedirect('recovery') })
        : update ? await client.auth.updateUser({ password }) : await client.auth.signInWithPassword({ email,password });
      if (response.error) throw response.error;
      if (mode === 'forgot') setFeedback('Si el correo está asociado a una cuenta, recibirás un enlace de recuperación.');
      else {
        if (update) {
          const url=new URL(location.href);
          url.searchParams.delete('auth');
          url.hash='';
          history.replaceState(history.state,'',url);
        }
        onDone();
      }
    } catch (error) { setFeedback(message(error)); }
    finally { setBusy(false); }
  }
  return <main className="auth-screen"><section className="auth-box">
    <div className="auth-heading"><Brand/>{themeControl}</div><h1>{mode==='forgot' ? 'Recuperar contraseña' : update ? 'Elige una contraseña' : 'Iniciar sesión'}</h1>
    <p className="muted">{mode==='forgot' ? passwordEmailEnabled
      ? 'Enviaremos un enlace a tu correo.'
      : 'Si eres cajero, pide al administrador de la tienda que restablezca tu contraseña. Si eres administrador, puedes restablecerla desde la terminal administrativa.'
      : update ? 'Usa al menos 8 caracteres.' : 'Accede al espacio de trabajo de tu tienda.'}</p>
    {(feedback || notice) && <div className="notice" role="status">{feedback || notice}</div>}
    {(mode!=='forgot'||passwordEmailEnabled) && <form onSubmit={submit}>
      {!update && <label>Correo electrónico<input name="email" type="email" autoComplete="email" required /></label>}
      {mode!=='forgot' && <label>Contraseña<input name="password" type="password" autoComplete={update?'new-password':'current-password'} minLength={update?8:undefined} required /></label>}
      {update && <label>Confirma la contraseña<input name="confirm" type="password" autoComplete="new-password" minLength={8} required /></label>}
      <button className="primary" disabled={busy || !navigator.onLine}>{busy ? 'Procesando…' : mode==='forgot' ? 'Enviar enlace' : update ? 'Guardar contraseña' : 'Entrar'}</button>
    </form>}
    <button className="link-button" onClick={() => {setFeedback('');setMode(mode==='login'?'forgot':'login');}}>{mode==='login'?'Olvidé mi contraseña':'Volver'}</button>
  </section></main>;
}

function Brand() {
  return <div className="brand"><span className="brand-icon"><Store size={21}/></span><div><strong>Punto Venta</strong><span>Mi Tienda</span></div></div>;
}
export function ProductImage({product}: {product: Product}) {
  return <div className={'product-image color-' + product.category_id.slice(-1).replace(/[^0-4]/g,'2')}>
    {product.image ? <img src={product.image} alt="" /> : product.icon ? <span aria-hidden="true">{product.icon}</span> : <Package aria-hidden="true" size={36}/>}
  </div>;
}

function App() {
  const [darkTheme,setDarkTheme] = useState(()=>document.documentElement.dataset.theme==='dark');
  const [profile,setProfile] = useState<Profile|null>(null);
  const [local,setLocal] = useState<Local>(emptyLocal);
  const [online,setOnline] = useState(navigator.onLine);
  const [ready,setReady] = useState(false);
  const [authMode,setAuthMode] = useState(authParam==='recovery'||authParam==='invite'?authParam:'login');
  const [page,setPage] = useState(currentPage);
  const {view,inventorySearch}=page;
  const [today,setToday] = useState(()=>localDate());
  const [note,setNote] = useState('');
  const [submitting,setSubmitting] = useState(false);
  const [syncing,setSyncing] = useState(false);
  const [search,setSearch] = useState('');
  const [category,setCategory] = useState('');
  const [drawer,setDrawer] = useState(false);
  const [account,setAccount] = useState(false);
  const [selected,setSelected] = useState<Ticket|null>(null);
  const [cartPreview,setCartPreview] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const cartRef = useRef<HTMLElement>(null);
  const openCartAfterNavigation = useRef(false);
  const generation = useRef(0);
  const activeSync = useRef<Promise<void> | null>(null);
  const navigate=useCallback((next:View,filter='',replace=false)=>{
    const newPage={view:next,inventorySearch:next==='inventory'?filter:''};
    savePage(newPage,replace||currentPage().view===next);
    setPage(newPage);
    setDrawer(false);
    setAccount(false);
    setSelected(null);
    setCartPreview(false);
  },[]);

  useEffect(()=>{
    function goBackOrForward() {
      setPage(currentPage());
      setDrawer(false);
      setAccount(false);
      setSelected(null);
      setCartPreview(false);
    }
    window.addEventListener('popstate',goBackOrForward);
    return ()=>window.removeEventListener('popstate',goBackOrForward);
  },[]);

  useEffect(()=>{
    if(profile?.role==='cashier'&&menu.some(item=>item.id===view&&'admin' in item)) navigate('pos','',true);
  },[profile,view,navigate]);
  useEffect(()=>{
    if(view!=='pos'||!openCartAfterNavigation.current||!cartRef.current) return;
    openCartAfterNavigation.current=false;
    cartRef.current.focus({preventScroll:true});
    cartRef.current.scrollIntoView({block:'start'});
  },[view]);
  useEffect(()=>{
    const clock=window.setInterval(()=>setToday(localDate()),60000);
    return ()=>window.clearInterval(clock);
  },[]);

  function toggleTheme() {
    const theme = darkTheme?'light':'dark';
    document.documentElement.dataset.theme=theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='dark'?'#111714':'#f7f8f8');
    try { localStorage.setItem('punto-venta-theme',theme); } catch { /* Keep the theme for this session. */ }
    setDarkTheme(!darkTheme);
  }

  const login = useCallback(async () => {
    const attempt = ++generation.current;
    let who: Profile | null = null;
    try {
      if (demo) {
        who = demoProfile;
        await change(who.id, current => current);
        if (!(await read<Local>(who.id))?.snapshot) {
          const initial = await demoSnapshot();
          await change(who.id,current => ({...current,snapshot:initial}));
        }
      } else if (client) {
        if (!navigator.onLine) {
          const owner = await read<string>('owner');
          const cached = owner ? await read<Local>(owner) : undefined;
          const lease = cached?.snapshot?.lease;
          if (lease && lease.owner===owner && lease.device===await read<string>('device') && Date.parse(lease.expires_at)>Date.now()) {
            who = cached!.snapshot!.profile;
          } else setNote('Conéctate e inicia sesión para recuperar acceso a esta caja.');
        } else {
          const { data: { session } } = await client.auth.getSession();
          if (session) {
            const result = await client.from('profiles').select('*').eq('id',session.user.id).maybeSingle();
            if (result.error) throw result.error;
            if (result.data?.active) who = result.data as Profile;
            else {
              await write('owner',null);
              setNote('La cuenta no tiene acceso. Las ventas guardadas siguen en este dispositivo para revisión.');
            }
          }
        }
      } else setNote('Completa ambas variables de Supabase para iniciar sesión.');
      if (attempt!==generation.current) return;
      const saved = who ? await read<Local>(who.id) : undefined;
      if (who) {
        await write('owner',who.id);
        const owners = await read<string[]>('owners') ?? [];
        if (!owners.includes(who.id)) await write('owners',[...owners,who.id]);
      }
      if (attempt===generation.current) { setLocal(saved ?? emptyLocal()); setProfile(who); }
    } catch (error) { if (attempt===generation.current) setNote(message(error)); }
    finally { if (attempt===generation.current) setReady(true); }
  },[]);

  useEffect(() => {
    void login();
    const status = () => setOnline(navigator.onLine);
    window.addEventListener('online',status);
    window.addEventListener('offline',status);
    const subscription = client?.auth.onAuthStateChange((event) => {
      if (event==='PASSWORD_RECOVERY') setAuthMode('recovery');
      if (event==='SIGNED_OUT') {
        ++generation.current;
        setProfile(null);
        setLocal(emptyLocal());
      }
    });
    return () => {
      window.removeEventListener('online',status);
      window.removeEventListener('offline',status);
      subscription?.data.subscription.unsubscribe();
    };
  },[login]);

  const sync = useCallback((who: Profile, loud = false): Promise<void> => {
    if (activeSync.current) return activeSync.current;
    if (!navigator.onLine) { if (loud) setNote('Sin conexión. Las ventas siguen guardadas en este dispositivo.'); return Promise.resolve(); }
    const attempt = generation.current;
    const task = async () => {
      setSyncing(true);
      try {
        if (demo) {
          const updated = await change(who.id,current => {
            if (!current.snapshot) return current;
            const products = current.snapshot.products.map(p=>({...p}));
            const tickets = [...current.tickets];
            const movements = [...(current.movements ?? [])];
            for (const sale of current.queue) {
              if (tickets.some(ticket=>ticket.id===sale.id)) continue;
              const issues = sale.lines.flatMap(line => {
                const stock = products.find(p=>p.id===line.product_id)?.stock ?? 0;
                return stock < line.quantity ? [{ product:line.name,requested:line.quantity,available:stock }] : [];
              });
              if (!issues.length) for (const line of sale.lines) {
                products.find(p=>p.id===line.product_id)!.stock-=line.quantity;
                movements.unshift({id:newId(),product_id:line.product_id,quantity:-line.quantity,
                  kind:'venta',unit_cost:Number(line.cost_version),created_at:new Date().toISOString(),operator:who.id});
              }
              tickets.unshift({ ...pendingTicket(sale,who.name), issues, status:issues.length?'review':'confirmed',
                received_at:new Date().toISOString(), cost_total:Math.round(sale.lines.reduce((sum,line)=>sum+line.quantity*Number(line.cost_version),0)*100)/100,
                lines:sale.lines.map(line=>({...line,unit_cost:Number(line.cost_version)})) });
            }
            return { ...current,queue:[],tickets,movements,snapshot:{...current.snapshot,products,synced:new Date().toISOString()} };
          });
          if (attempt===generation.current) setLocal(updated);
        } else {
          const { data: access, error } = await client!.from('profiles').select('*').eq('id',who.id).maybeSingle();
          if (error) throw error;
          if (!access?.active) {
            if (attempt===generation.current) {
              await write('owner',null);
              setProfile(null);
              setNote('La cuenta perdió acceso. Un administrador puede revisar las ventas guardadas en este dispositivo.');
            }
            return;
          }
          const original = await read<Local>(who.id) ?? emptyLocal();
          const processed = new Map<string,Ticket>();
          for (const sale of original.queue) {
            const status = await rpc<'confirmed'|'review'>('submit_sale',{ p:sale });
            processed.set(sale.id,{...pendingTicket(sale,who.name),status});
          }
          const snapshot = await loadSnapshot(access as Profile);
          const updated = await change(who.id,current=>({
            ...current,snapshot, queue:current.queue.filter(sale=>!processed.has(sale.id)),
            tickets:[...processed.values(),...current.tickets.filter(ticket=>!processed.has(ticket.id))].slice(0,250),
          }));
          if (attempt===generation.current) {setLocal(updated);setProfile(access as Profile);}
        }
        if (loud && attempt===generation.current) setNote('Sincronización completada.');
      } catch (error) {
        if (attempt===generation.current) setNote('Sincronización pendiente. ' + message(error));
      } finally { setSyncing(false); }
    };
    activeSync.current = task().finally(()=>{activeSync.current=null;});
    return activeSync.current;
  },[]);

  const profileId = profile?.id;
  useEffect(()=>{
    if (ready && profile?.role==='cashier' && ['password','recovery','invite'].includes(authMode)) {
      setAuthMode('login');
    }
  },[ready,profile,authMode]);
  const initialSync = useRef('');
  useEffect(()=>{
    if (!online || authMode!=='login' || !profile || !profileId) {initialSync.current='';return;}
    if (initialSync.current!==profileId) {
      initialSync.current=profileId;
      void sync(profile);
    }
  },[online,profile,profileId,authMode,sync]);
  useEffect(()=>{
    if (!profile || authMode!=='login') return;
    function resume() {
      if (document.visibilityState==='visible' && navigator.onLine && profile) void sync(profile);
    }
    document.addEventListener('visibilitychange',resume);
    return ()=>document.removeEventListener('visibilitychange',resume);
  },[profile,authMode,sync]);

  useEffect(()=>{
    function keyboard(event: KeyboardEvent) {
      if (event.key==='F2' || (event.key==='/' && !['INPUT','SELECT','TEXTAREA'].includes((event.target as HTMLElement).tagName))) {
        event.preventDefault();
        navigate('pos');
        requestAnimationFrame(()=>searchRef.current?.focus());
      }
    }
    window.addEventListener('keydown',keyboard);
    return ()=>window.removeEventListener('keydown',keyboard);
  },[navigate]);
  useEffect(()=>{
    if (!note || !profile || authMode!=='login') return;
    const timer = window.setTimeout(()=>setNote(''),7000);
    return ()=>window.clearTimeout(timer);
  },[note,profile,authMode]);

  async function signOut() {
    ++generation.current;
    await write('owner',null);
    setProfile(null);
    setLocal(emptyLocal());
    navigate('pos','',true);
    if (client) await client.auth.signOut({scope:'local'});
  }
  async function mutate(update: (current: Local)=>Local) {
    if (!profile) return;
    const attempt = generation.current;
    const saved = await change(profile.id,update);
    if (attempt===generation.current) setLocal(saved);
  }
  const snapshot = local.snapshot;
  useEffect(()=>{
    if (demo || online || !profile || !snapshot) return;
    const expiresIn = Date.parse(snapshot.lease.expires_at)-Date.now();
    const timer=window.setTimeout(()=>{
      setProfile(null);
      setNote('La autorización sin conexión venció. Inicia sesión con internet para enviar tus ventas guardadas.');
    },Math.max(0,expiresIn));
    return ()=>window.clearTimeout(timer);
  },[online,profile,snapshot]);
  const categories = snapshot?.categories ?? [];
  const products = snapshot?.products ?? [];
  const lines: Line[] = products.flatMap(product => local.cart[product.id] ? [{
    product_id:product.id,name:product.name,presentation:product.presentation,price:product.price,
    cost_version:product.cost_version,quantity:local.cart[product.id],
  }] : []);
  const units = lines.reduce((sum,line)=>sum+line.quantity,0);
  const total = totalOf(lines);
  function goToCart() {
    openCartAfterNavigation.current=true;
    navigate('pos');
  }
  useEffect(()=>{
    if (selected?.status!=='pending') return;
    const submitted=local.tickets.find(ticket=>ticket.id===selected.id);
    if (!submitted) return;
    if (!client) { setSelected(submitted); return; }
    let current=true;
    rpc<Ticket>('ticket_detail',{p_id:submitted.id}).catch(()=>submitted).then(ticket=>{
      if (current) setSelected(ticket ?? submitted);
    });
    return ()=>{current=false;};
  },[local.tickets,selected]);

  async function cartQuantity(product: Product, delta: number) {
    if (submitting) return;
    try { await mutate(current=>{
      const fresh = current.snapshot?.products.find(p=>p.id===product.id);
      if (!fresh) return current;
      const quantity = Math.max(0,(current.cart[product.id] ?? 0)+delta);
      if (quantity>available(fresh,current.queue) && delta>0) throw Error('No quedan más unidades disponibles.');
      return {...current,cart:{...current.cart,[product.id]:quantity}};
    }); } catch(error) {setNote(message(error));}
  }
  async function checkout() {
    if (!profile || !snapshot || submitting) return;
    setSubmitting(true);
    let ticket: Ticket | undefined;
    try {
      await mutate(current=>{
        const currentSnapshot = current.snapshot;
        if (!currentSnapshot || Date.parse(currentSnapshot.lease.expires_at)<=Date.now()) throw Error('Autorización vencida. Conéctate e inicia sesión para renovar el acceso.');
        const soldLines = currentSnapshot.products.flatMap(p=>{
          const quantity = current.cart[p.id] ?? 0;
          if (!quantity) return [];
          if (p.archived || quantity>available(p,current.queue)) throw Error('Revisa las existencias de '+p.name+'.');
          return [{product_id:p.id,name:p.name,presentation:p.presentation,price:p.price,cost_version:p.cost_version,quantity}];
        });
        if (!soldLines.length) throw Error('Agrega un producto al carrito.');
        const sale = {id:newId(),device:currentSnapshot.lease.device,lease:currentSnapshot.lease.id,sold_at:new Date().toISOString(),lines:soldLines};
        ticket=pendingTicket(sale,profile.name);
        return {...current,cart:{},queue:[...current.queue,sale]};
      });
      if (online) await sync(profile);
      let refreshed = await read<Local>(profile.id);
      if (online && refreshed?.queue.some(sale=>sale.id===ticket?.id) && syncing) {
        await sync(profile);
        refreshed = await read<Local>(profile.id);
      }
      const saved = refreshed?.tickets.find(item=>item.id===ticket?.id);
      if (ticket) {
        let detail: Ticket | null = null;
        if (client && saved) {
          try { detail=await rpc<Ticket>('ticket_detail',{p_id:saved.id}); } catch { /* The local ticket still confirms the sale. */ }
        }
        setSelected(detail ?? saved ?? ticket);
      }
      setNote(saved?.status==='confirmed'?'Venta registrada.':saved?.status==='review'?'La venta requiere revisión.':'Venta guardada en este dispositivo.');
    } catch(error) {setNote(message(error));}
    finally {setSubmitting(false);}
  }
  async function refresh() { if (profile) await sync(profile); }
  if (!ready) return <div className="loading"><Brand/><p>Cargando la tienda…</p></div>;
  const passwordMode = ['password','recovery','invite'].includes(authMode);
  const allowedAuthMode = passwordMode && profile?.role!=='admin' ? 'login' : authMode;
  const themeLabel=darkTheme?'Activar tema claro':'Activar tema oscuro';
  const themeControl=<button type="button" className="icon-button theme-toggle" aria-label={themeLabel} title={themeLabel} onClick={toggleTheme}>
    {darkTheme?<Sun size={19}/>:<Moon size={19}/>}
  </button>;
  if (!profile || allowedAuthMode!=='login') return <Login mode={allowedAuthMode} setMode={setAuthMode} notice={note} themeControl={themeControl} onDone={()=>{setAuthMode('login');setNote('');void login();}}/>;
  const admin = profile.role==='admin';
  const expiryAlerts = admin?expiringProducts(products,local.queue,today):[];
  const normalized = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const filtered = products.filter(p=>!p.archived && (!category||p.category_id===category) && normalized(p.name+' '+p.presentation).includes(normalized(search.trim())));
  const cartItems=lines.length ? <div className="cart-lines">{lines.map(line=>{
    const product=products.find(p=>p.id===line.product_id)!;
    return <div className="cart-line" key={line.product_id}>
      <div className="mini-product"><ProductImage product={product}/></div>
      <div className="cart-description">
        <strong>{line.name}</strong><small>{money(line.price)} c/u</small>
        <div className="stepper">
          <button aria-label={'Quitar una unidad de '+line.name} disabled={submitting} onClick={()=>void cartQuantity(product,-1)}><Minus size={13}/></button>
          <span>{line.quantity}</span>
          <button aria-label={'Sumar una unidad de '+line.name} disabled={submitting||line.quantity>=available(product,local.queue)} onClick={()=>void cartQuantity(product,1)}><Plus size={13}/></button>
        </div>
      </div>
      <div className="cart-line-actions">
        <strong>{money(totalOf([line]))}</strong>
        <button className="icon-button" title="Quitar producto" aria-label={'Quitar '+line.name+' del carrito'} disabled={submitting} onClick={()=>void mutate(current=>{
          const cart={...current.cart};
          delete cart[line.product_id];
          return {...current,cart};
        })}><Trash2 size={16}/></button>
      </div>
    </div>;
  })}</div>:<div className="empty cart-empty"><span><ShoppingBag size={31}/></span><strong>Tu carrito está vacío</strong><p>Agrega productos del catálogo<br/>para comenzar una venta.</p></div>;
  return <div className="app-shell">
    {drawer && <button className="sidebar-cover" aria-label="Cerrar navegación" onClick={()=>setDrawer(false)}/>}
    <aside className={'sidebar'+(drawer?' opened':'')}>
      <Brand/>
      <div className="nav-group">
        <span className="nav-caption">ESPACIO DE TRABAJO</span>
        {menu.filter(item=>!('admin' in item)||admin).map(({id,label,icon:Icon})=><button key={id} onClick={()=>navigate(id)} className={'nav-item '+(view===id?'active':'')}><Icon size={19}/>{label}</button>)}
      </div>
      <div className="side-bottom">
        {demo && <div className="demo-mark"><span/> Modo demostración</div>}
        <div className="account-wrap">
          <button className="account" onClick={()=>setAccount(!account)} aria-expanded={account}><span className="avatar">{profile.name.split(' ').map(n=>n[0]).slice(0,2).join('')}</span><span><strong>{profile.name}</strong><small>{admin?'Administración':'Cajero'}</small></span><ChevronDown size={15}/></button>
          {account && <div className="account-menu">{!demo && <>{admin&&<button onClick={()=>{setAuthMode('password');setAccount(false);}}>Cambiar contraseña</button>}<button onClick={()=>void signOut()}><LogOut size={15}/> Cerrar sesión</button></>}<button onClick={()=>{setAccount(false);setNote(profile.email);}}>Ver correo de la cuenta</button></div>}
        </div>
      </div>
    </aside>
    <main className="workspace">
      <header className={'topbar'+(admin?' has-notifications':'')}>
        <button className="icon-button mobile-menu" onClick={()=>setDrawer(true)} aria-label="Abrir navegación"><Menu size={23}/></button>
        <span className="top-location">Mi Tienda <span>/</span> <strong>{menu.find(item=>item.id===view)?.label}</strong></span>
        <div className="connection"><span className={online?'online':'offline'}>{online?<Wifi size={15}/>:<CloudOff size={16}/>} {online?'En línea':'Sin conexión'}</span>
          <button className="sync-button" aria-label="Sincronizar ahora" disabled={syncing} onClick={()=>void sync(profile,true)}><RefreshCw size={15} className={syncing?'spin':''}/><span>Sincronizar ahora</span></button>
          {admin&&<button type="button" className={'icon-button notification-toggle'+(expiryAlerts.length?' has-alerts':'')} aria-label={expiryAlerts.length?'Notificaciones de vencimiento, '+expiryAlerts.length+' avisos':'Notificaciones de vencimiento'} title="Notificaciones de vencimiento" onClick={()=>navigate('notifications')}>
            <Bell size={19}/>{expiryAlerts.length>0&&<span className="notification-count" aria-hidden="true">{expiryAlerts.length>99?'99+':expiryAlerts.length}</span>}
          </button>}
          {themeControl}
        </div>
      </header>
      <div className="content">
        {view==='pos' ? <>
          <div className="page-heading"><div><h1>Punto de venta</h1><p>Busca productos y agrégalos al carrito.</p></div>
            <div className="sync-detail"><Clock3 size={15}/><span>{snapshot?'Última sincronización: '+stamp(snapshot.synced):'Sin sincronización inicial'}</span>{local.queue.length>0 && <strong>{local.queue.length} pendientes</strong>}</div>
          </div>
          <div className="pos-grid">
            <section className="catalog">
              <div className="section-heading"><h2>Catálogo de productos</h2><span>{filtered.length} productos</span></div>
              <div className="search-box"><Search size={20}/><input type="search" placeholder="Buscar productos..." aria-label="Buscar productos" ref={searchRef} value={search} onChange={e=>setSearch(e.target.value)}/><kbd>F2</kbd></div>
              <div className="chips" role="group" aria-label="Filtrar por categoría"><button className={!category?'chosen':''} aria-pressed={!category} onClick={()=>setCategory('')}>Todos</button>{categories.map(c=><button className={category===c.id?'chosen':''} aria-pressed={category===c.id} key={c.id} onClick={()=>setCategory(c.id)}>{c.name}</button>)}</div>
              <div className="products">{filtered.map(product=>{
                const stock=available(product,local.queue);
                const quantity=local.cart[product.id]??0;
                return <article key={product.id} className={'product-card'+(quantity?' in-cart':'')}>
                  <div className="product-visual"><ProductImage product={product}/><span className={'stock '+(stock===0?'out':stock<=5?'low':'')}>{stock?stock+' en stock':'Agotado'}</span>
                    {quantity>0&&<span className="product-selection"><ShoppingBag size={12}/> {quantity} en carrito</span>}
                  </div>
                  <div className="product-info"><h3>{product.name}</h3><p>{product.presentation}</p><div className="product-price"><strong>{money(product.price)}</strong><button className="add-button" disabled={stock<=quantity} aria-label={'Agregar '+product.name} onClick={()=>void cartQuantity(product,1)}><Plus size={20}/></button></div></div>
                </article>;
              })}</div>
              {!filtered.length && <div className="empty small"><Search size={28}/><strong>{snapshot?'Sin productos para mostrar':'Sincroniza la caja para cargar el catálogo'}</strong>{search&&<button className="link-button" onClick={()=>{setSearch('');setCategory('');}}>Limpiar búsqueda</button>}</div>}
            </section>
            <section className="cart-panel" ref={cartRef} tabIndex={-1} aria-label="Carrito">
              <div className="cart-heading"><span className="cart-icon"><ShoppingCart size={21}/></span><div><h2>Carrito</h2><p>{units} {units===1?'artículo':'artículos'}</p></div><button className="icon-button clear" title="Vaciar carrito" aria-label="Vaciar carrito" disabled={!units||submitting} onClick={()=>void mutate(current=>({...current,cart:{}}))}><Trash2 size={18}/></button></div>
              {cartItems}
              <div className="checkout"><div className="subtotal"><span>Subtotal</span><span>{money(total)}</span></div><div className="total"><strong>Total</strong><strong>{money(total)}</strong></div><button className="primary charge" disabled={!lines.length||submitting} onClick={()=>void checkout()}><ShoppingCart size={19}/>{submitting?'Registrando…':'Confirmar venta'}<ArrowRight size={18}/></button></div>
            </section>
          </div>
        </> : view==='inventory' && admin ? <Inventory products={products} categories={categories} local={local} profile={profile} initialSearch={inventorySearch} mutate={mutate} refresh={refresh} notify={setNote} online={online}/>
          : view==='notifications' && admin ? <ExpiryNotifications alerts={expiryAlerts} onProduct={product=>navigate('inventory',product.name+' '+product.presentation)}/>
          : view==='purchases' && admin ? <Operations products={products} profile={profile} online={online} mutate={mutate} refresh={refresh} notify={setNote}/>
          : view==='team' && admin ? <Team online={online} notify={setNote}/>
          : <Reports key={view} reports={view==='reports'} profile={profile} local={local} online={online} onTicket={setSelected} notify={setNote}/>}
        {view!=='pos'&&units>0&&<div className="cart-shortcut"><button type="button" className="primary" onClick={()=>{
          if (matchMedia('(max-width: 575px), (hover: none) and (pointer: coarse)').matches) goToCart();
          else setCartPreview(true);
        }}>
          <ShoppingCart size={20}/><span>Ver carrito · {units}</span><strong>{money(total)}</strong><ArrowRight size={17}/>
        </button></div>}
      </div>
    </main>
    {note && <div className="toast" role="status"><AlertCircle size={18}/>{note}<button className="icon-button" aria-label="Cerrar aviso" onClick={()=>setNote('')}><X size={16}/></button></div>}
    {cartPreview&&view!=='pos'&&<Modal title="Carrito" className="cart-preview-dialog" close={()=>setCartPreview(false)}>
      {cartItems}
      <div className="cart-preview-footer">
        <div className="total"><strong>Total · {units} {units===1?'artículo':'artículos'}</strong><strong>{money(total)}</strong></div>
        <button type="button" className="primary charge" onClick={goToCart}>
          Ir a punto de venta <ArrowRight size={17}/>
        </button>
      </div>
    </Modal>}
    {selected && <TicketDetail ticket={selected} admin={admin} online={online} close={()=>setSelected(null)} notify={setNote} mutate={mutate} refresh={refresh}/>}
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(console.error);
