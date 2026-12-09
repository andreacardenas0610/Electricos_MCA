import jwt from 'jsonwebtoken';

export function verificarToken(req, res, next) {
  const authorization = req.headers.authorization;
  const token = authorization?.startsWith('Bearer ')
    ? authorization.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({ mensaje: 'Debes iniciar sesión.' });
  }

  try {
    req.usuario = jwt.verify(token, process.env.JWT_SECRET, {
      audience: ['web', 'movil'],
    });
    return next();
  } catch {
    return res.status(401).json({ mensaje: 'El token no es válido o expiró.' });
  }
}

export function soloAdministradores(req, res, next) {
  if (req.usuario?.tipoCuenta !== 'usuario' || req.usuario?.rol !== 'Administrador') {
    return res.status(403).json({ mensaje: 'No tienes permiso para esta acción.' });
  }
  return next();
}

// Control de acceso por módulo: el método HTTP define la acción esperada
// (GET → ver, POST → crear, PUT/PATCH → editar, DELETE → eliminar) y el token
// debe traerla en los permisos del perfil elegido. El Administrador siempre pasa.
export function accesoModulo(modulo) {
  return (req, res, next) => {
    const usuario = req.usuario;
    if (!usuario || usuario.tipoCuenta !== 'usuario') {
      return res.status(403).json({ mensaje: 'No tienes permiso para esta acción.' });
    }
    if (usuario.rol === 'Administrador') return next();

    const accion = req.method === 'GET'
      ? 'ver'
      : req.method === 'POST'
        ? 'crear'
        : req.method === 'DELETE'
          ? 'eliminar'
          : 'editar';
    const permisos = usuario.permisos;
    if (permisos && Array.isArray(permisos[modulo]) && permisos[modulo].includes(accion)) {
      return next();
    }
    return res.status(403).json({ mensaje: 'No tienes permiso para esta acción.' });
  };
}
