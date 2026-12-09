import 'dotenv/config';

import express from 'express';
import cors from 'cors';

import {
  accesoModulo,
  verificarToken
} from './middleware/auth.js';

import { manejarErrores } from './middleware/errores.js';
import { configuracionCorreo } from './utils/correo.js';

import authRoutes from './routes/auth.js';
import clientesRoutes from './routes/clientes.js';
import tercerosRoutes from './routes/terceros.js';
import ordenesRoutes from './routes/ordenes.js';
import materialesRoutes from './routes/materiales.js';
import serviciosRoutes from './routes/servicios.js';
import cotizacionesRoutes from './routes/cotizaciones.js';
import pagosRoutes from './routes/pagos.js';
import agendaRoutes, { accesoAgendamiento } from './routes/agenda.js';
import usuariosRoutes from './routes/usuarios.js';
import rolesRoutes from './routes/roles.js';

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET debe tener al menos 32 caracteres.');
}

const app = express();

const allowedOrigins = new Set([
  process.env.FRONTEND_URL || 'http://localhost:5173',
  process.env.MOBILE_ORIGINS || 'capacitor://localhost,https://localhost,http://localhost',
].join(',')
  .split(',')
  .map((item) => item.trim().replace(/\/+$/, ''))
  .filter(Boolean));

// Orígenes de desarrollo/local: localhost y 127.0.0.1 en cualquier puerto y la
// red privada (por ejemplo, abrir la app desde el celular en la misma red).
// Sin esto, abrir la página con 127.0.0.1 u otro puerto bloquea TODAS las
// llamadas a la API y no deja iniciar sesión.
function esOrigenDeDesarrollo(origin) {
  try {
    const { hostname } = new URL(origin);
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') {
      return true;
    }
    return /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname)
      || /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)
      || /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname);
  } catch {
    return false;
  }
}

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.has(origin) || esOrigenDeDesarrollo(origin)) {
      return callback(null, true);
    }

    const error = new Error(`Origen no permitido por CORS: ${origin}`);
    error.status = 403;
    return callback(error);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => {
  res.json({ estado: 'ok', correo: configuracionCorreo() });
});

app.use('/api/auth', authRoutes);

app.use(
  '/api/clientes',
  verificarToken,
  accesoModulo('clientes'),
  clientesRoutes
);

app.use(
  '/api/terceros',
  verificarToken,
  accesoModulo('terceros'),
  tercerosRoutes
);

app.use('/api/ordenes-servicio', verificarToken, ordenesRoutes);
app.use('/api/ordenes', verificarToken, ordenesRoutes);

app.use(
  '/api/materiales',
  verificarToken,
  accesoModulo('materiales'),
  materialesRoutes
);

app.use(
  '/api/servicios',
  verificarToken,
  accesoModulo('servicios'),
  serviciosRoutes
);

app.use(
  '/api/cotizaciones',
  verificarToken,
  accesoModulo('cotizaciones'),
  cotizacionesRoutes
);

app.use(
  '/api/pagos',
  verificarToken,
  accesoModulo('abonos'),
  pagosRoutes
);

app.use(
  '/api/agenda',
  verificarToken,
  accesoModulo('agenda'),
  agendaRoutes
);

app.use(
  '/api/agendamiento',
  verificarToken,
  accesoAgendamiento,
  agendaRoutes
);

app.use(
  '/api/usuarios',
  verificarToken,
  accesoModulo('usuarios'),
  usuariosRoutes
);

app.use(
  '/api/roles',
  verificarToken,
  accesoModulo('roles'),
  rolesRoutes
);

app.use((req, res) => {
  res.status(404).json({ mensaje: 'Ruta no encontrada.' });
});

app.use(manejarErrores);

export default app;
