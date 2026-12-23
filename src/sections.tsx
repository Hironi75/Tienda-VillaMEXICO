import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Archive, BarChart3, Bell, CalendarDays, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, CircleDollarSign, Edit3, ImagePlus, Minus, Package, Plus, ReceiptText, Search, TrendingUp, Truck, X } from 'lucide-react';
import { ProductImage } from './main';
import { available, change, client, dateShift, EXPIRY_NOTICE_DAYS, imageData, localDate, message, money, newId, pendingTicket, rangeFor, read, rpc, stamp, totalOf, zeroTotals } from './data';
import type { Category, Draft, ExpiryAlert, History, Local, Movement, Product, Profile, Ticket } from './data';
import { optimizeProductPhoto } from './product-photo';

type Mutate = (update: (local: Local)=>Local)=>Promise<void>;
type Actions = { notify: (value: string)=>void; online: boolean };
type Changes = Actions & { mutate: Mutate; refresh: ()=>Promise<void> };
const statuses = { confirmed:'Sincronizado',pending:'Pendiente',review:'Requiere revisión' };
const errorText = (error: unknown) => message(error);
const canWrite = (online: boolean) => online || !client;
const field = (form: FormData,key: string) => String(form.get(key) ?? '');
function Heading({title,description,children}: {title:string;description:string;children?:ReactNode}) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}
export function Modal({title,close,children,className}: {title:string;close:()=>void;children:ReactNode;className?:string}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(()=>{dialog.current?.showModal();},[]);
  return <dialog ref={dialog} className={className} aria-labelledby={id} onCancel={event=>{event.preventDefault();close();}}><section className="modal-content">
    <div className="modal-heading"><h2 id={id}>{title}</h2><button type="button" className="icon-button" aria-label="Cerrar ventana" onClick={close}><X size={21}/></button></div>{children}
  </section></dialog>;
}
type Choice = {id:string;name:string;detail?:string};
function Picker({name,label,placeholder='Selecciona una opción',choices,value,onChange,searchable=false}: {
  name?:string;label:string;placeholder?:string;choices:Choice[];value:string;onChange:(id:string)=>void;searchable?:boolean;
}) {
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState('');
  const trigger=useRef<HTMLButtonElement>(null);
  const labelId=useId();
  const valueId=useId();
  const selected=choices.find(choice=>choice.id===value);
  const normalize=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const shown=choices.filter(choice=>normalize(choice.name+' '+(choice.detail??'')).includes(normalize(query.trim())));
  function close() {
    setOpen(false);
    requestAnimationFrame(()=>trigger.current?.focus());
  }
  return <div className="picker-field">
    <span id={labelId}>{label}</span>
    {name&&<input type="hidden" name={name} value={selected?.id??''}/>}
    <button ref={trigger} type="button" className="picker-trigger" aria-labelledby={labelId+' '+valueId} aria-haspopup="dialog" aria-expanded={open}
      disabled={!choices.length} onClick={()=>{setQuery('');setOpen(true);}}>
      <span id={valueId}>{selected?.name??placeholder}</span><ChevronDown size={18}/>
    </button>
    {open&&<Modal title={'Seleccionar '+label.toLowerCase()} close={close} className="picker-dialog">
      {searchable&&<div className="search-box"><Search size={18}/><input type="search" aria-label={'Buscar '+label.toLowerCase()} placeholder={'Buscar '+label.toLowerCase()+'…'}
        value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.preventDefault();}}/></div>}
      <div className="picker-options">{shown.map(choice=><button type="button" key={choice.id} aria-pressed={choice.id===value} onClick={()=>{onChange(choice.id);close();}}>
        <span><strong>{choice.name}</strong>{choice.detail&&<small>{choice.detail}</small>}</span>{choice.id===value&&<Check size={19}/>}
      </button>)}</div>
      {!shown.length&&<p className="picker-empty" role="status">No hay coincidencias.</p>}
    </Modal>}
  </div>;
}
function ExpirationPicker({initialDate}: {initialDate:string}) {
  const [value,setValue]=useState(initialDate);
  const [month,setMonth]=useState((initialDate||localDate()).slice(0,7)+'-01');
  const [open,setOpen]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  const labelId=useId();
  const valueId=useId();
  const today=localDate();
  const first=new Date(month+'T00:00:00Z');
  const offset=(first.getUTCDay()+6)%7;
  const nextMonth=(delta:number)=>{
    const date=new Date(first);
    date.setUTCMonth(date.getUTCMonth()+delta);
    return date.toISOString().slice(0,10);
  };
  const daysInMonth=Number(dateShift(nextMonth(1),-1).slice(-2));
  const monthLabel=new Intl.DateTimeFormat('es-BO',{month:'long',year:'numeric',timeZone:'UTC'}).format(first);
  const accessibleDate=new Intl.DateTimeFormat('es-BO',{dateStyle:'full',timeZone:'UTC'});
  function close() {
    setOpen(false);
    requestAnimationFrame(()=>trigger.current?.focus());
  }
  function select(date:string) {setValue(date);close();}
  return <div className="picker-field">
    <span id={labelId}>Fecha de vencimiento (opcional)</span>
    <input type="hidden" name="expires_on" value={value}/>
    <button type="button" ref={trigger} className="picker-trigger" aria-labelledby={labelId+' '+valueId} aria-haspopup="dialog" aria-expanded={open}
      onClick={()=>{setMonth((value||today).slice(0,7)+'-01');setOpen(true);}}>
      <span id={valueId}>{value?value.split('-').reverse().join('/'):'Elige una fecha'}</span><CalendarDays size={18}/>
    </button>
    {open&&<Modal title="Seleccionar vencimiento" close={close} className="picker-dialog">
      <div className="calendar-header">
        <button type="button" className="icon-button" aria-label="Mes anterior" onClick={()=>setMonth(nextMonth(-1))}><ChevronLeft size={20}/></button>
        <strong aria-live="polite">{monthLabel}</strong>
        <button type="button" className="icon-button" aria-label="Mes siguiente" onClick={()=>setMonth(nextMonth(1))}><ChevronRight size={20}/></button>
      </div>
      <div className="calendar-grid">
        {['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(day=><span key={day} aria-hidden="true">{day}</span>)}
        {Array.from({length:offset},(_,index)=><span key={'blank-'+index} aria-hidden="true"/>)}
        {Array.from({length:daysInMonth},(_,index)=>{
          const day=index+1;
          const date=month.slice(0,8)+String(day).padStart(2,'0');
          return <button key={date} type="button" aria-label={accessibleDate.format(new Date(date+'T00:00:00Z'))}
            aria-pressed={date===value} aria-current={date===today?'date':undefined} onClick={()=>select(date)}>{day}</button>;
        })}
      </div>
      <div className="calendar-footer"><button type="button" className="secondary" onClick={()=>select('')}>Sin vencimiento</button></div>
    </Modal>}
  </div>;
}
function Form({save,children,disabled,label='Guardar'}: {save:(form:FormData)=>Promise<void>;children:ReactNode;disabled?:boolean;label?:string}) {
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy||disabled) return;
    const form=new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {await save(form);} catch(error) {setError(errorText(error));} finally {setBusy(false);}
  }
  return <form onSubmit={submit} className="form-stack">{children}{error&&<p role="alert" className="notice">{error}</p>}<button className="primary" disabled={disabled||busy}>{busy?'Guardando…':label}</button></form>;
}
function NoRows({text}: {text:string}) {
  return <div className="empty small"><Package size={27}/><strong>{text}</strong></div>;
}

async function recordStockMovement(mutate:Mutate, profile:Profile, id:string, quantity:number, cost:number|null, purchaseDate:string|null, reason:string|null) {
  if (!Number.isSafeInteger(quantity)||!quantity||(cost!==null&&quantity<0)||(cost===null&&!reason)) {
    throw Error('Revisa la cantidad y el motivo.');
  }
  if (client) {
    await rpc('stock_entry',{p_product:id,p_quantity:quantity,p_cost:cost,p_date:purchaseDate,p_reason:reason});
    return;
  }
  await mutate(current=>{
    if(!current.snapshot) return current;
    const product=current.snapshot.products.find(p=>p.id===id);
    if(!product||product.stock+quantity<0) throw Error('No hay existencias suficientes para el ajuste.');
    const nextCost=cost===null?product.cost_version:String(Math.round((Number(product.cost_version)*product.stock+cost*quantity)/(product.stock+quantity)*1e8)/1e8);
    const movement:Movement={id:newId(),product_id:id,kind:cost===null?'ajuste':'compra',quantity,unit_cost:cost??undefined,
      reason:reason??undefined,purchase_date:purchaseDate??undefined,operator:profile.id,created_at:new Date().toISOString()};
    return {...current,movements:[movement,...(current.movements??[])],snapshot:{...current.snapshot,
      products:current.snapshot.products.map(p=>p.id===id?{...p,stock:p.stock+quantity,cost_version:nextCost}:p)}};
  });
}

export function ExpiryNotifications({alerts,onProduct}: {alerts:ExpiryAlert[];onProduct:(product:Product)=>void}) {
  return <>
    <Heading title="Notificaciones" description={'Vencimientos de productos con existencias durante los próximos '+EXPIRY_NOTICE_DAYS+' días.'}/>
    <section className="surface" aria-label="Avisos de vencimiento">
      {!alerts.length?<div className="empty small"><Bell size={27}/><strong>No hay avisos de vencimiento.</strong></div>:
        <ul className="expiry-list">{alerts.map(({product,date,days,units})=><li key={product.id}>
          <div className="mini-product"><ProductImage product={product}/></div>
          <div className="expiry-product">
            <strong>{product.name}</strong>
            <small>{product.presentation} · {units} {units===1?'unidad':'unidades'}</small>
            <small>Vencimiento <time dateTime={date}>{date.split('-').reverse().join('/')}</time></small>
          </div>
          <span className={'status-tag '+(days<0?'review':'pending')}>
            {days<0?'Vencido':days===0?'Vence hoy':days===1?'Vence mañana':'Vence en '+days+' días'}
          </span>
          <button type="button" className="secondary" aria-label={'Ver '+product.name+' en inventario'} onClick={()=>onProduct(product)}>Ver en inventario</button>
        </li>)}</ul>}
    </section>
  </>;
}

export function Inventory({ products,categories,local,profile,initialSearch,mutate,refresh,notify,online }: Changes & {products:Product[];categories:Category[];local:Local;profile:Profile;initialSearch:string}) {
  const [search,setSearch]=useState(initialSearch);
  const [category,setCategory]=useState('');
  const [archived,setArchived]=useState(false);
  const [edit,setEdit]=useState<Product|'new'|null>(null);
  const [adjustment,setAdjustment]=useState<{productId:string;direction:1|-1}|null>(null);
  const [expandedProduct,setExpandedProduct]=useState<string|null>(null);
  const swipeStart=useRef<{x:number;y:number}|null>(null);
  const [productCategory,setProductCategory]=useState('');
  const [addCategory,setAddCategory]=useState(false);
  const [photoDraft,setPhotoDraft]=useState<{blob:Blob;preview:string}|null>(null);
  const [photoBusy,setPhotoBusy]=useState(false);
  const [photoError,setPhotoError]=useState('');
  const photoAttempt=useRef(0);
  useEffect(()=>()=>{
    if(photoDraft) URL.revokeObjectURL(photoDraft.preview);
  },[photoDraft]);
  useEffect(()=>()=>{photoAttempt.current++;},[]);
  const product=edit==='new'?undefined:edit??undefined;
  const stockProduct=products.find(p=>p.id===adjustment?.productId);
  const today=localDate();
  const rows=products.filter(p=>(archived||!p.archived)&&(!category||p.category_id===category)&&(p.name+' '+p.presentation).toLowerCase().includes(search.trim().toLowerCase()));
  function openProduct(next: Product|'new'|null) {
    photoAttempt.current++;
    setPhotoDraft(null);
    setPhotoBusy(false);
    setPhotoError('');
    setProductCategory(next&&next!=='new'?next.category_id:'');
    setEdit(next);
  }
  async function selectPhoto(input: HTMLInputElement) {
    const file=input.files?.[0];
    input.value='';
    if (!file) return;
    const attempt=++photoAttempt.current;
    setPhotoBusy(true);
    setPhotoError('');
    try {
      const blob=await optimizeProductPhoto(file);
      if (attempt===photoAttempt.current) setPhotoDraft({blob,preview:URL.createObjectURL(blob)});
    } catch(error) {
      if (attempt===photoAttempt.current) setPhotoError(errorText(error));
    } finally {
      if (attempt===photoAttempt.current) setPhotoBusy(false);
    }
  }
  async function saveProduct(form: FormData) {
    const categoryId=field(form,'category');
    if (!categories.some(c=>c.id===categoryId)) throw Error('Selecciona una categoría.');
    const initialStock=product?0:Number(field(form,'initial_stock'));
    if (!Number.isInteger(initialStock)||initialStock<0||initialStock>100000) throw Error('Indica una cantidad inicial válida.');
    const file=photoDraft?.blob;
    let photo=product?.photo??null, image=product?.image;
    if (file) {
      if (client) {
        photo=newId();
        const result=await client.storage.from('product-photos').upload(photo,file,{contentType:file.type});
        if (result.error) throw result.error;
      } else image=await imageData(file);
    }
    const payload={id:product?.id,name:field(form,'name').trim(),presentation:field(form,'presentation').trim(),
      category_id:categoryId,price:Number(form.get('price')),expires_on:field(form,'expires_on')||null,photo,archived:product?.archived??false};
    if (!payload.name||!payload.presentation) throw Error('Completa nombre y presentación.');
    if (client) {
      if (initialStock) await rpc('create_product_with_stock',{p:payload,p_quantity:initialStock});
      else await rpc('save_product',{p:payload});
    }
    else await mutate(current=>{
      if (!current.snapshot) return current;
      const currentProduct=current.snapshot.products.find(p=>p.id===payload.id);
      const updated: Product={...payload,id:payload.id??newId(), image,icon:currentProduct?.icon,stock:currentProduct?.stock??initialStock,cost_version:currentProduct?.cost_version??'0'};
      const movements:Movement[]=current.movements??[];
      const initialMovement:Movement={id:newId(),product_id:updated.id,kind:'ajuste',quantity:initialStock,reason:'Inventario inicial',operator:profile.id,created_at:new Date().toISOString()};
      return {...current,movements:initialStock?[initialMovement,...movements]:movements,snapshot:{...current.snapshot,products:product?current.snapshot.products.map(p=>p.id===product.id?updated:p):[...current.snapshot.products,updated]}};
    });
    openProduct(null);
    await refresh();
    notify(product?'Producto actualizado.':initialStock?'Producto creado con sus existencias iniciales.':'Producto creado.');
  }
  async function toggleArchive(p:Product) {
    try {
      if (client) await rpc('save_product',{p:{...p,archived:!p.archived}});
      else await mutate(current=>current.snapshot?{...current,snapshot:{...current.snapshot,products:current.snapshot.products.map(item=>item.id===p.id?{...item,archived:!p.archived}:item)}}:current);
      await refresh();
      notify(p.archived?'Producto reactivado.':'Producto archivado.');
    } catch(error){notify(errorText(error));}
  }
  return <>
    <Heading title="Inventario" description="Organiza los productos, categorías y existencias de tu tienda.">
      <div className="button-group"><button className="secondary" disabled={!canWrite(online)} onClick={()=>setAddCategory(true)}><Plus size={17}/> Nueva categoría</button>
        <button className="primary" disabled={!canWrite(online)} onClick={()=>openProduct('new')}><Plus size={18}/> Nuevo producto</button></div>
    </Heading>
    <section className="surface"><div className="table-toolbar inventory-toolbar"><div className="search-box"><Search size={18}/><input type="search" aria-label="Buscar en inventario" placeholder="Buscar productos..." value={search} onChange={e=>setSearch(e.target.value)}/></div>
      <Picker label="Categoría" choices={[{id:'',name:'Todas las categorías'},...categories]} value={category} onChange={setCategory}/>
      <label className="check-label"><input type="checkbox" checked={archived} onChange={e=>setArchived(e.target.checked)}/> Mostrar archivados</label>
    </div>
    <div className="table-scroll inventory-list"><table role="table" aria-label="Productos de inventario">
      <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Producto</th><th role="columnheader" scope="col">Categoría</th><th role="columnheader" scope="col">Precio de venta</th><th role="columnheader" scope="col">Existencias</th><th role="columnheader" scope="col">Acciones</th></tr></thead>
      <tbody role="rowgroup">{rows.map(p=>{
        const stock=available(p,local.queue);
        const expanded=expandedProduct===p.id;
        return <tr role="row" key={p.id} className={expanded?'inventory-expanded':undefined}
          onTouchStart={event=>{
            const touch=event.touches[0];
            swipeStart.current=event.touches.length===1&&touch?{x:touch.clientX,y:touch.clientY}:null;
          }}
          onTouchCancel={()=>{swipeStart.current=null;}}
          onTouchEnd={event=>{
            const start=swipeStart.current;
            swipeStart.current=null;
            const touch=event.changedTouches[0];
            if(!start||!touch)return;
            const delta=touch.clientX-start.x;
            if(Math.abs(delta)<48||Math.abs(delta)<Math.abs(touch.clientY-start.y)*1.5)return;
            if(delta<0)setExpandedProduct(p.id);
            else setExpandedProduct(current=>current===p.id?null:current);
          }}>
        <td role="cell" className="inventory-product"><div className="table-product"><div className="mini-product"><ProductImage product={p}/></div><div><strong>{p.name}</strong><small>{p.presentation}{p.archived?' · Archivado':''}</small>
          {p.expires_on&&<small className={p.expires_on<today?'product-expiry danger':'product-expiry'}>
            {p.expires_on<today?'Venció el ':'Vence el '}<time dateTime={p.expires_on}>{p.expires_on.split('-').reverse().join('/')}</time>
          </small>}
        </div></div>
          <button type="button" className="inventory-disclosure" aria-label={'Acciones de '+p.name} aria-expanded={expanded} aria-controls={'acciones-'+p.id+' unidades-'+p.id}
            onClick={()=>setExpandedProduct(current=>current===p.id?null:p.id)}><ChevronDown size={18} aria-hidden="true"/></button>
        </td>
        <td role="cell"><span className="inventory-field-label" aria-hidden="true">Categoría</span>{categories.find(c=>c.id===p.category_id)?.name}</td>
        <td role="cell"><span className="inventory-field-label" aria-hidden="true">Precio</span>{money(p.price)}</td>
        <td role="cell" className="inventory-stock"><div className="stock-controls">
          <div><span className="inventory-field-label" aria-hidden="true">Existencias</span><strong>{stock}</strong> {stock===1?'unidad':'unidades'}</div>
          <div className="stock-buttons" id={'unidades-'+p.id}>
            <button className="icon-button" title="Quitar unidades" aria-label={'Quitar unidades de '+p.name} disabled={!canWrite(online)||stock===0} onClick={()=>setAdjustment({productId:p.id,direction:-1})}><Minus size={17}/></button>
            <button className="icon-button" title="Agregar unidades" aria-label={'Agregar unidades de '+p.name} disabled={!canWrite(online)} onClick={()=>setAdjustment({productId:p.id,direction:1})}><Plus size={17}/></button>
          </div>
        </div></td>
        <td role="cell" className="inventory-actions" id={'acciones-'+p.id}><div className="inventory-actions-inner"><div className="button-group">
          <button className="icon-button" title="Editar" aria-label={'Editar '+p.name} disabled={!canWrite(online)} onClick={()=>openProduct(p)}><Edit3 size={17}/><span>Editar</span></button>
          <button className="icon-button" title={p.archived?'Reactivar':'Archivar'} aria-label={(p.archived?'Reactivar ':'Archivar ')+p.name} disabled={!canWrite(online)} onClick={()=>void toggleArchive(p)}><Archive size={17}/><span>{p.archived?'Reactivar':'Archivar'}</span></button>
        </div></div></td>
      </tr>;})}</tbody>
    </table></div>{!rows.length&&<NoRows text="No hay productos para mostrar."/>}</section>
    {adjustment&&stockProduct&&<Modal title={adjustment.direction===1?'Agregar unidades':'Quitar unidades'} close={()=>setAdjustment(null)}>
      <Form disabled={!canWrite(online)} label="Guardar ajuste" save={async form=>{
        const units=Number(form.get('quantity'));
        if (!Number.isInteger(units)||units<1||units>100000) throw Error('Indica una cantidad válida.');
        if (adjustment.direction===-1&&units>available(stockProduct,local.queue)) throw Error('No hay suficientes unidades disponibles.');
        await recordStockMovement(mutate,profile,stockProduct.id,adjustment.direction*units,null,null,field(form,'reason').trim());
        setAdjustment(null);await refresh();notify('Existencias actualizadas.');
      }}>
        <p>{stockProduct.name} · {stockProduct.presentation}</p>
        <p className="muted">{available(stockProduct,local.queue)} unidades disponibles</p>
        <label>Cantidad<input name="quantity" type="number" min="1" max={adjustment.direction===-1?Math.min(100000,available(stockProduct,local.queue)):100000} step="1" defaultValue="1" required/></label>
        <label>Motivo del ajuste<textarea name="reason" rows={2} required/></label>
      </Form>
    </Modal>}
    {addCategory&&<Modal title="Nueva categoría" close={()=>setAddCategory(false)}><Form disabled={!canWrite(online)} save={async form=>{
      const name=field(form,'name').trim();
      if (!name) throw Error('Escribe el nombre de la categoría.');
      let id:string;
      if (client) {const {data,error}=await client.from('categories').insert({name}).select('id').single();if(error)throw error;id=data.id;}
      else {
        if(categories.some(c=>c.name.toLowerCase()===name.toLowerCase())) throw Error('La categoría ya existe.');
        id=newId();
        await mutate(current=>current.snapshot?{...current,snapshot:{...current.snapshot,categories:[...current.snapshot.categories,{id,name}]}}:current);
      }
      if(edit) setProductCategory(id);
      setAddCategory(false);await refresh();notify('Categoría creada.');
    }}><label>Nombre<input name="name" required maxLength={80}/></label></Form></Modal>}
    {edit&&<Modal title={product?'Editar producto':'Nuevo producto'} close={()=>openProduct(null)}><Form save={saveProduct} disabled={!canWrite(online)||!categories.length||photoBusy}>
      <label>Nombre<input name="name" defaultValue={product?.name} required maxLength={120}/></label>
      <label>Presentación o tamaño<input name="presentation" defaultValue={product?.presentation} required maxLength={80} placeholder="Botella · 500 ml"/></label>
      <div className="form-row product-form-row"><div>
        <Picker name="category" label="Categoría" placeholder={categories.length?'Elige una categoría':'Sin categorías'} choices={categories} value={productCategory} onChange={setProductCategory}/>
        <button type="button" className="link-button" disabled={!canWrite(online)} onClick={()=>setAddCategory(true)}><Plus size={14}/> Nueva categoría</button>
      </div><label>Precio de venta (Bs.)<input name="price" type="number" min=".01" max="9999999999.99" step=".01" defaultValue={product?.price} required/></label></div>
      {!product&&<label>Unidades iniciales<input name="initial_stock" type="number" min="0" max="100000" step="1" defaultValue="0" inputMode="numeric"/></label>}
      <ExpirationPicker initialDate={product?.expires_on??''}/>
      <fieldset className="photo-field"><legend>Foto (opcional)</legend>
        <div className="photo-preview">
          <span className="photo-thumbnail">
            {photoDraft||product?.image
              ? <img src={photoDraft?.preview??product?.image} width={64} height={64} alt="Vista previa de la foto del producto"/>
              : <ImagePlus size={23} aria-hidden="true"/>}
          </span>
          <div><strong>Vista previa</strong>
            {photoDraft&&<small>{new Intl.NumberFormat('es-BO',{maximumFractionDigits:1}).format(photoDraft.blob.size/1024)} KB</small>}
            {!photoDraft&&<small>{product?.image?'Foto actual':'Sin foto seleccionada'}</small>}
          </div>
          {photoDraft&&<button type="button" className="icon-button" aria-label="Quitar foto seleccionada" disabled={photoBusy} onClick={()=>{setPhotoDraft(null);setPhotoError('');}}><X size={18}/></button>}
        </div>
        <div className="photo-actions">
          <label className="secondary photo-action"><ImagePlus size={17}/> Elegir foto<input type="file" accept="image/*" onChange={e=>void selectPhoto(e.currentTarget)}/></label>
          <label className="secondary photo-action"><Camera size={17}/> Tomar foto<input type="file" accept="image/*" capture="environment" onChange={e=>void selectPhoto(e.currentTarget)}/></label>
        </div>
        {photoBusy&&<small className="muted" role="status">Optimizando foto…</small>}
        {photoError&&<p className="notice" role="alert">{photoError}</p>}
      </fieldset>
    </Form></Modal>}
  </>;
}

export function Operations({products,profile,online,mutate,refresh,notify}:Changes & {products:Product[];profile:Profile}) {
  const [purchaseOpen,setPurchaseOpen]=useState(false);
  const [productId,setProductId]=useState('');
  const [filter,setFilter]=useState('');
  const [rows,setRows]=useState<Movement[]>([]);
  const [profiles,setProfiles]=useState<Profile[]>([]);
  const [limit,setLimit]=useState(100);
  const [more,setMore]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let live=true;
    async function load() {
      try {
        if (!client) {
          const data=await read<Local>(profile.id);
          if(live){const all=(data?.movements??[]).filter(row=>!filter||row.product_id===filter);setRows(all.slice(0,limit));setMore(all.length>limit);}
          return;
        }
        if (!online) return;
        const query=client.from('movements').select('*').order('created_at',{ascending:false}).order('id').range(0,limit);
        const [result, users]=await Promise.all([filter?query.eq('product_id',filter):query,client.from('profiles').select('*')]);
        if(result.error)throw result.error;
        if(users.error)throw users.error;
        if(live){setRows(result.data.slice(0,limit));setMore(result.data.length>limit);setProfiles(users.data);}
      } catch(error){if(live)notify(errorText(error));}
    }
    void load();return()=>{live=false;};
  },[online,profile.id,revision,limit,filter,notify]);
  return <>
    <Heading title="Compras y movimientos" description="Registra reposiciones y consulta el historial de inventario.">
      <button className="primary" disabled={!canWrite(online)||!products.length} onClick={()=>{setProductId('');setPurchaseOpen(true);}}><Truck size={18}/> Registrar compra</button>
    </Heading>
    <section className="surface"><div className="table-toolbar"><h2>Movimientos de inventario</h2>
      <Picker label="Producto" searchable value={filter} onChange={id=>{setLimit(100);setFilter(id);}}
        choices={[{id:'',name:'Todos los productos'},...products.map(p=>({id:p.id,name:p.name,detail:p.presentation}))]}/>
    </div>
      <div className="table-scroll"><table><thead><tr><th>Producto</th><th>Movimiento</th><th>Cantidad</th><th>Costo unitario</th><th>Fecha de compra</th><th>Registro</th><th>Usuario</th><th>Motivo</th></tr></thead><tbody>
      {rows.map(row=><tr key={row.id}><td>{products.find(p=>p.id===row.product_id)?.name??row.product_id}</td><td className="capitalize">{row.kind}</td><td>{row.quantity>0?'+':''}{row.quantity}</td><td>{row.unit_cost==null?'—':money(row.unit_cost)}</td><td>{row.purchase_date??'—'}</td><td>{stamp(row.created_at)}</td><td>{profiles.find(p=>p.id===row.operator)?.name??(row.operator===profile.id?profile.name:row.operator??'—')}</td><td>{row.reason??'—'}</td></tr>)}
      </tbody></table></div>{!rows.length&&<NoRows text="Todavía no hay movimientos para mostrar."/>}{more&&<button className="secondary load-more" onClick={()=>setLimit(limit+100)}>Mostrar más</button>}
    </section>
    {purchaseOpen&&<Modal title="Registrar compra" close={()=>setPurchaseOpen(false)}><Form disabled={!canWrite(online)} save={async form=>{
      const id=field(form,'product');
      if (!products.some(p=>p.id===id)) throw Error('Selecciona un producto.');
      const quantity=Number(form.get('quantity'));
      const cost=Number(form.get('cost'));
      const purchaseDate=field(form,'date');
      await recordStockMovement(mutate,profile,id,quantity,cost,purchaseDate,null);
      setPurchaseOpen(false);await refresh();setRevision(n=>n+1);notify('Compra registrada.');
    }}>
      <Picker name="product" label="Producto" placeholder="Elige un producto" searchable value={productId} onChange={setProductId}
        choices={products.map(p=>({id:p.id,name:p.name,detail:p.presentation+' · '+p.stock+' unidades'}))}/>
      <label>Cantidad comprada<input name="quantity" type="number" min="1" max="100000" step="1" required/></label>
      <div className="form-row"><label>Costo unitario (Bs.)<input name="cost" type="number" min="0" max="9999999999.99" step=".01" required/></label><label>Fecha de compra<input type="date" name="date" defaultValue={localDate()} required/></label></div>
    </Form></Modal>}
  </>;
}

const periods: Choice[] = [
  {id:'today',name:'Hoy'}, {id:'2',name:'Últimos 2 días'}, {id:'week',name:'Esta semana'},
  {id:'month',name:'Este mes'}, {id:'12',name:'Últimos 12 meses'},
  {id:'year',name:'Año calendario'}, {id:'custom',name:'Rango personalizado'},
];

export function Reports({reports,profile,local,online,onTicket,notify}:Actions & {reports:boolean;profile:Profile;local:Local;onTicket:(ticket:Ticket)=>void}) {
  const [preset,setPreset]=useState('today');
  const [year,setYear]=useState(Number(localDate().slice(0,4)));
  const [dates,setDates]=useState([localDate(),localDate()]);
  const [status,setStatus]=useState('');
  const [revision,setRevision]=useState(0);
  const [history,setHistory]=useState<History>({tickets:[],totals:zeroTotals});
  const [loading,setLoading]=useState(false);
  const [more,setMore]=useState(false);
  const [ledgerKey,setLedgerKey]=useState('');
  const [from,to]=preset==='custom'?dates:preset==='all'?['0001-01-01','9999-12-30']:rangeFor(preset,year);
  const filterKey=[from,to,profile.id].join('|');
  const valid=Boolean(from&&to&&from<=to&&(preset!=='year'||(Number.isInteger(year)&&year>=1900&&year<=2200)));
  const admin=profile.role==='admin';
  const inRange=(ticket:Ticket)=>{const day=localDate(ticket.sold_at);return valid&&day>=from&&day<=to;};
  const pending=local.queue.map(sale=>pendingTicket(sale,profile.name)).filter(inRange);
  function summarize(tickets: Ticket[]): History {
    const confirmed=tickets.filter(ticket=>ticket.status==='confirmed');
    const total=confirmed.reduce((sum,ticket)=>sum+Math.round(ticket.total*100),0)/100;
    const cost=confirmed.reduce((sum,ticket)=>sum+Math.round((ticket.cost_total??0)*100),0)/100;
    const grouped = new Map<string,{count:number;total:number;cost:number}>();
    for (const ticket of confirmed) {
      const date=localDate(ticket.sold_at);
      const group=grouped.get(date)??{count:0,total:0,cost:0};
      group.count++;
      group.total+=Math.round(ticket.total*100);
      group.cost+=Math.round((ticket.cost_total??0)*100);
      grouped.set(date,group);
    }
    const days=[...grouped].sort(([a],[b])=>b.localeCompare(a)).map(([day,group])=>({
      day,count:group.count,total:group.total/100,cost:group.cost/100,profit:(group.total-group.cost)/100,
    }));
    return {tickets,days,totals:{count:confirmed.length,total,cost,profit:(Math.round(total*100)-Math.round(cost*100))/100,review:tickets.filter(t=>t.status==='review').reduce((sum,ticket)=>sum+Math.round(ticket.total*100),0)/100}};
  }
  useEffect(()=>{
    let live=true;
    if (!valid||!client) return;
    setHistory({tickets:[],totals:zeroTotals});setMore(false);setLedgerKey('');
    if (!online) return;
    setLoading(true);
    rpc<History>('sales_history',{p_from:from,p_to:to}).then(result=>{
      if(live){setHistory(result);setMore(result.tickets.length===100);setLedgerKey(filterKey);}
    }).catch(error=>{if(live)notify(errorText(error));}).finally(()=>{if(live)setLoading(false);});
    return()=>{live=false;};
  },[from,to,online,revision,local.snapshot?.synced,notify,valid,filterKey]);
  useEffect(()=>{
    if(!client||!online)return;
    const reload=()=>setRevision(value=>value+1);
    window.addEventListener('pos-ticket-updated',reload);
    return()=>window.removeEventListener('pos-ticket-updated',reload);
  },[online]);
  async function loadMore() {
    if(loading)return;
    const cursor=history.tickets.at(-1);
    if(!cursor)return;
    setLoading(true);
    try {
      const data=await rpc<History>('sales_history',{p_from:from,p_to:to,p_before:cursor.sold_at,p_before_id:cursor.id});
      setHistory(current=>({...data,tickets:[...current.tickets,...data.tickets]}));setMore(data.tickets.length===100);
    } catch(error){notify(errorText(error));} finally{setLoading(false);}
  }
  const current=!client?summarize(local.tickets.filter(inRange)):online&&ledgerKey===filterKey?history:{tickets:[],totals:zeroTotals};
  const tickets=[...pending,...current.tickets,...(client&&!online?local.tickets.filter(inRange):[])].filter(t=>!status||t.status===status).sort((a,b)=>b.sold_at.localeCompare(a.sold_at));
  return <>
    <Heading title={reports?'Reportes':'Historial de ventas'} description={reports?'Consulta los ingresos, costos y ganancia bruta de tu tienda.':'Consulta el estado y el detalle de los tickets.'}/>
    <section className="surface report-filters">
    <Picker label="Período" value={preset} onChange={setPreset} choices={reports?periods:[{id:'all',name:'Todas las fechas'},...periods]}/>
    {preset==='year'&&<label>Año<input type="number" min="1900" max="2200" value={year} onChange={e=>setYear(Number(e.target.value))}/></label>}
    {preset==='custom'&&<><label>Desde<input type="date" value={dates[0]} onChange={e=>setDates([e.target.value,dates[1]])}/></label><label>Hasta<input type="date" value={dates[1]} onChange={e=>setDates([dates[0],e.target.value])}/></label></>}
    <Picker label="Estado" value={status} onChange={setStatus} choices={[
      {id:'',name:'Todos los estados'},...Object.entries(statuses).map(([id,name])=>({id,name})),
    ]}/>
    {!valid&&<p className="notice">Selecciona un rango de fechas válido.</p>}</section>
    {client&&!online&&<p className="notice">Conéctate para consultar los totales y el historial completo del servidor.</p>}
    {reports&&admin&&<><div className="metrics">{[
      {label:'Total vendido',value:current.totals.total,icon:CircleDollarSign},
      {label:'Costo de productos vendidos',value:current.totals.cost,icon:Package},
      {label:'Ganancia bruta',value:current.totals.profit,icon:TrendingUp},
    ].map(({label,value,icon:Icon})=><article className="surface metric" key={label}><span><Icon size={20}/></span><p>{label}</p><strong>{valid&&(!client||(online&&ledgerKey===filterKey))&&value!=null?money(value):'—'}</strong></article>)}</div>
    <div className="report-summary"><BarChart3 size={17}/> {current.totals.count} ventas confirmadas <span>·</span> Pendiente en esta caja {money(pending.reduce((sum,ticket)=>sum+Math.round(ticket.total*100),0)/100)} <span>·</span> En revisión {money(current.totals.review)}</div>
    {Boolean(current.days?.length)&&<details className="surface daily-report"><summary>Desglose por fecha de venta</summary><div className="table-scroll"><table>
      <thead><tr><th>Fecha</th><th>Ventas</th><th>Total vendido</th><th>Costo</th><th>Ganancia bruta</th></tr></thead>
      <tbody>{current.days?.map(day=><tr key={day.day}><td>{day.day}</td><td>{day.count}</td><td>{money(day.total)}</td><td>{money(day.cost)}</td><td>{money(day.profit)}</td></tr>)}</tbody>
    </table></div></details>}</>}
    <section className="surface"><div className="table-toolbar"><h2>Tickets</h2><span className="muted">{from} a {to}</span></div>
      <div className="table-scroll"><table><thead><tr><th>Ticket</th><th>Fecha de venta</th><th>Cajero</th><th>Estado</th><th>Total</th><th></th></tr></thead><tbody>{tickets.map(ticket=><tr key={ticket.id}>
        <td><strong>#{ticket.id.slice(0,8).toUpperCase()}</strong></td><td>{stamp(ticket.sold_at)}</td><td>{ticket.cashier_name}</td><td><span className={'status-tag '+ticket.status}>{statuses[ticket.status]}</span>{admin&&ticket.needs_cost_review&&<small>Revisar costo</small>}</td><td>{money(ticket.total)}</td><td><button className="link-button" onClick={()=>onTicket(ticket)}>Ver ticket</button></td>
      </tr>)}</tbody></table></div>{!tickets.length&&<NoRows text={loading?'Cargando tickets…':'No hay tickets en este período.'}/>}
      {more&&online&&<button className="secondary load-more" disabled={loading} onClick={()=>void loadMore()}>Mostrar más</button>}
    </section>
  </>;
}

export function TicketDetail({ticket:original,admin,online,close,notify,mutate,refresh}:Changes & {ticket:Ticket;admin:boolean;close:()=>void}) {
  const [ticket,setTicket]=useState(original);
  const [costProduct,setCostProduct]=useState('');
  useEffect(()=>{setTicket(original);},[original]);
  const [busy,setBusy]=useState(false);
  const actionable=admin&&online&&ticket.status!=='pending';
  async function reload() {
    if(!client)return;
    const date=localDate(ticket.sold_at);
    const result=await rpc<Ticket>('ticket_detail',{p_id:ticket.id});
    if(result&&localDate(result.sold_at)===date)setTicket(result);
    window.dispatchEvent(new Event('pos-ticket-updated'));
  }
  async function resolve() {
    setBusy(true);
    try {
      if(client) {
        const status=await rpc<string>('resolve_sale',{p_id:ticket.id});await reload();
        notify(status==='confirmed'?'Venta incorporada al inventario.':'Todavía faltan existencias para esta venta.');
      } else {
        await mutate(current=>{
          if(!current.snapshot)return current;
          const products=current.snapshot.products.map(p=>({...p}));
          const issues=ticket.lines.flatMap(line=>{
            const stock=products.find(p=>p.id===line.product_id)?.stock??0;
            return stock<line.quantity?[{product:line.name,requested:line.quantity,available:stock}]:[];
          });
          if(issues.length)throw Error('Todavía faltan existencias para esta venta.');
          for(const line of ticket.lines) products.find(p=>p.id===line.product_id)!.stock-=line.quantity;
          const movements: Movement[] = ticket.lines.map(line=>({id:newId(),product_id:line.product_id,
            kind:'venta',quantity:-line.quantity,unit_cost:line.unit_cost,operator:'demo',created_at:new Date().toISOString()}));
          return {...current,snapshot:{...current.snapshot,products},movements:[...movements,...(current.movements??[])],
            tickets:current.tickets.map(t=>t.id===ticket.id?{...t,status:'confirmed',issues:[]}:t)};
        });
        setTicket({...ticket,status:'confirmed',issues:[]});notify('Venta incorporada al inventario.');
      }
      await refresh();
    }catch(error){notify(errorText(error));}finally{setBusy(false);}
  }
  return <Modal title={'Ticket #'+ticket.id.slice(0,8).toUpperCase()} close={close}>
    <div className="ticket-meta"><span className={'status-tag '+ticket.status}>{statuses[ticket.status]}</span><span>{stamp(ticket.sold_at)} · {ticket.cashier_name}</span>{ticket.received_at&&<small>Recibido {stamp(ticket.received_at)}</small>}</div>
    <div className="table-scroll"><table><thead><tr><th>Producto</th><th>Cant.</th><th>Precio</th>{admin&&ticket.cost_total!=null&&<th>Costo unit.</th>}<th>Subtotal</th></tr></thead>
      <tbody>{ticket.lines.map(line=><tr key={line.product_id}><td><strong>{line.name}</strong><small>{line.presentation}</small></td><td>{line.quantity}</td><td>{money(line.price)}</td>{admin&&ticket.cost_total!=null&&<td>{line.unit_cost==null?'—':money(line.unit_cost)}</td>}<td>{money(totalOf([line]))}</td></tr>)}</tbody>
    </table></div><div className="ticket-total"><strong>Total</strong><strong>{money(ticket.total)}</strong></div>
    {admin&&ticket.cost_total!=null&&<p className="muted">Costo {money(ticket.cost_total)} · Ganancia bruta {money((Math.round(ticket.total*100)-Math.round(ticket.cost_total*100))/100)}</p>}
    {ticket.revoked&&ticket.status==='review'&&<p className="notice">Ticket de una cuenta cuyo acceso requiere revisión.</p>}
    {ticket.issues?.map(issue=><p className="notice" key={issue.product}>{issue.product} · Solicitado {issue.requested} · Disponible {issue.available}</p>)}
    {actionable&&ticket.status==='review'&&<p><button className="primary" disabled={busy} onClick={()=>void resolve()}>Validar e incorporar venta</button></p>}
    {actionable&&ticket.needs_cost_review&&client&&<div className="cost-review"><h3>Revisión de costo</h3><p className="muted">El costo cambió desde la sincronización del catálogo.</p>
      <Form label="Registrar revisión" save={async form=>{
        const reason=field(form,'reason');
        const product=field(form,'product');
        if(product) {
          if(!field(form,'cost'))throw Error('Indica el costo corregido.');
          await rpc('correct_cost',{p_id:ticket.id,p_product:product,p_cost:Number(form.get('cost')),p_reason:reason});
        } else await rpc('review_cost',{p_id:ticket.id,p_reason:reason});
        await reload();notify('Revisión registrada.');
      }}>
      <Picker name="product" label="Artículo" value={costProduct} onChange={setCostProduct} choices={[
        {id:'',name:'Conservar los costos aplicados y cerrar revisión'},
        ...ticket.lines.map(line=>({id:line.product_id,name:'Corregir · '+line.name,detail:line.presentation})),
      ]}/>
      <div className="form-row"><label>Costo corregido (Bs.)<input name="cost" type="number" min="0" step=".00000001"/></label><label>Motivo<input name="reason" required/></label></div>
      </Form></div>}
  </Modal>;
}

export function Team({online,notify}:Actions) {
  const [rows,setRows]=useState<Profile[]>([]);
  const [recovery,setRecovery]=useState<{owner:string;name:string;sale:Draft}[]>([]);
  const [createCashier,setCreateCashier]=useState(false);
  const [passwordCashier,setPasswordCashier]=useState<Profile|null>(null);
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    if(!client||!online)return;
    let live=true;
    const backend=client;
    async function load() {
      try {
        const result=await backend.from('profiles').select('*').order('name');
        if(result.error)throw result.error;
        const owners=await read<string[]>('owners')??[];
        const recovered=(await Promise.all(owners.map(async owner=>{
          const account=result.data.find(p=>p.id===owner);
          if(!account||account.active)return [];
          const data=await read<Local>(owner);
          return (data?.queue??[]).map(sale=>({owner,name:account.name,sale}));
        }))).flat();
        if(live){setRows(result.data);setRecovery(recovered);}
      } catch(error){if(live)notify(errorText(error));}
    }
    void load();return()=>{live=false;};
  },[online,revision,notify]);
  async function disable(id: string) {
    setBusy(true);
    try {await rpc('disable_cashier',{p_id:id});setRevision(n=>n+1);notify('Cuenta desactivada.');}
    catch(error){notify(errorText(error));}finally{setBusy(false);}
  }
  async function manageCashier(body: Record<string,string>) {
    const { error } = await client!.functions.invoke('invite',{body});
    if (error) {
      const response=error.context;
      const details=response instanceof Response?await response.json().catch(()=>null):null;
      throw Error(details?.error??error.message);
    }
  }
  async function recover(item: {owner:string;sale:Draft}) {
    setBusy(true);
    try {
      await rpc('submit_sale',{p:item.sale,p_review:true});
      await change(item.owner,current=>({...current,queue:current.queue.filter(sale=>sale.id!==item.sale.id)}));
      setRevision(n=>n+1);
      notify('El ticket está disponible en el historial para revisión.');
    }catch(error){notify(errorText(error));}finally{setBusy(false);}
  }
  return <>
    <Heading title="Usuarios" description="Crea cuentas de cajero y administra el acceso a la tienda."><button className="primary" disabled={!client||!online} onClick={()=>setCreateCashier(true)}><Plus size={18}/> Crear cajero</button></Heading>
    {!client&&<p className="notice">Conecta Supabase para crear y administrar cuentas reales.</p>}
    <section className="surface"><div className="table-scroll"><table><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
      {rows.map(p=><tr key={p.id}><td><strong>{p.name}</strong></td><td>{p.email}</td><td>{p.role==='admin'?'Administrador':'Cajero'}</td><td><span className={'status-tag '+(p.active?'confirmed':'review')}>{p.active?'Activo':'Desactivado'}</span></td><td>{p.active&&p.role==='cashier'&&<div className="button-group"><button className="link-button" disabled={busy||!online} onClick={()=>setPasswordCashier(p)}>Cambiar contraseña</button><button className="link-button danger" disabled={busy||!online} onClick={()=>void disable(p.id)}>Desactivar</button></div>}</td></tr>)}
    </tbody></table></div>{!rows.length&&<NoRows text="No hay cuentas para mostrar."/>}</section>
    {recovery.length>0&&<section className="surface recovery"><div className="table-toolbar"><h2>Ventas locales de cuentas desactivadas</h2></div>
      {recovery.map(item=><div className="table-toolbar" key={item.sale.id}><span><ReceiptText size={17}/> {item.name} · {stamp(item.sale.sold_at)} · {money(totalOf(item.sale.lines))}</span><button className="secondary" disabled={busy||!online} onClick={()=>void recover(item)}>Enviar a revisión</button></div>)}</section>}
    {createCashier&&<Modal title="Crear cajero" close={()=>setCreateCashier(false)}><Form label="Crear cuenta" disabled={!online} save={async form=>{
      await manageCashier({email:field(form,'email'),name:field(form,'name'),password:field(form,'password')});
      setCreateCashier(false);setRevision(n=>n+1);notify('Cuenta creada. El cajero ya puede iniciar sesión.');
    }}><label>Nombre<input name="name" required/></label><label>Correo electrónico<input name="email" type="email" required/></label><label>Contraseña inicial<input name="password" type="password" autoComplete="new-password" minLength={8} required/></label></Form></Modal>}
    {passwordCashier&&<Modal title="Cambiar contraseña" close={()=>setPasswordCashier(null)}><Form label="Guardar contraseña" disabled={!online} save={async form=>{
      const password=field(form,'password');
      if (password!==field(form,'confirm')) throw Error('Las contraseñas deben coincidir.');
      await manageCashier({action:'reset-password',userId:passwordCashier.id,password});
      setPasswordCashier(null);notify('Contraseña del cajero actualizada.');
    }}>
      <p>{passwordCashier.name} · {passwordCashier.email}</p>
      <label>Nueva contraseña<input name="password" type="password" autoComplete="new-password" minLength={8} required/></label>
      <label>Confirma la contraseña<input name="confirm" type="password" autoComplete="new-password" minLength={8} required/></label>
    </Form></Modal>}
  </>;
}
