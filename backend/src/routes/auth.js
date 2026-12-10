import { Router } from 'express';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../db.js';
import { verificarToken } from '../middleware/auth.js';
import { correoValido, textoValido } from '../utils/validacion.js';
import { configuracionCorreo, enviarCorreo } from '../utils/correo.js';

const router = Router();

const VIGENCIA_RECUPERACION_MS = 30 * 60 * 1000;
const VIGENCIA_VERIFICACION_MS = 24 * 60 * 60 * 1000;
const VENTANA_SOLICITUDES_MS = 15 * 60 * 1000;
const MAX_SOLICITUDES_RECUPERACION = 5;
const solicitudesRecuperacion = new Map();

const MENSAJE_RECUPERACION = 'Si la cuenta existe y tiene un correo registrado, enviamos las instrucciones para restablecer la contraseña. Revisa también la bandeja de spam.';
const MENSAJE_VERIFICACION = 'Si la cuenta existe y aún no está verificada, enviaremos un nuevo enlace a su correo.';

const GENEROS = ['Mujer', 'Hombre', 'Prefiere no decirlo'];

// Acepta variantes razonables y cae al valor neutro (avatar gris).
function normalizarGenero(valor) {
  const texto = String(valor || '').trim().toLowerCase();
  if (texto === 'mujer' || texto === 'femenino') return 'Mujer';
  if (texto === 'hombre' || texto === 'masculino') return 'Hombre';
  return 'Prefiere no decirlo';
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function esOrigenPrivado(origin) {
  try {
    const { hostname, protocol } = new URL(origin);
    if (!['http:', 'https:'].includes(protocol)) return false;
    return hostname === 'localhost'
      || hostname === '127.0.0.1'
      || hostname === '::1'
      || /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)
      || /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)
      || /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname);
  } catch {
    return false;
  }
}

// El enlace debe abrir el frontend desde donde se pidió la recuperación (localhost,
// la IP de la red o el dominio de FRONTEND_URL), no siempre localhost.
function origenFrontend(req) {
  const configurados = String(process.env.FRONTEND_URL || '')
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const origenPeticion = req?.headers?.origin || '';
  if (esOrigenPrivado(origenPeticion)) return new URL(origenPeticion).origin;

  return configurados[0] || 'http://localhost:5173';
}

function puedeSolicitarRecuperacion(clave) {
  const ahora = Date.now();
  for (const [registrada, registro] of solicitudesRecuperacion) {
    if (ahora - registro.inicio > VENTANA_SOLICITUDES_MS) solicitudesRecuperacion.delete(registrada);
  }
  const registro = solicitudesRecuperacion.get(clave);
  if (!registro) {
    solicitudesRecuperacion.set(clave, { cantidad: 1, inicio: ahora });
    return true;
  }
  registro.cantidad += 1;
  return registro.cantidad <= MAX_SOLICITUDES_RECUPERACION;
}

function escaparHtml(valor) {
  return String(valor).replace(/[&<>"']/g, (caracter) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[caracter]);
}

function construirCorreoRecuperacion(nombre, enlace) {
  const nombreHtml = escaparHtml(nombre || 'usuario');
  const enlaceHtml = escaparHtml(enlace);
  const subject = 'Recuperación de contraseña · Eléctricos MCA';
  const text = [
    `Hola ${nombre || 'usuario'},`,
    '',
    'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Eléctricos MCA.',
    'Abre este enlace (vence en 30 minutos) y define una nueva contraseña:',
    '',
    enlace,
    '',
    'Si no solicitaste el cambio, ignora este mensaje: tu contraseña actual sigue funcionando.',
  ].join('\n');
  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Recuperación de contraseña</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#172554;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px;background-color:#f1f5f9;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background-color:#ffffff;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:24px 32px;background-color:#123b5d;color:#ffffff;">
                <p style="margin:0;font-size:13px;font-weight:bold;letter-spacing:1.5px;">ELÉCTRICOS MCA</p>
                <p style="margin:8px 0 0;color:#c9e6f5;font-size:13px;">Seguridad de tu cuenta</p>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px 28px;">
                <p style="margin:0 0 12px;color:#475569;font-size:15px;">Hola ${nombreHtml},</p>
                <h1 style="margin:0 0 16px;color:#123b5d;font-size:25px;line-height:1.3;">Restablece tu contraseña</h1>
                <p style="margin:0 0 24px;color:#475569;font-size:15px;line-height:1.7;">
                  Recibimos una solicitud para cambiar la contraseña de tu cuenta. Usa el botón para elegir una nueva.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                  <tr>
                    <td align="center" style="border-radius:8px;background-color:#087e8b;">
                      <a href="${enlaceHtml}" style="display:inline-block;padding:14px 24px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;border-radius:8px;">Cambiar contraseña</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px;color:#475569;font-size:14px;line-height:1.6;">
                  Este enlace vence en <strong>30 minutos</strong> y solo puede utilizarse una vez.
                </p>
                <p style="margin:20px 0 8px;color:#64748b;font-size:13px;line-height:1.6;">
                  Si el botón no funciona, copia y pega este enlace en tu navegador:
                </p>
                <p style="margin:0;word-break:break-all;font-size:12px;line-height:1.6;">
                  <a href="${enlaceHtml}" style="color:#087e8b;">${enlaceHtml}</a>
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
                <p style="margin:0;color:#64748b;font-size:13px;line-height:1.6;">
                  Si no solicitaste este cambio, ignora este correo. Tu contraseña actual seguirá funcionando.
                </p>
                <p style="margin:12px 0 0;color:#94a3b8;font-size:12px;">Mensaje automático · Eléctricos MCA</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
  return { subject, text, html };
}

function construirCorreoVerificacion(nombre, enlace) {
  return {
    subject: 'Verifica tu cuenta · Eléctricos MCA',
    text: [
      `Hola ${nombre || 'usuario'},`,
      '',
      'Confirma tu correo para activar el acceso móvil a Eléctricos MCA:',
      enlace,
      '',
      'El enlace vence en 24 horas.',
    ].join('\n'),
  };
}

async function enviarCorreoCuenta(destinatario, subject, text) {
  await enviarCorreo({ destinatario, subject, text });
}

async function crearToken(client, usuarioId, proposito, vigenciaMs) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiraEn = new Date(Date.now() + vigenciaMs);
  await client.query(
    `UPDATE tokens_verificacion SET usado_en = now()
     WHERE usuario_id = $1 AND proposito = $2 AND usado_en IS NULL`,
    [usuarioId, proposito],
  );
  await client.query(
    `INSERT INTO tokens_verificacion (usuario_id, token_hash, proposito, expira_en)
     VALUES ($1, $2, $3, $4)`,
    [usuarioId, hashToken(token), proposito, expiraEn],
  );
  return token;
}

async function enviarEnlaceCuenta(usuario, tipo, token, req) {
  const esVerificacion = tipo === 'verificacion';
  const enlace = `${origenFrontend(req)}/?${esVerificacion ? 'verificar' : 'recuperar'}=${encodeURIComponent(token)}`;
  const mensaje = esVerificacion
    ? construirCorreoVerificacion(usuario.nombre_completo, enlace)
    : construirCorreoRecuperacion(usuario.nombre_completo, enlace);

  // Sin proveedor de correo el servidor no puede enviar nada: en desarrollo se
  // devuelve el enlace para poder probar el resto del flujo; en producción es un error.
  if (!configuracionCorreo().configurado) {
    if (process.env.NODE_ENV === 'production') {
      const error = new Error('El envío de correo aún no está activo en el servidor. Contacta al administrador del sistema para habilitarlo.');
      error.status = 503;
      throw error;
    }
    console.info('[auth] Correo no configurado. Enlace de desarrollo generado.');
    return { enlace, enviado: false };
  }

  await enviarCorreo({
    destinatario: usuario.correo_electronico,
    subject: mensaje.subject,
    text: mensaje.text,
    html: mensaje.html,
  });
  return { enlace, enviado: true };
}

router.post('/login', async (req, res, next) => {
  try {
    const { usuario: nombreUsuario, password, plataforma } = req.body || {};

    if (
      !textoValido(nombreUsuario)
      || typeof password !== 'string'
      || !password
      || !['web', 'movil'].includes(plataforma)
    ) {
      return res.status(400).json({ mensaje: 'Ingresa usuario, contraseña y una plataforma válida (web o movil).' });
    }

    const resultado = await pool.query(
      `SELECT u.id, u.usuario,
              COALESCE(p.nombre_completo, u.nombre_completo) AS nombre_completo,
              COALESCE(p.correo_electronico, u.correo_electronico) AS correo_electronico,
              u.password_hash,
              u.estado, u.verificado, u.rol_id, u.tercero_id,
              COALESCE(u.genero, 'Prefiere no decirlo') AS genero,
              r.nombre AS rol, r.plataformas, r.permisos,
              COALESCE(p.nombre_completo, t.nombre_completo) AS tecnico_nombre
       FROM usuarios u
       JOIN roles r ON r.id = u.rol_id
       LEFT JOIN terceros t ON t.id = u.tercero_id
       LEFT JOIN personas p ON p.id = u.persona_id
       WHERE lower(u.usuario) = lower($1)
       LIMIT 1`,
      [nombreUsuario.trim()],
    );

    const cuenta = resultado.rows[0] || null;
    const plataformaRol = plataforma === 'web' ? 'Web' : 'Móvil';

    // Roles adicionales (migración 008). Si la tabla aún no existe, se usa el principal.
    let rolesAdicionales = [];
    try {
      const { rows } = await pool.query(
        `SELECT r.id, r.nombre, r.plataformas, r.permisos FROM usuarios_roles ur
         JOIN roles r ON r.id = ur.rol_id
         WHERE ur.usuario_id = $1 AND r.estado = 'Activo'`,
        [cuenta?.id],
      );
      rolesAdicionales = rows;
    } catch {
      rolesAdicionales = [];
    }

    // Una cuenta entra a la plataforma si CUALQUIERA de sus perfiles activos
    // (rol principal o adicional) la incluye. Antes se exigía rol principal
    // "Administrador", lo que dejaba por fuera a las demás cuentas web.
    const rolesActivos = [
      {
        rolId: cuenta?.rol_id,
        rol: cuenta?.rol,
        plataformas: cuenta?.plataformas,
        permisos: cuenta?.permisos,
      },
      ...rolesAdicionales
        .filter((fila) => fila.nombre !== cuenta?.rol)
        .map((fila) => ({
          rolId: fila.id,
          rol: fila.nombre,
          plataformas: fila.plataformas,
          permisos: fila.permisos,
        })),
    ].filter((fila) => fila.rolId);

    const tieneAcceso = plataforma === 'web'
      ? rolesActivos.some((fila) => Array.isArray(fila.plataformas) && fila.plataformas.includes(plataformaRol))
      : Boolean(cuenta?.tercero_id) && rolesActivos.some(
        (fila) => Array.isArray(fila.plataformas) && fila.plataformas.includes(plataformaRol),
      );

    if (
      !cuenta
      || cuenta.estado !== 'Activo'
      || cuenta.verificado !== true
      || !tieneAcceso
      || typeof cuenta.password_hash !== 'string'
      || !(await bcrypt.compare(password, cuenta.password_hash))
    ) {
      return res.status(401).json({ mensaje: 'Usuario o contraseña incorrectos, o cuenta sin acceso a esta plataforma.' });
    }

    // Perfiles disponibles para esta plataforma: la persona elige con cuál entrar
    // y cada perfil trae solo sus propios permisos.
    const perfiles = rolesActivos
      .filter((fila) => Array.isArray(fila.plataformas) && fila.plataformas.includes(plataformaRol))
      .map((fila) => ({
        rolId: fila.rolId,
        rol: fila.rol,
        permisos: fila.permisos && typeof fila.permisos === 'object' && !Array.isArray(fila.permisos)
          ? fila.permisos
          : {},
      }));

    // Los permisos de todos los roles activos se fusionan: cada módulo conserva la
    // unión de acciones. Sirve como vista previa, pero el acceso real se concede
    // con el token del perfil elegido (POST /auth/perfil).
    const roles = [...new Set(rolesActivos.map((fila) => fila.rol))].filter(Boolean);
    const permisosPorRol = rolesActivos.map((fila) => fila.permisos);

    const permisos = {};
    for (const bloque of permisosPorRol) {
      if (!bloque || typeof bloque !== 'object' || Array.isArray(bloque)) continue;
      for (const [modulo, acciones] of Object.entries(bloque)) {
        if (!Array.isArray(acciones)) continue;
        permisos[modulo] = [...new Set([...(permisos[modulo] || []), ...acciones])];
      }
    }

    // Este token solo sirve para elegir perfil: no lleva permisos, así que los
    // módulos protegidos lo rechazan. El token definitivo sale de /auth/perfil.
    const token = jwt.sign(
      {
        id: cuenta.id,
        tipoCuenta: 'usuario',
        terceroId: cuenta.tercero_id || null,
        rolId: cuenta.rol_id,
        rol: cuenta.rol,
        plataforma,
        proposito: 'perfil',
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h', audience: plataforma },
    );

    return res.json({
      token,
      perfiles,
      usuario: {
        id: cuenta.id,
        usuario: cuenta.usuario,
        nombre: cuenta.tecnico_nombre || cuenta.nombre_completo,
        correo: cuenta.correo_electronico || null,
        rol: cuenta.rol,
        roles,
        permisos,
        genero: cuenta.genero,
        tipoCuenta: 'usuario',
        terceroId: cuenta.tercero_id || null,
        plataforma,
      },
    });
  } catch (error) {
    return next(error);
  }
});

// Entra con uno de los perfiles de la cuenta: firma un token nuevo con el rol
// elegido y únicamente sus permisos. El sidebar y los módulos usan ese permiso.
router.post('/perfil', verificarToken, async (req, res, next) => {
  try {
    const usuarioToken = req.usuario || {};
    const rolId = Number(req.body?.rolId);
    if (!Number.isInteger(rolId)) {
      return res.status(400).json({ mensaje: 'Selecciona un perfil válido.' });
    }

    const plataforma = usuarioToken.plataforma === 'movil' ? 'movil' : 'web';
    const plataformaRol = plataforma === 'web' ? 'Web' : 'Móvil';

    const { rows } = await pool.query(
      `SELECT u.id, u.usuario,
              COALESCE(p.nombre_completo, u.nombre_completo) AS nombre_completo,
              COALESCE(p.correo_electronico, u.correo_electronico) AS correo_electronico,
              u.estado, u.verificado, u.rol_id, u.tercero_id,
              COALESCE(u.genero, 'Prefiere no decirlo') AS genero,
              COALESCE(p.nombre_completo, t.nombre_completo) AS tecnico_nombre
       FROM usuarios u
       LEFT JOIN terceros t ON t.id = u.tercero_id
       LEFT JOIN personas p ON p.id = u.persona_id
       WHERE u.id = $1
       LIMIT 1`,
      [usuarioToken.id],
    );
    const cuenta = rows[0];
    if (!cuenta || cuenta.estado !== 'Activo' || cuenta.verificado !== true) {
      return res.status(401).json({ mensaje: 'La cuenta no está activa o ya no existe.' });
    }

    const esPrincipal = cuenta.rol_id === rolId;
    const consulta = esPrincipal
      ? { texto: 'SELECT id, nombre, plataformas, permisos, estado FROM roles WHERE id = $1', parametros: [rolId] }
      : {
        texto: `SELECT r.id, r.nombre, r.plataformas, r.permisos, r.estado
                FROM usuarios_roles ur
                JOIN roles r ON r.id = ur.rol_id
                WHERE ur.usuario_id = $1 AND r.id = $2
                LIMIT 1`,
        parametros: [cuenta.id, rolId],
      };
    const rolResultado = await pool.query(consulta.texto, consulta.parametros);
    const rolElegido = rolResultado.rows[0];

    if (
      !rolElegido
      || rolElegido.estado !== 'Activo'
      || !Array.isArray(rolElegido.plataformas)
      || !rolElegido.plataformas.includes(plataformaRol)
    ) {
      return res.status(403).json({
        mensaje: 'Ese perfil no está disponible para esta cuenta en esta plataforma.',
      });
    }

    const permisos = rolElegido.permisos
      && typeof rolElegido.permisos === 'object'
      && !Array.isArray(rolElegido.permisos)
      ? rolElegido.permisos
      : {};

    const token = jwt.sign(
      {
        id: cuenta.id,
        tipoCuenta: 'usuario',
        terceroId: cuenta.tercero_id || null,
        rolId: rolElegido.id,
        rol: rolElegido.nombre,
        plataforma,
        permisos,
      },
      process.env.JWT_SECRET,
      { expiresIn: process.env.JWT_EXPIRES_IN || '8h', audience: plataforma },
    );

    return res.json({
      token,
      usuario: {
        id: cuenta.id,
        usuario: cuenta.usuario,
        nombre: cuenta.tecnico_nombre || cuenta.nombre_completo,
        correo: cuenta.correo_electronico || null,
        rol: rolElegido.nombre,
        roles: [rolElegido.nombre],
        permisos,
        genero: cuenta.genero,
        tipoCuenta: 'usuario',
        terceroId: cuenta.tercero_id || null,
        plataforma,
      },
    });
  } catch (error) {
    return next(error);
  }
});

// Autoservicio del técnico: cambiar su usuario y/o contraseña desde la app móvil.
router.put('/mi-cuenta', verificarToken, async (req, res, next) => {
  try {
    const usuario = String(req.body?.usuario || '').trim();
    const passwordActual = typeof req.body?.passwordActual === 'string' ? req.body.passwordActual : '';
    const passwordNueva = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(usuario)) {
      return res.status(400).json({
        mensaje: 'El usuario debe tener entre 3 y 40 caracteres (letras, números, punto, guion o guion bajo).',
      });
    }
    if (!passwordActual) {
      return res.status(400).json({ mensaje: 'Escribe tu contraseña actual para confirmar los cambios.' });
    }
    if (passwordNueva && passwordNueva.length < 8) {
      return res.status(400).json({ mensaje: 'La nueva contraseña debe tener al menos 8 caracteres.' });
    }

    const { rows } = await pool.query(
      `SELECT id, usuario, password_hash, estado
       FROM usuarios
       WHERE id = $1
       LIMIT 1`,
      [req.usuario?.id],
    );
    const cuenta = rows[0];
    const coincide = cuenta
      && cuenta.estado === 'Activo'
      && typeof cuenta.password_hash === 'string'
      && await bcrypt.compare(passwordActual, cuenta.password_hash);
    if (!coincide) {
      return res.status(401).json({ mensaje: 'La contraseña actual no es correcta.' });
    }

    const duplicado = await pool.query(
      'SELECT id FROM usuarios WHERE lower(usuario) = lower($1) AND id <> $2 LIMIT 1',
      [usuario, cuenta.id],
    );
    if (duplicado.rows[0]) {
      return res.status(409).json({ mensaje: 'Ese nombre de usuario ya está en uso.' });
    }

    const hash = passwordNueva ? await bcrypt.hash(passwordNueva, 12) : null;
    await pool.query(
      `UPDATE usuarios
       SET usuario = $1,
           password_hash = COALESCE($2, password_hash),
           actualizado_en = now()
       WHERE id = $3`,
      [usuario, hash, cuenta.id],
    );
    return res.json({
      mensaje: passwordNueva
        ? 'Usuario y contraseña actualizados.'
        : 'Usuario actualizado.',
      usuario,
    });
  } catch (error) {
    return next(error);
  }
});

router.post('/registro', async (req, res, next) => {
  const datos = req.body || {};
  if (
    !textoValido(datos.nombre)
    || !textoValido(datos.usuario)
    || !correoValido(datos.correo)
    || !textoValido(datos.documento)
    || typeof datos.password !== 'string'
    || datos.password.length < 8
  ) {
    return res.status(400).json({
      mensaje: 'Nombre, usuario, documento, correo válido y contraseña de al menos 8 caracteres son obligatorios.',
    });
  }

  const client = await pool.connect();
  let cuenta;
  let token;
  try {
    await client.query('BEGIN');
    const rolResultado = await client.query(
      `SELECT id FROM roles
       WHERE lower(nombre) = lower('Técnico') AND estado = 'Activo'
       LIMIT 1`,
    );
    if (!rolResultado.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(503).json({ mensaje: 'El rol Técnico no está configurado.' });
    }

    const hash = await bcrypt.hash(datos.password, 12);
    const tecnicoResultado = await client.query(
      `INSERT INTO terceros
         (nombre_completo, tipo_documento, documento, telefono, correo_electronico,
          direccion, municipio, departamento, estado)
       VALUES ($1, $2, $3, $4, lower($5), $6, $7, $8, 'Activo')
       RETURNING id, nombre_completo`,
      [
        datos.nombre.trim(),
        textoValido(datos.tipoDocumento) ? datos.tipoDocumento.trim() : 'Cédula',
        datos.documento.trim(),
        textoValido(datos.telefono) ? datos.telefono.trim() : null,
        datos.correo.trim(),
        textoValido(datos.direccion) ? datos.direccion.trim() : '',
        textoValido(datos.municipio) ? datos.municipio.trim() : '',
        textoValido(datos.departamento) ? datos.departamento.trim() : '',
      ],
    );
    // La columna genero llega con la migración 011; si aún no está, el registro sigue funcionando.
    const genero = normalizarGenero(datos.genero);
    const tieneGenero = (await client.query(
      `SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'usuarios' AND column_name = 'genero'`,
    )).rowCount > 0;
    const columnasUsuario = [
      'nombre_completo', 'usuario', 'correo_electronico', 'password_hash',
      'estado', 'verificado', 'rol_id', 'tercero_id',
    ];
    const valoresUsuario = [
      datos.nombre.trim(),
      datos.usuario.trim(),
      datos.correo.trim(),
      hash,
      rolResultado.rows[0].id,
      tecnicoResultado.rows[0].id,
    ];
    if (tieneGenero) columnasUsuario.push('genero');
    if (tieneGenero) valoresUsuario.push(genero);
    const usuarioResultado = await client.query(
      `INSERT INTO usuarios (${columnasUsuario.join(', ')})
       VALUES ($1, $2, lower($3), $4, 'Activo', FALSE, $5, $6${tieneGenero ? ', $7' : ''})
       RETURNING id, nombre_completo, correo_electronico`,
      valoresUsuario,
    );
    cuenta = usuarioResultado.rows[0];
    token = await crearToken(client, cuenta.id, 'verificacion', VIGENCIA_VERIFICACION_MS);
    await client.query('COMMIT');

    const envio = await enviarEnlaceCuenta(cuenta, 'verificacion', token, req);
    return res.status(202).json({
      mensaje: 'Cuenta creada. Revisa tu correo para verificarla antes de iniciar sesión.',
      ...(envio.enviado ? {} : { enlaceDesarrollo: envio.enlace, correoConfigurado: false }),
    });
  } catch (error) {
    await client.query('ROLLBACK');
    return next(error);
  } finally {
    client.release();
  }
});

router.post('/verificar', async (req, res, next) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) return res.status(400).json({ mensaje: 'El enlace de verificación no es válido.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT tv.id, tv.usuario_id, u.estado
       FROM tokens_verificacion tv
       JOIN usuarios u ON u.id = tv.usuario_id
       WHERE tv.token_hash = $1
         AND tv.proposito = 'verificacion'
         AND tv.usado_en IS NULL
         AND tv.expira_en > now()
       FOR UPDATE OF tv, u`,
      [hashToken(token)],
    );
    const verificacion = rows[0];
    if (!verificacion || verificacion.estado !== 'Activo') {
      await client.query('ROLLBACK');
      return res.status(400).json({ mensaje: 'El enlace venció, ya fue usado o la cuenta no está activa.' });
    }

    await client.query(
      'UPDATE usuarios SET verificado = TRUE, actualizado_en = now() WHERE id = $1',
      [verificacion.usuario_id],
    );
    await client.query(
      `UPDATE tokens_verificacion SET usado_en = now()
       WHERE usuario_id = $1 AND proposito = 'verificacion' AND usado_en IS NULL`,
      [verificacion.usuario_id],
    );
    await client.query('COMMIT');
    return res.json({ mensaje: 'Correo verificado. Ya puedes iniciar sesión desde la aplicación móvil.' });
  } catch (error) {
    await client.query('ROLLBACK');
    return next(error);
  } finally {
    client.release();
  }
});

// Solicitud de recuperación: verifica primero que la cuenta exista; si no,
// responde con error y la pantalla se queda en el primer paso.
router.post('/recuperar', async (req, res, next) => {
  const identificador = String(req.body?.identificador || '').trim();
  if (identificador.length < 2) {
    return res.status(400).json({ mensaje: 'Escribe tu usuario o correo electrónico.' });
  }

  try {
    const clave = `${req.ip}:${identificador.toLowerCase()}`;
    if (!puedeSolicitarRecuperacion(clave)) return res.json({ mensaje: MENSAJE_RECUPERACION });

    const { rows } = await pool.query(
      `SELECT u.id,
              COALESCE(p.nombre_completo, u.nombre_completo) AS nombre_completo,
              COALESCE(p.correo_electronico, u.correo_electronico) AS correo_electronico,
              u.estado, u.verificado
       FROM usuarios u
       LEFT JOIN personas p ON p.id = u.persona_id
       WHERE lower(u.usuario) = lower($1)
          OR lower(coalesce(p.correo_electronico, u.correo_electronico, '')) = lower($1)
       LIMIT 1`,
      [identificador],
    );
    const cuenta = rows[0];

    if (!cuenta || cuenta.estado !== 'Activo') {
      return res.status(404).json({
        mensaje: 'No existe una cuenta activa con ese usuario o correo. Verifica lo escrito y vuelve a intentarlo.',
      });
    }
    if (!cuenta.correo_electronico) {
      return res.status(404).json({
        mensaje: 'Esa cuenta no tiene un correo registrado. Pídele al administrador que lo agregue.',
      });
    }

    // La verificación del correo no bloquea la recuperación: el enlace va justamente
    // al correo registrado y sirve para confirmar que la persona lo controla.
    let envio = null;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const token = await crearToken(client, cuenta.id, 'recuperacion', VIGENCIA_RECUPERACION_MS);
      await client.query('COMMIT');
      envio = await enviarEnlaceCuenta(cuenta, 'recuperacion', token, req);
    } catch (error) {
      await client.query('ROLLBACK');
      // Un fallo del proveedor de correo debe verse: si no, la persona cree que
      // el enlace salió y se queda esperando un mensaje que nunca llegará.
      if (!error.status) {
        error.status = 502;
        error.message = 'No pudimos enviar el correo de recuperación. Revisa la configuración de correo del servidor.';
      }
      return next(error);
    } finally {
      client.release();
    }

    return res.json({
      mensaje: 'La cuenta existe: el enlace de recuperación quedó listo. Revisa tu correo, incluida la bandeja de spam.',
      // Solo en desarrollo y sin proveedor de correo: permite continuar el flujo.
      ...(envio && !envio.enviado ? { enlaceDesarrollo: envio.enlace, correoConfigurado: false } : {}),
    });
  } catch (error) {
    return next(error);
  }
});

router.post('/restablecer', async (req, res, next) => {
  const { token, password } = req.body || {};
  if (typeof token !== 'string' || !token.trim()) {
    return res.status(400).json({ mensaje: 'El enlace de recuperación no es válido.' });
  }
  if (typeof password !== 'string' || password.length < 8) {
    return res.status(400).json({ mensaje: 'La nueva contraseña debe tener al menos 8 caracteres.' });
  }

  const invalido = { mensaje: 'El enlace venció o ya fue usado. Solicita uno nuevo.' };
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT tv.id AS token_id, u.id, u.estado
       FROM tokens_verificacion tv
       JOIN usuarios u ON u.id = tv.usuario_id
       WHERE tv.token_hash = $1
         AND tv.proposito = 'recuperacion'
         AND tv.usado_en IS NULL
         AND tv.expira_en > now()
       FOR UPDATE OF tv, u`,
      [hashToken(token.trim())],
    );
    const cuenta = rows[0];
    if (!cuenta || cuenta.estado !== 'Activo') {
      await client.query('ROLLBACK');
      return res.status(400).json(invalido);
    }

    const hash = await bcrypt.hash(password, 12);
    await client.query(
      'UPDATE usuarios SET password_hash = $1, actualizado_en = now() WHERE id = $2',
      [hash, cuenta.id],
    );
    await client.query(
      `UPDATE tokens_verificacion SET usado_en = now()
       WHERE usuario_id = $1 AND proposito = 'recuperacion' AND usado_en IS NULL`,
      [cuenta.id],
    );
    await client.query('COMMIT');

    return res.json({
      mensaje: 'Contraseña actualizada. Ya puedes iniciar sesión con la nueva contraseña.',
    });
  } catch (error) {
    await client.query('ROLLBACK');
    return next(error);
  } finally {
    client.release();
  }
});

export default router;
