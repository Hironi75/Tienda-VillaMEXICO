import { createClient } from '@supabase/supabase-js';
import { openDB } from 'idb';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const client = url && key ? createClient(url, key) : null;
export const configError = Boolean(url) !== Boolean(key);
export type Profile = { id: string; name: string; email: string; role: 'admin' | 'cashier'; active: boolean };
export type Category = { id: string; name: string };
export type Product = { id: string; name: string; category_id: string; presentation: string; price: number; stock: number; cost_version: string; expires_on?: string | null; photo?: string | null; image?: string; archived?: boolean; icon?: string };
export type Line = Pick<Product, 'name' | 'presentation' | 'price' | 'cost_version'> & { product_id: string; quantity: number; unit_cost?: number };
export type Draft = { id: string; sold_at: string; lease: string; device: string; lines: Line[] };
export type Ticket = { id: string; cashier_name: string; sold_at: string; received_at?: string; status: 'pending' | 'confirmed' | 'review'; needs_cost_review?: boolean; revoked?: boolean; total: number; cost_total?: number; lines: Line[]; issues?: {product: string; requested: number; available: number}[] };
export type Lease = { id: string; device: string; owner: string; expires_at: string };
export type Snapshot = { profile: Profile; lease: Lease; categories: Category[]; products: Product[]; synced: string };
export type Local = { snapshot?: Snapshot; cart: Record<string, number>; queue: Draft[]; tickets: Ticket[]; movements?: Movement[] };
export type Movement = { id: string; product_id: string; kind: string; quantity: number; unit_cost?: number; reason?: string; purchase_date?: string; created_at: string; operator?: string };
export type Totals = { count: number; total: number; cost: number | null; profit: number | null; review: number };
export type History = { tickets: Ticket[]; totals: Totals; days?: {day:string;count:number;total:number;cost:number;profit:number}[] };
export const zeroTotals: Totals = { count: 0, total: 0, cost: 0, profit: 0, review: 0 };
export const demoProfile: Profile = { id: 'demo', role: 'admin', name: 'María García', email: 'maria@mitienda.bo', active: true };
export const emptyLocal = (): Local => ({ cart: {}, queue: [], tickets: [] });
const db = () => openDB('punto-venta-v1', 1, { upgrade(database) { database.createObjectStore('local'); } });
export async function read<T>(id: string): Promise<T | undefined> { return (await db()).get('local', id); }
export async function write<T>(id: string, value: T) { await (await db()).put('local', value, id); }
export async function change(id: string, update: (local: Local) => Local) {
  const transaction = (await db()).transaction('local', 'readwrite');
  const current = await transaction.store.get(id) ?? emptyLocal();
  const next = update(current);
  await transaction.store.put(next, id);
  await transaction.done;
  return next;
}
export async function deviceId() {
  const tx = (await db()).transaction('local', 'readwrite');
  const id = await tx.store.get('device') ?? newId();
  await tx.store.put(id, 'device');
  await tx.done;
  return id as string;
}
export async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!client) throw Error('Configura Supabase para continuar.');
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return data as T;
}
export function message(error: unknown) {
  return typeof error === 'object' && error && 'message' in error ? String(error.message) : String(error);
}
export function newId() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // randomUUID needs a secure context. getRandomValues also works on local HTTP.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
export const money = (value: number) => 'Bs. ' + new Intl.NumberFormat('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
export const lineCents = (line: Pick<Line, 'price' | 'quantity'>) => Math.round(Number(line.price)*100) * line.quantity;
export const totalOf = (lines: Line[]) => lines.reduce((sum, line) => sum + lineCents(line), 0)/100;
export const localDate = (date: Date | string = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(date));
export const stamp = (date: string) => new Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', dateStyle: 'short', timeStyle: 'short' }).format(new Date(date));
export function dateShift(day: string, amount: number) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0,10);
}
export function rangeFor(preset: string, year: number) {
  const to = localDate();
  const day = new Date(to + 'T12:00:00Z');
  switch (preset) {
    case '2': return [dateShift(to, -1), to];
    case 'week': return [dateShift(to, -((day.getUTCDay()+6)%7)), to];
    case 'month': return [to.slice(0,7)+'-01', to];
    case '12': {
      const lastYear = day.getUTCFullYear()-1;
      const month = day.getUTCMonth();
      const lastDay = new Date(Date.UTC(lastYear,month+1,0)).getUTCDate();
      const start = new Date(Date.UTC(lastYear,month,Math.min(day.getUTCDate(),lastDay)));
      return [start.toISOString().slice(0,10), to];
    }
    case 'year': return [year+'-01-01',year+'-12-31'];
    default: return [to,to];
  }
}
export function pendingTicket(sale: Draft, name: string): Ticket {
  return { id: sale.id, sold_at: sale.sold_at, status: 'pending', cashier_name: name, lines: sale.lines, total: totalOf(sale.lines) };
}
export function available(product: Product, queue: Draft[]) {
  return Math.max(0, product.stock - queue.flatMap(sale => sale.lines).reduce((stock, line) => stock + (line.product_id === product.id ? line.quantity : 0), 0));
}
export const EXPIRY_NOTICE_DAYS = 7;
export type ExpiryAlert = { product:Product; date:string; days:number; units:number };
export function expiringProducts(products:Product[],queue:Draft[],today:string):ExpiryAlert[] {
  const cutoff=dateShift(today,EXPIRY_NOTICE_DAYS);
  const todayTime=Date.parse(today);
  return products.flatMap(product=>{
    const date=product.expires_on;
    if (product.archived||!date||date>cutoff||product.stock<=0) return [];
    const units=available(product,queue);
    if (!units) return [];
    return [{product,date,days:(Date.parse(date)-todayTime)/86400000,units}];
  }).sort((first,second)=>first.days-second.days||first.product.name.localeCompare(second.product.name,'es'));
}
export const seedCategories = ['Bebidas','Snacks','Abarrotes','Lácteos','Limpieza'].map((name, i) => ({ id: String(i), name }));
const demoRows: [string, string, number, number, number, string, number][] = [
 ['Coca-Cola','Botella · 500 ml',5,24,0,'🥤',3.2],
 ['Agua Vital','Botella · 600 ml',3,36,0,'💧',1.7],
 ['Papas Lay’s','Bolsa · 45 g',7.5,18,1,'🥔',4.9],
 ['Galletas Oreo','Paquete · 108 g',10,12,1,'🍪',6.7],
 ['Arroz Grano de Oro','Bolsa · 1 kg',9.5,20,2,'🍚',6.2],
 ['Leche PIL','Caja · 1 L',8,15,3,'🥛',5.5],
 ['Aceite Fino','Botella · 900 ml',16.5,8,2,'🌻',12.1],
 ['Detergente Omo','Bolsa · 400 g',12,5,4,'🧴',8.5],
 ['Yogur PIL Frutilla','Botella · 200 ml',4.5,14,3,'🍓',2.6],
 ['Fanta Naranja','Botella · 500 ml',5,16,0,'🍊',3.1],
 ['Fideos Don Vittorio','Bolsa · 400 g',6.5,10,2,'🍝',4.2],
 ['Jabón Bolívar','Barra · 190 g',5.5,6,4,'🧼',3.2],
];
export const seedProducts: Product[] = demoRows.map(([name,presentation,price,stock,category,icon,cost],i) => ({
 id:String(i+1), name,presentation,price,stock,category_id:String(category),icon,cost_version:String(cost)
}));
export async function demoSnapshot(): Promise<Snapshot> {
  return { profile:demoProfile,products:seedProducts,categories:seedCategories,synced:new Date().toISOString(),
    lease:{ id:'demo',owner:'demo',device:await deviceId(),expires_at:'2099-01-01T00:00:00Z' } };
}
export async function loadSnapshot(profile: Profile): Promise<Snapshot> {
  const [products, categories, lease] = await Promise.all([
    rpc<Product[]>('catalog'), client!.from('categories').select('*').order('name'),
    deviceId().then(p_device => rpc<Lease>('open_device',{p_device})),
  ]);
  if (categories.error) throw categories.error;
  const paths = products.flatMap(product => product.photo ? [product.photo] : []);
  const signed = paths.length ? await client!.storage.from('product-photos').createSignedUrls(paths, 300) : undefined;
  const previous = (await read<Local>(profile.id))?.snapshot?.products ?? [];
  await Promise.all(products.map(async product => {
    if (!product.photo) return;
    const cached = previous.find(item => item.photo === product.photo)?.image;
    product.image = cached;
    if (cached) return;
    const href = signed?.data?.find(item => item.path === product.photo)?.signedUrl;
    if (href) try {
      const response = await fetch(href);
      if (response.ok) product.image = await imageData(await response.blob());
    } catch { /* Keep the catalog available if an image fails. */ }
  }));
  return { profile,categories:categories.data,products,lease,synced:new Date().toISOString() };
}
export function imageData(blob: Blob): Promise<string> {
  return new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
