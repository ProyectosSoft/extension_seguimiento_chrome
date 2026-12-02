EFFI Seguimientos para Chrome - v0.6.1
Botón y panel SOLO en la consola de atención (https://effi.com.co/app/chat/consola). NUNCA guarda: el agente revisa y pulsa «Crear seguimiento».

FLUJO (adaptado del comportamiento de CRM Effi v0.11.1)
1. En la consola: ID Effi, nombre del cliente, tipo (6 opciones) y observación -> «Preparar en CRM».
2. Se abre/reutiliza UNA pestaña de Seguimientos (la consola no se mueve; no se abre la pestaña de Empresas).
3. En esa pestaña: consulta Grupo Effi > Empresas por ID (en segundo plano, vía fetch), entra al cliente del nombre comercial
   y abre su «Crear seguimiento comercial». Verifica que el tercero del formulario sea ese cliente.
4. Completa: tipo, canal 3 (WhatsApp), descripción del canal = WhatsApp (o Celular) de la ficha del tercero, resultado 1,
   persona de contacto = nombre del cliente de la consola, observación, resumen 1, alerta vacía, sucursal por defecto.

Archivos: manifest.json, content.js (consola), background.js, effi.js + effi-main.js (CRM), styles.css, options.*.
Permisos: solo storage y effi.com.co.

v0.6.1: un clic fuera del cuadro «SEGUIMIENTO CLIENTE» (o Escape) lo cierra; los datos escritos se conservan.

v0.6.2: el botón de la consola es un cuadrado con contorno azul que dice «CRM» (sigue abriendo el panel «SEGUIMIENTO CLIENTE»).

v0.6.3: botón «Preparar en CRM» en azul; barra bajo el botón: Pendiente (amarillo) -> Generado (verde) cuando en la pestaña del CRM se pulsa «Crear seguimiento» (el panel de la consola se actualiza solo).
v0.6.4: corregido el manifest (v0.6.3 salió vacío por error y Chrome no la instalaba).

v0.6.5: la barra pasa a Pendiente (amarillo) desde que el agente ingresa o cambia cualquier dato del panel; Generado (verde) al crearse en el CRM. Si edita algo tras Generado, vuelve a Pendiente.

v0.6.6: botón «CRM» más amigable (esquinas muy redondeadas, degradado); título «CREAR SEGUIMIENTO CLIENTE»; títulos de campos centrados; texto de la plantilla en negrita.

v0.6.7: diseño: degradados azules en encabezado, botones, campos y estados; barra Pendiente/Generado con degradado amarillo/verde.

v0.6.8: se quitó la nota del CRM; ahora «País de operación:» (bandera redonda de los 5 países) y «Estado:» (Activo verde, Suspendido amarillo, Cancelado rojo) según el ID. Datos del Reporte de Empresas del 2026-11-24 (data.js, 61.677 empresas).

v0.6.9: se agrega «Empresa:» (nombre comercial) sobre País y Estado. Datos del Reporte de Empresas del 2026-11-24 17:37 (61.680 empresas) en empresas.json, que se carga solo en la consola de atención (reemplaza a data.js).

v0.6.10: letra más grande en Empresa, País de operación y Estado (y bandera más grande).

v0.6.11: el ID se trae solo del chat cuando el cliente lo escribe: con «ID»/«ID:» o solo el número (4 a 6 dígitos que existan en el reporte de empresas). Si el agente escribe el ID a mano, no se pisa. Al cambiar de chat se limpia.

v0.6.12: la lectura del chat ya no depende de etiquetas HTML (se excluía todo lo que estuviera dentro de <aside>/<nav>): se leen los textos de la zona de mensajes del cliente por posición. El aviso de «Verificar ID detectado» indica cuántas líneas leyó y las últimas 3.

v0.6.13: lectura constante del chat para el ID: al hacer scroll y cargar mensajes anteriores, por cambios en la pantalla y cada 2 s (solo con la pestaña visible y si el agente no escribió el ID a mano).

v0.6.14: el ID se reconoce con cualquier redacción: «Hola el ID es: 47», «mi id de empresa es 47», «ID=47», «Id 47», «código Effi 2724» (este último solo si existe en el reporte), en mayúscula o minúscula.

v0.6.15: «Motivo frecuente»: motivo por el que más se comunica el cliente, calculado del Reporte de Seguimientos comerciales (2026-04-01 a 2026-11-24, solo SAC/Soporte/Verificación), relacionando por ID, teléfono (últimos 8 dígitos) o nombre de contacto (nombre completo). Datos en motivos.json.

v0.6.16: el ID se corrige solo cuando el cliente aclara sin decir «ID»: «perdón es el 47852», «mi tienda es 365», «ese no, el correcto es 47852» o solo el número. Debe existir en el reporte; si el agente escribió el ID a mano, no se pisa.

v0.6.17: el panel sigue el modo claro/oscuro de la consola de atención (detecta el color de fondo de la consola; se actualiza solo al cambiar de modo).

v0.6.18: un solo CRM por chat. El estado «Generado» se guarda por conversación (30 días) y vuelve a mostrarse al reabrir el panel o el chat; preparar otro CRM en un chat ya generado pide confirmación.

v0.6.19: «Generado» solo se muestra si el chat actual y el ID escrito en el panel tienen un CRM creado (clave chat+ID); ya no se arrastra a otros chats ni a otros ID.

v0.6.20: corrige que el estado no pasara a «Generado» (el nombre del chat no llegaba al background desde la v0.6.18).

v0.6.21: el campo Observación (editable) queda siempre vacío; el agente lo escribe.

v0.6.22: la Observación se borra al cambiar de chat o cuando el ID cambia.

v0.6.23: la plantilla de Observación vuelve (siempre activa y editable; se restaura al cambiar de chat o de ID) y letra más grande.

v0.6.24: «Asesor logístico» (por ID de tienda, de las hojas Colombia, Ecuador, Rep. Dominicana, Guatemala y Costa Rica; 60.649 IDs) debajo del país, y cuadro de empresa en formato uniforme etiqueta | valor con letra más pequeña.

v0.6.25: el panel sigue editable cuando la consola abre un modal (p. ej. Transferir chat): se evita que el modal le robe el foco.

v0.6.26: base de empresas ampliada con 70 IDs nuevos (hasta 61750, reporte 2026-11-26 08:24) y asesores logísticos actualizados (Excel de asignaciones del 2026-11-26).

v0.6.27: botón CRM azul oscuro cuando el panel está cerrado; azul iluminado (con brillo) solo cuando está abierto.

v0.6.28: la plantilla de Observación guarda un borrador por chat (7 días): al volver a un chat se recupera lo que se llevaba escrito. Ya no se borra al cambiar el ID dentro del mismo chat.

v0.6.29: el borrador de la plantilla dura 1 día; ID y nombre del cliente con el texto centrado.

v0.7.0 (DEV): modo leads (COM_INS_07), fase 1: buscar el contacto del lead por celular, con semáforo. Apagado por defecto (botón «Modo leads» al final del panel de la consola). Solo LEE el CRM: no crea ni modifica nada; el flujo de seguimientos de atención al cliente no cambia.
 - Busca en /app/tercero/contacto?celular=... (y ?whatsapp=...) con la sesión del usuario y vuelve a comparar el número de forma exacta (con o sin indicativo). Si hay un solo contacto, lee su último seguimiento en /app/seguimiento_comercial?tercero=...
 - Semáforo (instructivo 4.2): no existe -> crear contacto; menos de 1 mes -> pasarlo al comercial encargado de ese seguimiento (se muestra su responsable); de 1 a 3 meses -> el instructivo no define la regla; más de 3 meses o sin seguimientos -> continuar y asignarse como responsable; varios contactos o lista de seguimientos con varias páginas -> revisar a mano.
 - El número se toma del encabezado del chat o del nombre del chat si es un teléfono; si no, se escribe a mano.
 - Archivos: lead.js (lógica y lectura del HTML del CRM, probada con capturas reales), cambios en content.js, styles.css y manifest.json (nombre «(DEV)» y versión 0.7.0).
 - Pendiente de confirmar en el CRM real: el parámetro ?whatsapp= del filtro, el tamaño de página del listado de seguimientos y la regla de 1 a 3 meses.
