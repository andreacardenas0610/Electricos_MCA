import { useContext, useState } from 'react';
import { ArrowLeft, BadgeCheck, CircleAlert, Eye, EyeOff, LockKeyhole, Moon, Sun, UserRound, Zap } from 'lucide-react';
import { ThemeContext } from '../../../shared/context/ThemeContext.jsx';
import { apiRequest } from '../../../shared/api.js';
import { RecuperacionContrasena } from './RecuperacionContrasena.jsx';
import { Registro } from './AuthForms.jsx';
import { VerificacionCuenta } from './VerificacionCuenta.jsx';
import '../styles/auth.css';

// Módulos con permiso de "ver" de un perfil: se muestran como vista previa
// para que la persona sepa qué podrá hacer al entrar con ese perfil.
const MODULOS_POR_PERMISO = {
  panel: 'Panel de control',
  clientes: 'Clientes',
  terceros: 'Técnicos y terceros',
  materiales: 'Materiales',
  servicios: 'Servicios',
  cotizaciones: 'Cotizaciones',
  abonos: 'Abonos y ventas',
  agenda: 'Agenda',
  ordenes: 'Órdenes de servicio',
  usuarios: 'Gestión de usuarios',
  roles: 'Roles y permisos',
};

function modulosDePerfil(perfil) {
  const permisos = perfil?.permisos || {};
  return Object.entries(permisos)
    .filter(([, acciones]) => Array.isArray(acciones) && acciones.includes('ver'))
    .map(([modulo]) => MODULOS_POR_PERMISO[modulo] || modulo);
}

export function Login({ onLogin, tokenRecuperacion = '', tokenVerificacion = '' }) {
  const { theme, toggleTheme } = useContext(ThemeContext);
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [sesionBase, setSesionBase] = useState(null);
  const [perfiles, setPerfiles] = useState([]);
  const [perfilElegido, setPerfilElegido] = useState(null);
  const [vista, setVista] = useState(
    tokenVerificacion ? 'verificar' : tokenRecuperacion ? 'recuperar' : 'login',
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    if (!usuario.trim() || !password) {
      setError({
        titulo: 'Faltan datos',
        detalle: 'Ingresa tu usuario y contraseña para continuar.',
      });
      return;
    }
    setEnviando(true);

    try {
      const sesion = await apiRequest('/auth/login', {
        method: 'POST',
        body: { usuario, password, plataforma: 'web' },
      });
      const disponibles = Array.isArray(sesion.perfiles) ? sesion.perfiles : [];

      if (disponibles.length === 1) {
        // Un solo perfil: se entra directo con el token definitivo de ese perfil.
        const final = await apiRequest('/auth/perfil', {
          method: 'POST',
          token: sesion.token,
          body: { rolId: disponibles[0].rolId },
        });
        onLogin(final);
        return;
      }

      if (disponibles.length > 1) {
        // Varios perfiles: la persona elige con cuál entrar. El token del login
        // solo sirve para esto y no da acceso a los módulos.
        setSesionBase(sesion);
        setPerfiles(disponibles);
        setPerfilElegido(null);
        return;
      }

      onLogin(sesion);
    } catch (error) {
      const mensaje = error.message || 'No fue posible iniciar sesión.';
      if (mensaje.includes('No se pudo conectar con el servidor')) {
        setError({
          titulo: 'No hay conexión con el servidor',
          detalle: 'Verifica que la API esté encendida y que la URL del servidor sea correcta.',
        });
      } else if (mensaje.toLowerCase().includes('usuario o contraseña incorrectos')) {
        setError({
          titulo: 'No se pudo iniciar sesión',
          detalle: 'Verifica tu usuario y contraseña, y que tu cuenta tenga acceso web.',
        });
      } else {
        setError({
          titulo: 'No se pudo iniciar sesión',
          detalle: mensaje,
        });
      }
    } finally {
      setEnviando(false);
    }
  };

  const elegirPerfil = async (perfil) => {
    setError(null);
    setPerfilElegido(perfil.rolId);
    setEnviando(true);
    try {
      const final = await apiRequest('/auth/perfil', {
        method: 'POST',
        token: sesionBase?.token,
        body: { rolId: perfil.rolId },
      });
      onLogin(final);
    } catch (error) {
      setPerfilElegido(null);
      setError({
        titulo: 'No se pudo entrar con ese perfil',
        detalle: error.message || 'Intenta de nuevo o elige otro perfil.',
      });
    } finally {
      setEnviando(false);
    }
  };

  const volverAlLogin = () => {
    setSesionBase(null);
    setPerfiles([]);
    setPerfilElegido(null);
    setError(null);
  };

  if (sesionBase && perfiles.length > 1) {
    return (
      <main className="auth-page">
        <div className="auth-backdrop" aria-hidden="true" />
        <button className="auth-theme-toggle" type="button" onClick={toggleTheme} aria-label={`Cambiar a modo ${theme === 'dark' ? 'claro' : 'oscuro'}`}>
          {theme === 'dark' ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
          {theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
        </button>
        <section className="auth-card" aria-labelledby="perfiles-title">
          <header className="auth-brand">
            <div className="auth-brand-mark" aria-hidden="true"><Zap size={18} strokeWidth={2.2} /></div>
            <h1 id="perfiles-title">ELÉCTRICOS MCA</h1>
            <span>GESTIÓN INDUSTRIAL</span>
          </header>

          <div className="auth-perfiles">
            <div className="auth-perfiles-intro">
              <BadgeCheck size={20} aria-hidden="true" />
              <h2>Elige tu perfil</h2>
              <p>
                Hola, <strong>{sesionBase.usuario?.nombre || sesionBase.usuario?.usuario}</strong>.
                Tu cuenta tiene varios perfiles. Cada uno entra con sus propios permisos.
              </p>
            </div>

            {error && (
              <div className="auth-error" role="alert">
                <CircleAlert size={18} aria-hidden="true" />
                <div className="auth-error-content">
                  <strong>{error.titulo}</strong>
                  <span>{error.detalle}</span>
                </div>
              </div>
            )}

            <ul className="auth-perfiles-lista">
              {perfiles.map((perfil) => {
                const modulos = modulosDePerfil(perfil);
                return (
                  <li key={perfil.rolId}>
                    <button
                      className="auth-perfil-opcion"
                      type="button"
                      disabled={enviando}
                      onClick={() => elegirPerfil(perfil)}
                    >
                      <span className="auth-perfil-nombre">
                        {perfil.rol}
                        {enviando && perfilElegido === perfil.rolId && <em>Entrando...</em>}
                      </span>
                      <span className="auth-perfil-mods">
                        {modulos.length > 0
                          ? `Acceso a: ${modulos.join(', ')}`
                          : 'Este perfil no tiene módulos asignados todavía.'}
                      </span>
                      <span className="auth-perfil-flecha" aria-hidden="true">&#8594;</span>
                    </button>
                  </li>
                );
              })}
            </ul>

            <button className="auth-link-volver" type="button" onClick={volverAlLogin}>
              <ArrowLeft size={14} aria-hidden="true" /> Usar otra cuenta
            </button>
          </div>

          <footer className="auth-footer">
            © 2024 Eléctricos MCA S.A.S. - Sistema de control interno
          </footer>
        </section>
      </main>
    );
  }

  if (vista === 'recuperar') {
    return (
      <RecuperacionContrasena
        onBack={() => setVista('login')}
        tokenInicial={tokenRecuperacion}
      />
    );
  }

  if (vista === 'verificar') {
    return (
      <VerificacionCuenta
        token={tokenVerificacion}
        onBack={() => setVista('login')}
      />
    );
  }

  if (vista === 'registro') {
    return <Registro onBack={() => setVista('login')} />;
  }

  return (
    <main className="auth-page">
      <div className="auth-backdrop" aria-hidden="true" />
      <button className="auth-theme-toggle" type="button" onClick={toggleTheme} aria-label={`Cambiar a modo ${theme === 'dark' ? 'claro' : 'oscuro'}`}>
        {theme === 'dark' ? <Sun size={14} aria-hidden="true" /> : <Moon size={14} aria-hidden="true" />}
        {theme === 'dark' ? 'Modo claro' : 'Modo oscuro'}
      </button>
      <section className="auth-card" aria-labelledby="login-title">
        <header className="auth-brand">
          <div className="auth-brand-mark" aria-hidden="true"><Zap size={18} strokeWidth={2.2} /></div>
          <h1 id="login-title">ELÉCTRICOS MCA</h1>
          <span>GESTIÓN INDUSTRIAL</span>
        </header>

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          {error && (
            <div className="auth-error" role="alert">
              <CircleAlert size={18} aria-hidden="true" />
              <div className="auth-error-content">
                <strong>{error.titulo}</strong>
                <span>{error.detalle}</span>
              </div>
            </div>
          )}

          <label className="auth-field">
            <span>USUARIO</span>
            <div className="auth-input-wrap">
              <UserRound className="auth-input-icon" size={15} aria-hidden="true" />
              <input
                type="text"
                value={usuario}
                onChange={(e) => {
                  setUsuario(e.target.value);
                  setError(null);
                }}
                placeholder="Ingresa tu usuario"
                autoComplete="username"
                required
              />
            </div>
          </label>

          <label className="auth-field">
            <span>CONTRASEÑA</span>
            <div className="auth-input-wrap">
              <LockKeyhole className="auth-input-icon" size={15} aria-hidden="true" />
              <input
                type={mostrarPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Ingresa tu contraseña"
                autoComplete="current-password"
                required
              />
              <button
                className="auth-password-toggle"
                type="button"
                onClick={() => setMostrarPassword((visible) => !visible)}
                aria-label={mostrarPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              >
                {mostrarPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
          </label>

          <button className="auth-submit" type="submit" disabled={enviando}>
            {enviando ? 'Ingresando...' : 'Iniciar sesión'} <span aria-hidden="true">&#8594;</span>
          </button>

          <div className="auth-links">
            <button type="button" onClick={() => setVista('recuperar')}>
              ¿Olvidaste tu contraseña?
            </button>
            <button type="button" onClick={() => setVista('registro')}>
              ¿Eres técnico? Crear cuenta
            </button>
          </div>

        </form>

        <footer className="auth-footer">
          © 2024 Eléctricos MCA S.A.S. - Sistema de control interno
        </footer>
      </section>
    </main>
  );
}