import { useContext, useEffect, useState } from 'react';
import {
  CalendarPlus,
  ChevronsLeft,
  ChevronsRight,
  ClipboardCheck,
  Coins,
  FileText,
  Gauge,
  Handshake,
  LogOut,
  Moon,
  PackageOpen,
  Scale,
  Shield,
  ShieldOff,
  Sun,
  UserRoundPlus,
  UsersRound,
  Wrench,
} from 'lucide-react';
import { Login } from '../../features/auth/components/Login.jsx';
import { SplashScreen } from '../../shared/components/SplashScreen.jsx';
import { ThemeContext } from '../../shared/context/ThemeContext.jsx';
import { clearLocalSession, getLocalSession, setLocalSession } from '../../shared/sessionStore.js';
import { API_SESSION_EXPIRED } from '../../shared/api.js';
import { AvatarUsuario } from '../../shared/components/AvatarUsuario.jsx';

// Importación de las vistas
import { PanelControl } from '../../features/dashboard/components/PanelControl.jsx';
import { Materiales } from '../../features/inventory/components/Materiales.jsx';
import Cotizacion from '../../features/quotes/components/Cotizacion.jsx';
import AbonosVentas from '../../features/payments/components/AbonosVentas.jsx';
import { CatalogoServicios } from '../../features/services/components/CatalogoServicios.jsx';
import { ProgramacionActividades } from '../../features/activities/components/ProgramacionActividades.jsx';
import { GestionUsuarios } from '../../features/users/components/GestionUsuarios.jsx';
import { GestionRolesPermisos } from '../../features/users/components/GestionRolesPermisos.jsx';
import { Clientes, GestionTerceros, OrdenesServicio } from '../../features/management/components/ModulosGestion.jsx';
import { Button, Modal } from '../../shared/components/ui.jsx';

const LICENCIAS_DEPENDENCIAS = [
  { nombre: 'React y React DOM', licencia: 'MIT', url: 'https://opensource.org/license/mit' },
  { nombre: 'Vite', licencia: 'MIT', url: 'https://opensource.org/license/mit' },
  { nombre: 'Lucide React', licencia: 'ISC', url: 'https://opensource.org/license/isc-license-txt' },
  { nombre: 'Express, CORS, jsonwebtoken y Multer', licencia: 'MIT', url: 'https://opensource.org/license/mit' },
  { nombre: 'dotenv', licencia: 'BSD-2-Clause', url: 'https://opensource.org/license/bsd-2-clause' },
  { nombre: 'bcryptjs', licencia: 'BSD-3-Clause', url: 'https://opensource.org/license/bsd-3-clause' },
  { nombre: 'node-postgres (pg)', licencia: 'MIT', url: 'https://opensource.org/license/mit' },
  { nombre: 'PostgreSQL (motor de base de datos)', licencia: 'PostgreSQL License', url: 'https://www.postgresql.org/about/licence/' },
];

// Orden de los módulos: sirve para ubicar al usuario en la primera vista
// que su rol sí puede ver cuando la sección guardada no le corresponde.
const ORDEN_SECCIONES = [
  { id: 'panel', permiso: 'panel' },
  { id: 'clientes', permiso: 'clientes' },
  { id: 'terceros', permiso: 'terceros' },
  { id: 'materiales', permiso: 'materiales' },
  { id: 'servicios', permiso: 'servicios' },
  { id: 'Cotizacion', permiso: 'cotizaciones' },
  { id: 'AbonosVentas', permiso: 'abonos' },
  { id: 'programacion', permiso: 'agenda' },
  { id: 'ordenes', permiso: 'ordenes' },
  { id: 'usuarios', permiso: 'usuarios' },
  { id: 'roles', permiso: 'roles' },
];

function primeraSeccionPermitida(usuario) {
  const permisos = usuario?.permisos || null;
  if (!permisos || usuario?.rol === 'Administrador') return 'panel';
  const permitida = ORDEN_SECCIONES.find(
    (seccion) => (permisos[seccion.permiso] || []).includes('ver'),
  );
  return permitida?.id || 'panel';
}

function leerTokenParametro(nombre) {
  const params = new URLSearchParams(window.location.search);
  const token = params.get(nombre) || '';
  if (token) {
    params.delete(nombre);
    const consulta = params.toString();
    window.history.replaceState(
      {},
      '',
      `${window.location.pathname}${consulta ? `?${consulta}` : ''}${window.location.hash}`,
    );
  }
  return token;
}

export function Dashboard() {
  const [sesion, setSesion] = useState(getLocalSession);
  const [tokenRecuperacion] = useState(() => leerTokenParametro('recuperar'));
  const [tokenVerificacion] = useState(() => leerTokenParametro('verificar'));
  const autenticado = Boolean(sesion?.usuario);

  const [seccionActual, setSeccionActual] = useState('panel');
  const [menuExpandido, setMenuExpandido] = useState(false);
  const [mostrandoSplash, setMostrandoSplash] = useState(false);
  const [mostrarLicencias, setMostrarLicencias] = useState(false);
  const { theme: tema, toggleTheme } = useContext(ThemeContext);

  useEffect(() => {
    if (!mostrandoSplash) return undefined;

    const temporizador = window.setTimeout(() => setMostrandoSplash(false), 1800);
    return () => window.clearTimeout(temporizador);
  }, [mostrandoSplash]);

  useEffect(() => {
    const cerrarSesionExpirada = () => {
      clearLocalSession();
      setSesion(null);
    };
    window.addEventListener(API_SESSION_EXPIRED, cerrarSesionExpirada);
    return () => window.removeEventListener(API_SESSION_EXPIRED, cerrarSesionExpirada);
  }, []);

  const handleLogin = (nuevaSesion) => {
    setLocalSession(nuevaSesion);
    setSesion(nuevaSesion);
    // La sesión arranca en la primera vista que el rol del usuario permite ver.
    setSeccionActual(primeraSeccionPermitida(nuevaSesion?.usuario));
    setMostrandoSplash(true);
  };

  const handleLogout = () => {
    clearLocalSession();
    setSesion(null);
  };

  if (!autenticado) {
    return (
      <Login
        onLogin={handleLogin}
        tokenRecuperacion={tokenRecuperacion}
        tokenVerificacion={tokenVerificacion}
      />
    );
  }

  if (mostrandoSplash) {
    return <SplashScreen />;
  }

  // RBAC: el sidebar muestra únicamente los módulos con permiso de "ver" del rol.
  // Si la sesión aún no trae permisos (sesiones antiguas), no se oculta nada.
  const permisosSesion = sesion?.usuario?.permisos || null;
  const puedeVer = (modulo) => (
    sesion?.usuario?.rol === 'Administrador'
    || !permisosSesion
    || (permisosSesion[modulo] || []).includes('ver')
  );

  // Agrupación del menú por categorías
  const menuGrupos = [
    {
      titulo: 'GENERAL',
      items: [
        { id: 'panel', label: 'Panel de Control', icon: Gauge, permiso: 'panel' },
        { id: 'clientes', label: 'Clientes', icon: UsersRound, permiso: 'clientes' },
        { id: 'terceros', label: 'Terceros', icon: Handshake, permiso: 'terceros' },
      ]
    },
    {
      titulo: 'OPERACIONES',
      items: [
        { id: 'materiales', label: 'Materiales', icon: PackageOpen, permiso: 'materiales' },
        { id: 'servicios', label: 'Servicios', icon: Wrench, permiso: 'servicios' },
        { id: 'Cotizacion', label: 'Cotizaciones', icon: FileText, permiso: 'cotizaciones' },
        { id: 'AbonosVentas', label: 'Abonos y Ventas', icon: Coins, permiso: 'abonos' },
        { id: 'programacion', label: 'Agenda', icon: CalendarPlus, permiso: 'agenda' },
        { id: 'ordenes', label: 'Órdenes de Servicio', icon: ClipboardCheck, permiso: 'ordenes' },
      ]
    },
    {
      titulo: 'ADMINISTRACIÓN',
      items: [
        { id: 'usuarios', label: 'Gestión Usuarios', icon: UserRoundPlus, permiso: 'usuarios' },
        { id: 'roles', label: 'Roles', icon: Shield, permiso: 'roles' },

       
      ]
    }
  ]
    .map((grupo) => ({ ...grupo, items: grupo.items.filter((item) => puedeVer(item.permiso)) }))
    .filter((grupo) => grupo.items.length > 0);

  const seccionesPermitidas = new Set(
    menuGrupos.flatMap((grupo) => grupo.items.map((item) => item.id)),
  );

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw', backgroundColor: 'var(--bg-main)', color: 'var(--text-main)', fontFamily: "'Inter', system-ui, -apple-system, sans-serif", overflow: 'hidden' }}>
      
      {/* Inyección de estilos dinámicos para la barra de scroll personalizada */}
      <style>{`
        .sidebar-scroll::-webkit-scrollbar {
          width: 5px;
        }
        .sidebar-scroll::-webkit-scrollbar-track {
          background: var(--bg-sidebar);
          border-radius: 4px;
        }
        .sidebar-scroll::-webkit-scrollbar-thumb {
          background: var(--sidebar-border);
          border-radius: 4px;
        }
        .sidebar-scroll::-webkit-scrollbar-thumb:hover {
          background: var(--accent-yellow);
        }
        /* Scroll fijo: la barra lateral y el contenido tienen su propia barra de scroll */
        .app-scroll {
          scrollbar-width: thin;
          scrollbar-color: var(--border-color) transparent;
        }
        .app-scroll::-webkit-scrollbar {
          width: 8px;
        }
        .app-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .app-scroll::-webkit-scrollbar-thumb {
          background: var(--border-color);
          border-radius: 6px;
        }
        .app-scroll::-webkit-scrollbar-thumb:hover {
          background: var(--accent-yellow);
        }
        /* Hover del menú: color amarillo visible en modo claro y en modo oscuro */
        .sidebar-item {
          transition: background-color 0.18s ease, color 0.18s ease,
            border-left-color 0.18s ease, transform 0.18s ease;
        }
        .sidebar-item:not(.is-active):hover {
          background-color: var(--sidebar-hover) !important;
          color: var(--sidebar-hover-text) !important;
          border-left-color: var(--sidebar-hover-border) !important;
          transform: translateX(2px);
        }
        .sidebar-item:not(.is-active):hover svg {
          color: var(--sidebar-hover-text);
        }
      `}</style>

      {/* BARRA LATERAL: el usuario la recoge o la expande con la pestaña amarilla */}
      <aside className={`mca-sidebar ${menuExpandido ? 'is-expanded' : ''}`.trim()} style={{ 
        height: '100vh',
        backgroundColor: 'var(--bg-sidebar)', 
        borderRight: '1px solid var(--sidebar-border)', 
        display: 'flex', 
        flexDirection: 'column', 
        justifyContent: 'space-between',
        boxSizing: 'border-box',
        boxShadow: '4px 0 20px rgba(0,0,0,0.2)',
        overflow: 'visible',
        zIndex: 10
      }}
      >
        {/* Pestaña lateral: abre o cierra el menú a voluntad del usuario */}
        <button
          type="button"
          className="mca-sidebar__pista"
          onClick={() => setMenuExpandido((actual) => !actual)}
          title={menuExpandido ? 'Recoger el menú' : 'Expandir el menú'}
          aria-label={menuExpandido ? 'Recoger el menú' : 'Expandir el menú'}
        >
          {menuExpandido
            ? <ChevronsLeft size={15} strokeWidth={2.8} />
            : <ChevronsRight size={15} strokeWidth={2.8} />}
          <span className="mca-sidebar__pista-texto">Menú</span>
        </button>
        <div className="sidebar-scroll mca-sidebar__content">
          {/* Header del Logo */}
          <div className="mca-sidebar__brand">
            <div className="mca-sidebar__brand-marca">
              <span className="mca-sidebar__brand-rayo" aria-hidden="true">⚡</span>
              <h1 className="mca-sidebar__label" style={{ color: 'var(--accent-yellow)', fontSize: '20px', fontWeight: '800', margin: 0, letterSpacing: '-0.5px' }}>
                Eléctricos MCA
              </h1>
            </div>
            {/* Nombre corto: solo se ve con el menú recogido */}
            <span className="mca-sidebar__brand-corto" aria-hidden="true">MCA</span>
            <span className="mca-sidebar__label mca-sidebar__brand-lema" style={{ fontSize: '10px', color: 'var(--sidebar-muted)', letterSpacing: '1.2px', fontWeight: '700', marginTop: '4px', textTransform: 'uppercase' }}>
              Gestión Industrial
            </span>
          </div>

          {/* Menú Organizado por Secciones */}
          <nav className="mca-sidebar__menu">
            {menuGrupos.map((grupo, index) => (
              <div className="mca-sidebar__group" key={index}>
                <span className="mca-sidebar__label mca-sidebar__group-title">
                  {grupo.titulo}
                </span>

                <div className="mca-sidebar__items">
                  {grupo.items.map((item) => {
                    const activo = seccionActual === item.id;
                    const Icono = item.icon;
                    return (
                      <button
                        key={item.id}
                        onClick={() => setSeccionActual(item.id)}
                        className={`sidebar-item mca-sidebar__item ${activo ? 'is-active' : ''}`.trim()}
                        title={item.label}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          width: '100%',
                          borderRadius: '8px',
                          border: 'none',
                          backgroundColor: activo ? 'var(--sidebar-active)' : 'transparent',
                          color: activo ? 'var(--accent-yellow)' : 'var(--sidebar-text)',
                          fontWeight: activo ? '700' : '500',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontSize: '13px',
                          borderLeft: activo ? '4px solid var(--accent-yellow)' : '4px solid transparent',
                          boxShadow: activo ? '0 2px 8px rgba(0, 0, 0, 0.2)' : 'none'
                        }}
                      >
                        <span style={{ width: '24px', display: 'flex', justifyContent: 'center', opacity: activo ? 1 : 0.8, flex: '0 0 auto' }}>
                          <Icono size={24} strokeWidth={1.7} />
                        </span>
                        <span className="mca-sidebar__label">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </div>

        {/* Acciones inferiores */}
        <div className="mca-sidebar__bottom">

          {/* Tarjeta de Usuario Conectado */}
          <div className="mca-sidebar__user" style={{ 
            display: 'flex', 
            alignItems: 'center', 
            backgroundColor: 'var(--sidebar-user)', 
            padding: '10px 12px', 
            borderRadius: '8px',
            border: '1px solid var(--sidebar-border)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
              <AvatarUsuario
                nombre={sesion?.usuario?.nombre || sesion?.usuario?.usuario}
                usuario={sesion?.usuario?.usuario}
                genero={sesion?.usuario?.genero}
                rol={sesion?.usuario?.rol}
                size={32}
              />
              <div className="mca-sidebar__label">
                <span style={{ color: 'var(--text-main)', fontSize: '12px', fontWeight: '600', display: 'block', lineHeight: 1.2 }}>{sesion?.usuario?.nombre || sesion?.usuario?.usuario}</span>
                <span style={{ color: 'var(--sidebar-muted)', fontSize: '10px', display: 'block' }}>{sesion?.usuario?.rol || 'Administrador'}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="mca-sidebar__licenses"
            onClick={() => setMostrarLicencias(true)}
            title="Licencias de software"
          >
            <Scale size={17} strokeWidth={1.8} />
            <span className="mca-sidebar__label">Licencias de software</span>
          </button>
        </div>
      </aside>

      {/* ÁREA DE CONTENIDO DINÁMICO */}
      <div className="mca-app-main">
        <header className="mca-topbar">
          <div></div>
          <div className="mca-topbar__actions">
            <button
              type="button"
              className="mca-topbar__theme"
              onClick={toggleTheme}
              title={tema === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              aria-label={tema === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            >
              {tema === 'dark' ? <Sun size={17} strokeWidth={2} /> : <Moon size={17} strokeWidth={2} />}
            </button>
            <div className="mca-topbar__profile">
              <div className="mca-topbar__avatar">
                <AvatarUsuario
                  nombre={sesion?.usuario?.nombre || sesion?.usuario?.usuario}
                  usuario={sesion?.usuario?.usuario}
                  genero={sesion?.usuario?.genero}
                  rol={sesion?.usuario?.rol}
                  size={34}
                />
              </div>
              <div className="mca-topbar__identity">
                <strong>{sesion?.usuario?.nombre || sesion?.usuario?.usuario || 'Administrador'}</strong>
                <span>{sesion?.usuario?.rol || 'Administrador'}</span>
              </div>
              <button
                type="button"
                className="mca-topbar__logout"
                onClick={handleLogout}
                title="Cerrar sesión"
                aria-label="Cerrar sesión"
              >
                <LogOut size={17} strokeWidth={1.8} />
              </button>
            </div>
          </div>
        </header>
        <main className="app-scroll" style={{ flex: 1, minHeight: 0, minWidth: 0, backgroundColor: 'var(--bg-main)', overflowY: 'auto', overscrollBehaviorY: 'auto', width: '100%', boxSizing: 'border-box' }}>
          {!seccionesPermitidas.has(seccionActual) ? (
            <div style={{
              height: '100%',
              display: 'grid',
              placeItems: 'center',
              padding: 24,
              textAlign: 'center',
            }}>
              <div>
                <ShieldOff size={40} strokeWidth={1.5} style={{ color: 'var(--accent-yellow)', marginBottom: 12 }} />
                <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>Sin acceso a este módulo</h2>
                <p style={{ margin: '0 0 16px', color: 'var(--text-muted)', fontSize: 13, maxWidth: 420 }}>
                  Tu rol no tiene permiso para ver esta vista. Usa el menú lateral para
                  moverte entre los módulos autorizados.
                </p>
                <Button
                  variant="primary"
                  onClick={() => setSeccionActual(menuGrupos[0]?.items[0]?.id || 'panel')}
                >
                  Ir a un módulo permitido
                </Button>
              </div>
            </div>
          ) : (
            <>
              {seccionActual === 'panel' && <PanelControl onNavegar={setSeccionActual} permisos={sesion?.usuario?.permisos} />}
              {seccionActual === 'clientes' && <Clientes usuario={sesion?.usuario} />}
              {seccionActual === 'terceros' && <GestionTerceros usuario={sesion?.usuario} />}
              {seccionActual === 'materiales' && <Materiales />}
              {seccionActual === 'servicios' && <CatalogoServicios />}
              {seccionActual === 'Cotizacion' && <Cotizacion />}
              {seccionActual === 'AbonosVentas' && <AbonosVentas />}
              {seccionActual === 'programacion' && <ProgramacionActividades />}
              {seccionActual === 'ordenes' && <OrdenesServicio usuario={sesion?.usuario} />}
              {seccionActual === 'usuarios' && <GestionUsuarios usuario={sesion?.usuario} />}
              {seccionActual === 'roles' && <GestionRolesPermisos />}
            </>
          )}
        </main>
      </div>

      <Modal
        open={mostrarLicencias}
        onClose={() => setMostrarLicencias(false)}
        title="Licencias de software"
        subtitle="Información del producto y de las tecnologías utilizadas."
        icon={Scale}
        size="lg"
        footer={
          <Button variant="primary" onClick={() => setMostrarLicencias(false)}>
            Entendido
          </Button>
        }
      >
        <div className="mca-licenses">
          <section className="mca-license-product">
            <div className="mca-license-product__eyebrow">PRODUCTO MCA</div>
            <h3>Sistema de Gestión Operativa MCA</h3>
            <p>
              Software propietario desarrollado in-house. Según la ficha técnica, cuenta con
              licencia privada para Eléctricos MCA S.A.S.
            </p>
            <div className="mca-license-product__meta">
              <span><strong>Versión:</strong> 1.0.0</span>
              <span><strong>Código:</strong> ADSO-3256538-MCA</span>
              <span><strong>Esquema:</strong> licencia privada propietaria</span>
            </div>
          </section>

          <section>
            <h3 className="mca-licenses__heading">Licencias de terceros</h3>
            <p className="mca-licenses__note">
              Las dependencias conservan sus propios términos de licencia; la licencia privada del
              producto no los reemplaza.
            </p>
            <div className="mca-licenses__list">
              {LICENCIAS_DEPENDENCIAS.map((item) => (
                <div className="mca-license-row" key={item.nombre}>
                  <div>
                    <strong>{item.nombre}</strong>
                    <span>{item.licencia}</span>
                  </div>
                  <a href={item.url} target="_blank" rel="noreferrer">
                    Ver licencia
                  </a>
                </div>
              ))}
            </div>
          </section>
          <p className="mca-licenses__source">
            Datos del producto basados en la ficha técnica de software MCA. Consulta los archivos
            package.json y los avisos de cada dependencia para el inventario completo.
          </p>
        </div>
      </Modal>

    </div>
  );
}

export default Dashboard;
