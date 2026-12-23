# Punto Venta

Aplicación de caja e inventario para una tienda pequeña. La interfaz está en español y se adapta a PC, Android y iPhone. Usa React, TypeScript, Vite y Supabase.

## Ejecutar localmente

Usa Node.js 22.12 o posterior.

```sh
npm ci
npm run dev
```

Abre http://localhost:5173. Sin variables de Supabase, la app abre una tienda de demostración. Sus datos se guardan en el navegador. Las cuentas reales requieren una instancia de Supabase.

Para probar desde un móvil en la misma red Wi-Fi, abre `http://IP_WIFI_DE_LA_PC:5173` en el móvil mientras Vite esté corriendo. La instalación PWA y la reapertura sin conexión requieren HTTPS en el móvil. Si necesitas crear cajeros o cambiar contraseñas desde el móvil, añade también ese origen a `APP_ORIGIN` en Supabase. Separa los orígenes con comas, por ejemplo `APP_ORIGIN=http://localhost:5173,http://192.168.1.9:5173`, y vuelve a publicar la función si aún no incluye esta configuración.

Para probar la PWA localmente, genera la versión de producción y sírvela en localhost.

```sh
npm run build
npm run preview
```

## Configurar Supabase

1. Crea un proyecto de Supabase. Aplica [la migración](supabase/migrations/202612220001_shop.sql) desde el editor SQL, o inicia sesión con la CLI, ejecuta `supabase link --project-ref TU_REFERENCIA` y aplica `supabase db push`. La migración crea el esquema, las operaciones transaccionales, las políticas y el depósito privado de imágenes.
2. En Authentication, habilita correo y contraseña y deshabilita el registro público. Establece un mínimo de ocho caracteres para las contraseñas.
3. Crea al primer administrador en Authentication → Users. Copia su UUID y vincúlalo al perfil desde el editor SQL.

   ```sql
   insert into public.profiles (id, name, email, role)
   values ('UUID_DE_AUTH', 'Nombre del administrador', 'admin@ejemplo.com', 'admin');
   ```

4. Copia `.env.example` a `.env.local`. Completa `VITE_SUPABASE_URL` con la URL del proyecto y `VITE_SUPABASE_PUBLISHABLE_KEY` con su clave pública. Reinicia Vite después del cambio.
5. Configura el origen permitido para crear cajeros y despliega la función. Usa el origen público exacto, sin barra final. La función valida el token con Supabase Auth y verifica el rol antes de usar la clave administrativa inyectada por Supabase.

   ```sh
   supabase secrets set APP_ORIGIN=https://tienda.ejemplo.com
   supabase functions deploy invite --no-verify-jwt
   ```

Para una prueba local integrada con Docker, usa `supabase start`, `supabase db reset` y las credenciales públicas que muestra `supabase status`. Para servir la función localmente, ejecuta `supabase functions serve invite --env-file RUTA`, con `APP_ORIGIN=http://localhost:5173` en ese archivo. Para crear una cuenta, abre Usuarios → Crear cajero, introduce los datos y asigna una contraseña inicial. El cajero puede entrar de inmediato. Un administrador puede asignarle otra contraseña desde Usuarios → Cambiar contraseña. Este flujo funciona con el registro público cerrado y sin SMTP.

## Restablecer una contraseña sin correo

Un administrador con sesión abierta puede cambiar su propia contraseña desde el menú de la cuenta. Para cambiar la de un cajero, abre **Usuarios** y selecciona **Cambiar contraseña** junto a su cuenta. Si la sesión está cerrada, un responsable con acceso al proyecto de Supabase puede restablecerla desde PowerShell 7. En **Authentication → Users**, copia el UID del usuario. En **Settings → API Keys → Legacy API Keys**, copia la clave `service_role`. Usa esa clave solo en la terminal administrativa.

```powershell
.\scripts\reset-password.ps1
```

El script pide la URL del proyecto, el UID y la contraseña nueva. Oculta la clave administrativa y la contraseña mientras las introduces. Tras el cambio, inicia sesión con el mismo correo y la nueva contraseña.

## Recuperación y correo en producción

Para habilitar **Olvidé mi contraseña** con envío de enlaces, configura el correo y establece `VITE_ENABLE_PASSWORD_EMAIL=true` en el entorno de Vite. Reinicia el servidor local o vuelve a compilar si ya publicaste la app.

En Authentication → URL Configuration, establece Site URL en el origen HTTPS de la app. Autoriza la URL de retorno exacta, por ejemplo `https://tienda.ejemplo.com/?auth=recovery`. Para pruebas locales agrega la URL equivalente de localhost con el puerto que estés usando.

Activa SMTP personalizado en Authentication y completa el servidor, puerto, credenciales, remitente y nombre del remitente. Verifica el dominio de envío con el proveedor y configura sus registros DNS. Conserva `{{ .ConfirmationURL }}` como destino del enlace en la plantilla de recuperación. Prueba el correo con una dirección real y ajusta los límites de envío según el volumen de la tienda. [Configuración de SMTP de Supabase](https://supabase.com/docs/guides/auth/auth-smtp) · [Plantillas de correo](https://supabase.com/docs/guides/auth/auth-email-templates)

## Publicar e instalar

Construye con `npm run build` y publica `dist/` en la raíz de un alojamiento estático con certificado HTTPS. Define las dos variables públicas en el entorno de compilación. Sirve `index.html` al navegar a la raíz y permite que el navegador revalide `sw.js` e `index.html` tras cada publicación. Los archivos compilados con hash pueden tener caché de larga duración.

- **PC**. En Chrome o Edge, abre el menú del navegador o usa el icono de instalación de la barra de direcciones cuando aparezca.
- **Android**. En Chrome, abre el menú y elige **Instalar aplicación** o **Añadir a pantalla de inicio**.
- **iPhone**. Abre la aplicación en Safari y usa **Compartir** → **Añadir a pantalla de inicio**.

Abre la app instalada, inicia sesión con conexión y espera la primera sincronización. La instalación de la PWA y el catálogo con fotos se guardan por navegador o instalación.

## Operación de la caja

- En **Inventario**, puedes registrar **Unidades iniciales** al crear un producto y usar **+** o **−** para ajustes posteriores con motivo. Las unidades iniciales se registran como ajuste. Para mercadería comprada, usa **Compras** para registrar su costo. La fecha de vencimiento es opcional y se guarda por producto. En proyectos existentes, aplica las migraciones [de vencimiento](supabase/migrations/202612230001_product_expiration.sql) y [de unidades iniciales](supabase/migrations/202612230002_initial_stock.sql) en ese orden.
- La autorización local dura hasta **24 horas** desde su emisión y se vincula a una cuenta y una instalación. Mientras hay conexión, una sincronización renueva autorizaciones cercanas a vencer. Si la autorización vence, vuelve a iniciar sesión con conexión. IndexedDB conserva la cola y el carrito de cada cuenta. Borrar los datos del sitio elimina los borradores y tickets que solo estaban en esa instalación.
- La caja asigna un UUID al confirmar el carrito y lo guarda antes de transmitirlo. PostgreSQL procesa ese UUID una sola vez y registra la fecha original y la fecha de recepción por separado. Cada ticket conserva la versión del catálogo que se usó al cobrar.
- Si hay un conflicto de stock, abre el ticket en **Historial de ventas**, consulta las cantidades solicitadas y disponibles, registra la compra o ajuste correspondiente y pulsa **Validar e incorporar venta**. Si se desactiva un cajero con ventas pendientes, un administrador debe entrar en la misma instalación, abrir **Usuarios** y usar **Enviar a revisión**. Luego puede resolver cada ticket en el historial.
- PostgreSQL usa `numeric` para dinero. El precio y el costo de compra usan dos decimales. El costo promedio ponderado se guarda con ocho decimales. El costo de un ticket se calcula sumando los costos de las líneas con su precisión completa y redondeando el total a dos decimales. Cada revisión registra el costo anterior, el costo aplicado, el motivo y el administrador.
- Los filtros de fechas usan **America/La_Paz**. El día final se incluye mediante un límite exclusivo al inicio del día siguiente. Los indicadores suman tickets confirmados. El importe pendiente corresponde a la cola disponible en la caja y cuenta que se está consultando. Las ventas en revisión provienen del servidor.

## Verificar la instalación

1. Crea una categoría y un producto. Sube una foto desde archivo; en el teléfono prueba además la cámara.
2. Registra 10 unidades a Bs. 4 y repón 10 a Bs. 6. Vende 1 unidad a Bs. 10. El costo histórico debe ser Bs. 5 y la ganancia bruta Bs. 5.
3. Tras sincronizar, desconecta internet. Registra una venta, cierra la app y vuelve a abrirla sin conexión. El ticket debe seguir pendiente y el stock disponible debe reflejarlo. Reconecta y verifica que quede un único ticket al volver a sincronizar.
4. Con dos instalaciones sincronizadas, vende la última unidad en una mientras la otra está offline. Vende la misma unidad offline, vuelve a conectar y verifica el conflicto. Repón stock y aprueba el ticket desde una cuenta administradora.
5. Solicita un correo de recuperación y abre su enlace. Guarda la nueva contraseña y úsala para iniciar sesión.
6. Consulta **Últimos 2 días** y **Año calendario**. Comprueba la fecha original de una venta sincronizada con demora y verifica que la ganancia sea la diferencia entre ventas y costo.
