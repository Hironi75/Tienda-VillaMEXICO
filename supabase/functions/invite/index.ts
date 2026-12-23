import { createClient } from 'npm:@supabase/supabase-js@2';

const origins = (Deno.env.get('APP_ORIGIN') ?? '').split(',').map(origin => origin.trim()).filter(Boolean);

Deno.serve(async (request) => {
  const origin = request.headers.get('Origin');
  const headers = new Headers({
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  });
  if (origin && !origins.includes(origin)) return new Response(null, { status: 403, headers });
  if (origin) headers.set('Access-Control-Allow-Origin', origin);
  if (request.method === 'OPTIONS') return new Response(null, { headers });
  const respond = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return respond({ error: 'Método inválido' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const token = request.headers.get('Authorization') ?? '';
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: token } } });
  const { data: { user } } = await userClient.auth.getUser(token.replace(/^Bearer /i, ''));
  const { data: role } = user ? await userClient.rpc('shop_role') : { data: null };
  if (role !== 'admin') return respond({ error: 'Acceso denegado' }, 403);
  const { action = 'create', userId, email, name, password } = (await request.json().catch(() => null)) ?? {};
  if (typeof password !== 'string' || password.length < 8) {
    return respond({ error: 'La contraseña debe tener al menos 8 caracteres' }, 400);
  }
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  if (action === 'reset-password') {
    if (typeof userId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId)) {
      return respond({ error: 'Identificador de cajero inválido' }, 400);
    }
    const { data: cashier, error: profileError } = await admin.from('profiles').select('id')
      .eq('id', userId).eq('role', 'cashier').eq('active', true).maybeSingle();
    if (profileError) return respond({ error: 'No se pudo verificar la cuenta' }, 500);
    if (!cashier) return respond({ error: 'Cajero activo no encontrado' }, 404);
    const { error } = await admin.auth.admin.updateUserById(cashier.id, { password });
    if (error) return respond({ error: 'No se pudo cambiar la contraseña. Revisa los requisitos de Supabase.' }, 400);
    return respond({ ok: true });
  }
  if (action !== 'create' || typeof email !== 'string' || typeof name !== 'string' || !email.trim() || !name.trim()) {
    return respond({ error: 'Completa el nombre y el correo' }, 400);
  }
  const { data, error } = await admin.auth.admin.createUser({ email: email.trim(), password, email_confirm: true });
  if (error || !data.user) return respond({ error: error?.message ?? 'No se pudo crear el cajero' }, 400);
  const { error: profileError } = await admin.from('profiles').insert({ id: data.user.id, email: email.trim(), name: name.trim(), role: 'cashier' });
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return respond({ error: 'No se pudo guardar la cuenta' }, 500);
  }
  return respond({ ok: true });
});
