import { useMemo, useState } from 'react';
import {
  Banknote,
  CircleDollarSign,
  Clock3,
  Coins,
  Download,
  History,
  Plus,
  ReceiptText,
  Wallet,
} from 'lucide-react';

import { AccionesFila } from '../../../shared/components/AccionesFila.jsx';
import { apiRequest } from '../../../shared/api.js';
import { useApiData } from '../../../shared/useApiData.js';
import { EstadoToggle, ESTADOS } from '../../../shared/components/EstadoToggle.jsx';
import { claseFilaEstado } from '../../../shared/utils/estadosFila.js';
import {
  Badge,
  Button,
  Combobox,
  ConfirmDialog,
  DetailGrid,
  DetailItem,
  EmptyState,
  Field,
  KpiCard,
  Modal,
  PageHeader,
  PageShell,
  Panel,
  SearchInput,
  Toast,
  useToast,
} from '../../../shared/components/ui.jsx';
import {
  fechaISO,
  formatearFecha,
  formatearMoneda,
} from '../../../shared/services/base.js';
import { formatearHora12 } from '../../../shared/services/catalogos.js';
import {
  METODOS_PAGO,
  ABONO_MINIMO_PORCENTAJE,
  buscarCuentas,
  fechaPagoFutura,
  minimoAbonoInicial,
  resumenPagos,
} from '../../../shared/services/pagosService.js';

const horaActual = () => {
  const ahora = new Date();
  return `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
};

// La cotización llega con su marca de creación en ISO (UTC); se muestra el día
// y la hora exactos ya convertidos a la hora local.
const formatearGeneracionCotizacion = (iso) => {
  if (!iso) return null;
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return null;
  const fechaLocal = `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
  const horaLocal = `${String(fecha.getHours()).padStart(2, '0')}:${String(fecha.getMinutes()).padStart(2, '0')}`;
  return `${formatearFecha(fechaLocal)} · ${formatearHora12(horaLocal)}`;
};

// Vencida: la fecha de vencimiento de la cotización ya pasó.
const cuentaVencida = (cuenta) => Boolean(cuenta.fechaVencimiento) && cuenta.fechaVencimiento < fechaISO();

const FORMULARIO_PAGO = () => ({
  cotizacionId: '',
  monto: '',
  metodo: 'Efectivo',
  fecha: fechaISO(),
  hora: horaActual(),
  referencia: '',
  nota: '',
});

const escaparCsv = (valor) => `"${String(valor ?? '').replace(/"/g, '""')}"`;

// El campo de monto acepta separadores de miles (1.500.000) y decimales con
// coma (1.500.000,50): se formatea en tiempo real mientras se escribe.
// Los puntos siempre son separadores de miles; la coma separa los decimales.
const normalizarEntradaMonto = (valor) => {
  const limpio = String(valor ?? '').replace(/[^\d,.]/g, '');
  if (!limpio) return '';
  const [primero, ...resto] = limpio.split(',');
  const entera = primero.replace(/\./g, '').replace(/\D/g, '');
  const miles = entera ? entera.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';
  const decimales = resto.join('').replace(/\D/g, '').slice(0, 2);
  return decimales ? `${miles},${decimales}` : miles;
};

const montoNumerico = (valor) => {
  const limpio = String(valor ?? '').replace(/\./g, '').replace(',', '.');
  return Number(limpio);
};

export default function AbonosVentas() {
  const {
    data: cuentas,
    error,
    loading,
    reload: cargarCuentas,
  } = useApiData(() => apiRequest('/pagos/cuentas'), [], { intervaloMs: 20000 });

  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('Todas');
  const [criterioOrden, setCriterioOrden] = useState('movimiento');

  const [detalleClave, setDetalleClave] = useState(null);
  const [modalPago, setModalPago] = useState(false);
  const [modoPago, setModoPago] = useState('crear');
  const [pagoEditando, setPagoEditando] = useState(null);
  const [formPago, setFormPago] = useState(FORMULARIO_PAGO);
  const [erroresPago, setErroresPago] = useState({});
  const [pagoEliminar, setPagoEliminar] = useState(null);
  const [pagoAnular, setPagoAnular] = useState(null);

  const { toast, notify, close } = useToast();

  const filtradas = useMemo(() => {
    let base = buscarCuentas(busqueda, cuentas);
    if (filtroEstado === 'Históricas') {
      base = base.filter((cuenta) => cuenta.esHistorica);
    } else if (filtroEstado !== 'Todas') {
      base = base.filter((cuenta) => !cuenta.esHistorica && cuenta.estado === filtroEstado);
    }
    const copia = [...base];
    switch (criterioOrden) {
      case 'generacion':
        return copia.sort((a, b) => (
          String(b.fechaGeneracion || b.fecha || '').localeCompare(String(a.fechaGeneracion || a.fecha || ''))
          || String(b.cotizacionId).localeCompare(String(a.cotizacionId))
        ));
      case 'monto':
        return copia.sort((a, b) => (
          Number(b.montoTotal) - Number(a.montoTotal)
          || String(b.cotizacionId).localeCompare(String(a.cotizacionId))
        ));
      case 'estado':
        return copia.sort((a, b) => String(a.estado).localeCompare(String(b.estado)));
      default:
        return copia.sort((a, b) => (
          `${b.ultimoPago?.fecha || b.fecha || ''} ${b.ultimoPago?.hora || ''}`
            .localeCompare(`${a.ultimoPago?.fecha || a.fecha || ''} ${a.ultimoPago?.hora || ''}`)
          || String(b.cotizacionId).localeCompare(String(a.cotizacionId))
        ));
    }
  }, [cuentas, busqueda, filtroEstado, criterioOrden]);

  const resumen = useMemo(() => resumenPagos(cuentas), [cuentas]);
  const historicas = useMemo(
    () => cuentas.filter((cuenta) => cuenta.esHistorica).length,
    [cuentas],
  );

  const cuentaDetalle = useMemo(
    () => cuentas.find((cuenta) => cuenta.clave === detalleClave) || null,
    [cuentas, detalleClave],
  );

  const opcionesCuentas = useMemo(
    () => cuentas
      .filter((cuenta) => !cuenta.esHistorica && cuenta.saldo > 0 && !cuentaVencida(cuenta))
      .map((cuenta) => ({
        value: String(cuenta.cotizacionId),
        label: `${cuenta.cotizacionId} · ${cuenta.cliente}`,
        meta: `${cuenta.proyecto} · Saldo ${formatearMoneda(cuenta.saldo, 'COP')}`,
        search: `${cuenta.documento} ${cuenta.proyecto}`,
      })),
    [cuentas],
  );

  const cuentaFormulario = useMemo(() => {
    if (modoPago === 'editar' && pagoEditando) {
      const actual = cuentas.find(
        (cuenta) => String(cuenta.cotizacionId) === String(pagoEditando.cotizacionId),
      );
      if (actual) return actual;

      const snapshot = pagoEditando.cotizacion || {};
      const montoTotal = Number(snapshot.montoTotal) || 0;
      return {
        clave: `HIS:${pagoEditando.cotizacionId}`,
        cotizacionId: pagoEditando.cotizacionId,
        cliente: snapshot.cliente || 'Cliente',
        documento: snapshot.documento || '',
        proyecto: snapshot.proyecto || '',
        montoTotal,
        abonado: pagoEditando.monto,
        saldo: Math.max(0, montoTotal - pagoEditando.monto),
        pagos: [pagoEditando],
        esHistorica: true,
      };
    }

    return cuentas.find(
      (cuenta) => String(cuenta.cotizacionId) === String(formPago.cotizacionId),
    ) || null;
  }, [modoPago, pagoEditando, cuentas, formPago.cotizacionId]);

  const disponibleFormulario = useMemo(() => {
    if (modoPago === 'editar' && pagoEditando) {
      if (cuentaFormulario?.pagos) {
        const otros = cuentaFormulario.pagos
          .filter((pago) => String(pago.id) !== String(pagoEditando.id))
          .reduce((total, pago) => total + pago.monto, 0);
        return Math.max(0, (cuentaFormulario.montoTotal || 0) - otros);
      }
      return Math.max(0, (pagoEditando.cotizacion?.montoTotal || 0) - pagoEditando.monto);
    }
    return cuentaFormulario?.saldo || 0;
  }, [modoPago, pagoEditando, cuentaFormulario]);

  // El abono inicial exige el 30% del total; después se puede abonar cualquier monto hasta el saldo.
  const minimoInicial = minimoAbonoInicial(cuentaFormulario);
  const primerAbono = modoPago === 'crear' && Number(cuentaFormulario?.abonado || 0) <= 0;

  const abrirRegistrar = (cuenta = null) => {
    if (cuenta && cuenta.saldo <= 0) {
      notify('info', 'Cuenta liquidada', `${cuenta.cotizacionId} no tiene saldo pendiente.`);
      return;
    }
    if (cuenta && cuentaVencida(cuenta)) {
      notify('error', 'Cotización vencida', `${cuenta.cotizacionId} pasó su vigencia y no admite abonos.`);
      return;
    }

    setModoPago('crear');
    setPagoEditando(null);
    setErroresPago({});
    setFormPago({
      ...FORMULARIO_PAGO(),
      cotizacionId: cuenta ? String(cuenta.cotizacionId) : '',
      // Siempre se ofrece el 30% del total, sin pasar del saldo pendiente.
      monto: cuenta
        ? normalizarEntradaMonto(String(Math.min(minimoAbonoInicial(cuenta), Number(cuenta.saldo) || 0)))
        : '',
    });
    setDetalleClave(null);
    setModalPago(true);
  };

  const abrirEditarPago = (pago) => {
    setModoPago('editar');
    setPagoEditando(pago);
    setErroresPago({});
    setFormPago({
      cotizacionId: String(pago.cotizacionId),
      monto: normalizarEntradaMonto(String(pago.monto)),
      metodo: pago.metodo,
      fecha: pago.fecha,
      hora: pago.hora,
      referencia: pago.referencia,
      nota: pago.nota,
    });
    setModalPago(true);
  };

  const cerrarModalPago = () => {
    setModalPago(false);
    setPagoEditando(null);
    setErroresPago({});
  };

  // El backend aprueba la cotización sola al cubrir el 30%; aquí se informa el resultado.
  const avisarAprobacion = (aprobacion, cotizacionId) => {
    if (!aprobacion) return;
    if (aprobacion.aprobada) {
      notify(
        'success',
        'Cotización aprobada automáticamente',
        `Se cubrió el ${ABONO_MINIMO_PORCENTAJE}% del total (${formatearMoneda(
          aprobacion.minimo,
          'COP',
        )}) en ${cotizacionId}. Quedó Aprobada y se descontaron sus materiales.`,
      );
      return;
    }
    if (aprobacion.bloqueadas?.length) {
      notify(
        'warning',
        'El abono sí se guardó, pero no se pudo aprobar',
        `${cotizacionId} sigue Pendiente por inventario: ${aprobacion.bloqueadas.join('; ')}.`,
      );
    }
  };

  // Validación del monto en tiempo real: se reutiliza mientras se escribe y al guardar.
  const validarMontoPago = (valor) => {
    const monto = montoNumerico(valor);
    if (!String(valor || '').trim()) return 'Ingresa un monto mayor que cero.';
    if (!Number.isFinite(monto) || monto <= 0) return 'Ingresa un monto mayor que cero.';
    if (monto > disponibleFormulario + 0.01) {
      return `El monto supera el disponible (${formatearMoneda(disponibleFormulario, 'COP')}).`;
    }
    if (primerAbono && monto + 0.01 < minimoInicial) {
      return `El primer abono debe ser mínimo ${formatearMoneda(minimoInicial, 'COP')} (${ABONO_MINIMO_PORCENTAJE}% del total).`;
    }
    return undefined;
  };

  const handleGuardarPago = async (event) => {
    event.preventDefault();

    const monto = montoNumerico(formPago.monto);
    const nuevosErrores = {};

    if (modoPago === 'crear' && !formPago.cotizacionId) {
      nuevosErrores.cotizacionId = 'Selecciona la cotización que recibe el abono.';
    }
    const errorMonto = validarMontoPago(formPago.monto);
    if (errorMonto) nuevosErrores.monto = errorMonto;
    if (!formPago.metodo) nuevosErrores.metodo = 'Selecciona el método de pago.';
    if (!formPago.fecha) nuevosErrores.fecha = 'Selecciona la fecha del pago.';
    if (formPago.fecha && fechaPagoFutura(formPago.fecha)) {
      nuevosErrores.fecha = 'La fecha del pago debe ser hoy o anterior.';
    }
    if (!formPago.hora) nuevosErrores.hora = 'Indica la hora del pago.';

    setErroresPago(nuevosErrores);
    if (Object.keys(nuevosErrores).length > 0) {
      return;
    }

    try {
      if (modoPago === 'editar') {
        const pagoEditado = await apiRequest(`/pagos/${encodeURIComponent(pagoEditando.id)}`, {
          method: 'PUT',
          body: {
            monto,
            metodo: formPago.metodo,
            fecha: formPago.fecha,
            hora: formPago.hora,
            referencia: formPago.referencia.trim(),
            nota: formPago.nota.trim(),
          },
        });
        notify(
          'success',
          'Abono actualizado',
          `${pagoEditando.id} · ${formatearMoneda(monto, 'COP')} en ${pagoEditando.cotizacionId}.`,
        );
        avisarAprobacion(pagoEditado?.aprobacion, pagoEditando.cotizacionId);
      } else {
        const pago = await apiRequest('/pagos', {
          method: 'POST',
          body: {
            cotizacionId: formPago.cotizacionId,
            monto,
            metodo: formPago.metodo,
            fecha: formPago.fecha,
            hora: formPago.hora,
            referencia: formPago.referencia.trim(),
            nota: formPago.nota.trim(),
          },
        });
        notify(
          'success',
          'Abono registrado',
          `${pago.id} · ${formatearMoneda(monto, 'COP')} aplicado a ${pago.cotizacionId}.`,
        );
        avisarAprobacion(pago?.aprobacion, pago.cotizacionId);
      }
      await cargarCuentas();
      cerrarModalPago();
    } catch (error) {
      notify('error', 'No se pudo guardar el abono', error.message);
    }
  };

  const confirmarEliminarPago = async () => {
    if (!pagoEliminar) return;
    try {
      await apiRequest(`/pagos/${encodeURIComponent(pagoEliminar.id)}`, { method: 'DELETE' });
      await cargarCuentas();
      notify(
        'success',
        'Abono eliminado',
        `${pagoEliminar.id} fue eliminado. El saldo de la cotización se recalculó.`,
      );
    } catch (error) {
      notify('error', 'No se pudo eliminar el abono', error.message);
    } finally {
      setPagoEliminar(null);
    }
  };

  const confirmarAnularPago = async () => {
    if (!pagoAnular) return;
    try {
      await apiRequest(`/pagos/${encodeURIComponent(pagoAnular.id)}/anular`, { method: 'PATCH' });
      await cargarCuentas();
      notify(
        'success',
        'Abono anulado',
        `${pagoAnular.id} quedó anulado. Dejó de contar en el saldo de ${pagoAnular.cotizacionId} y su registro se conserva en el historial.`,
      );
    } catch (error) {
      notify('error', 'No se pudo anular el abono', error.message);
    } finally {
      setPagoAnular(null);
    }
  };

  const exportarReporte = () => {
    const filas = [[
      'Cotización',
      'Cliente',
      'Documento',
      'Proyecto',
      'Facturado',
      'Abonado',
      'Saldo',
      'Estado',
      'ID pago',
      'Fecha pago',
      'Hora',
      'Método',
      'Referencia',
      'Nota',
    ]];

    filtradas.forEach((cuenta) => {
      if (cuenta.pagos.length === 0) {
        filas.push([
          cuenta.cotizacionId,
          cuenta.cliente,
          cuenta.documento,
          cuenta.proyecto,
          cuenta.montoTotal,
          cuenta.abonado,
          cuenta.saldo,
          cuenta.estado,
          '',
          '',
          '',
          '',
          '',
          '',
        ]);
        return;
      }

      cuenta.pagos.forEach((pago) => {
        filas.push([
          cuenta.cotizacionId,
          cuenta.cliente,
          cuenta.documento,
          cuenta.proyecto,
          cuenta.montoTotal,
          cuenta.abonado,
          cuenta.saldo,
          cuenta.estado,
          pago.id,
          pago.fecha,
          pago.hora,
          pago.metodo,
          pago.referencia,
          pago.nota,
        ]);
      });
    });

    const contenido = `\uFEFF${filas.map((fila) => fila.map(escaparCsv).join(';')).join('\r\n')}`;
    const blob = new Blob([contenido], { type: 'text/csv;charset=utf-8;' });
    const enlace = document.createElement('a');
    enlace.href = URL.createObjectURL(blob);
    enlace.download = `Abonos_Ventas_${fechaISO()}.csv`;
    enlace.click();
    URL.revokeObjectURL(enlace.href);

    notify('info', 'Reporte exportado', `${filtradas.length} cuentas incluidas en el archivo CSV.`);
  };

  const aplicarPorcentaje = (porcentaje) => {
    const valor = porcentaje === 1
      ? disponibleFormulario
      : Math.round(disponibleFormulario * porcentaje);
    setFormPago((prev) => ({ ...prev, monto: normalizarEntradaMonto(String(valor)) }));
    setErroresPago((prev) => ({ ...prev, monto: undefined }));
  };

  // El 30% del total se ofrece siempre, topado al saldo que quede disponible.
  const montoSugerido = Math.min(minimoInicial, disponibleFormulario);

  const aplicarMinimoInicial = () => {
    setFormPago((prev) => ({ ...prev, monto: normalizarEntradaMonto(String(montoSugerido)) }));
    setErroresPago((prev) => ({ ...prev, monto: undefined }));
  };

  return (
    <PageShell>
      {error && <p role="alert" style={{ color: '#b91c1c' }}>No se pudieron cargar los pagos desde la API: {error}</p>}
      {loading && <p role="status">Cargando pagos desde la API...</p>}
      <PageHeader
        eyebrow="Abonos y Ventas"
        title="Abonos y Ventas"
        subtitle="Controla los pagos recibidos, el saldo de cada cotización y el historial incluso de cotizaciones eliminadas."
        icon={Coins}
        actions={
          <Button variant="primary" icon={Plus} onClick={() => abrirRegistrar()}>
            Registrar abono
          </Button>
        }
      />

      <div className="mca-kpis">
        <KpiCard
          label="Total facturado"
          value={formatearMoneda(resumen.facturado, 'COP')}
          hint={`${cuentas.length} cuentas registradas`}
          icon={ReceiptText}
          tone="info"
        />
        <KpiCard
          label="Total abonado"
          value={formatearMoneda(resumen.abonado, 'COP')}
          hint={`${resumen.liquidadas} cuentas liquidadas`}
          icon={CircleDollarSign}
          tone="success"
        />
        <KpiCard
          label="Saldo por cobrar"
          value={formatearMoneda(resumen.saldo, 'COP')}
          hint={`${resumen.parciales} en abono parcial`}
          icon={Clock3}
          tone="warning"
        />
        <KpiCard
          label="Cuentas activas"
          value={cuentas.length - historicas}
          hint={`${resumen.pendientes} pendientes · ${historicas} históricas`}
          icon={Wallet}
          tone="yellow"
        />
      </div>

      <Panel
        title="Cuentas de abonos"
        subtitle={`${filtradas.length} de ${cuentas.length} cuentas`}
        actions={
          <>
            <SearchInput
              value={busqueda}
              onChange={setBusqueda}
              placeholder="Buscar por ID de cotización, ID de pago, cliente o proyecto..."
            />
            <select
              className="mca-select"
              style={{ width: 170 }}
              value={filtroEstado}
              onChange={(event) => setFiltroEstado(event.target.value)}
              aria-label="Filtrar cuentas por estado"
            >
              <option value="Todas">Todos los estados</option>
              {ESTADOS.pago.map((estado) => (
                <option key={estado.nombre} value={estado.nombre}>
                  {estado.nombre}
                </option>
              ))}
              <option value="Históricas">Históricas</option>
            </select>
            <select
              className="mca-select"
              style={{ width: 190 }}
              value={criterioOrden}
              onChange={(event) => setCriterioOrden(event.target.value)}
              aria-label="Ordenar cuentas de abonos"
            >
              <option value="movimiento">Último movimiento primero</option>
              <option value="generacion">Por fecha de generación</option>
              <option value="monto">Por monto (mayor primero)</option>
              <option value="estado">Por estado</option>
            </select>
            <Button icon={Download} onClick={exportarReporte} disabled={filtradas.length === 0}>
              Exportar
            </Button>
          </>
        }
        flush
      >
        <div className="mca-table-wrap">
          <table className="mca-table mca-table--payments">
            <thead>
              <tr>
                <th>Cotización</th>
                <th>Cliente / Proyecto</th>
                <th className="is-number">Facturado</th>
                <th className="is-number">Abonado</th>
                <th className="is-number">Saldo</th>
                <th>Estado</th>
                <th>Último movimiento</th>
                <th className="mca-center">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.length === 0 ? (
                <tr>
                  <td colSpan={8} className="mca-table__empty">
                    <EmptyState
                      icon={Coins}
                      title="Sin cuentas para mostrar"
                      message="Ajusta los filtros o registra un abono sobre una cotización aprobada."
                      action={
                        <Button size="sm" icon={Plus} onClick={() => abrirRegistrar()}>
                          Registrar abono
                        </Button>
                      }
                    />
                  </td>
                </tr>
              ) : (
                filtradas.map((cuenta) => (
                  <tr
                    key={cuenta.clave}
                    className={claseFilaEstado(cuenta.estado, 'pago')}
                  >
                    <td className="is-nowrap">
                      <div className="mca-row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                        <Badge tone="yellow">{cuenta.cotizacionId}</Badge>
                        {cuenta.esHistorica && <Badge tone="danger">Histórica</Badge>}
                        {cuentaVencida(cuenta) && <Badge tone="danger">Vencida</Badge>}
                      </div>
                    </td>
                    <td>
                      <div className="is-primary">{cuenta.cliente}</div>
                      <div className="mca-soft" style={{ fontSize: 11, marginTop: 2 }}>
                        {cuenta.proyecto || 'Sin proyecto'}
                        {cuenta.documento ? ` · ${cuenta.documento}` : ''}
                      </div>
                    </td>
                    <td className="is-number">{formatearMoneda(cuenta.montoTotal, 'COP')}</td>
                    <td className="is-number mca-strong">
                      {formatearMoneda(cuenta.abonado, 'COP')}
                    </td>
                    <td className="is-number">
                      <span className={cuenta.saldo > 0 ? 'mca-yellow mca-strong' : 'mca-muted'}>
                        {formatearMoneda(cuenta.saldo, 'COP')}
                      </span>
                    </td>
                    <td>
                      <EstadoToggle
                        estado={cuenta.estado}
                        estados={ESTADOS.pago}
                        width={118}
                        bloqueado
                        motivo="Depende solo de los abonos: se recalcula al registrar o eliminar un pago."
                      />
                    </td>
                    <td className="is-nowrap">
                      {cuenta.ultimoPago ? (
                        <>
                          <div className="is-primary" style={{ fontSize: 12 }}>
                            {formatearFecha(cuenta.ultimoPago.fecha)}
                          </div>
                          <div className="mca-soft" style={{ fontSize: 11, marginTop: 2 }}>
                            {cuenta.ultimoPago.metodo} · {formatearHora12(cuenta.ultimoPago.hora)}
                          </div>
                        </>
                      ) : (
                        <span className="mca-muted">Sin abonos</span>
                      )}
                    </td>
                    <td className="mca-center">
                      <div className="mca-row" style={{ justifyContent: 'center', gap: 6, flexWrap: 'nowrap' }}>
                        <button
                          type="button"
                          className="mca-icon-btn"
                          title={cuenta.esHistorica
                            ? 'Cotización eliminada'
                            : cuentaVencida(cuenta)
                              ? 'Cotización vencida: no admite abonos'
                              : 'Registrar abono'}
                          onClick={() => abrirRegistrar(cuenta)}
                          disabled={cuenta.esHistorica || cuenta.saldo <= 0 || cuentaVencida(cuenta)}
                          style={{
                            opacity: cuenta.esHistorica || cuenta.saldo <= 0 || cuentaVencida(cuenta) ? 0.35 : 1,
                            cursor: cuenta.esHistorica || cuenta.saldo <= 0 || cuentaVencida(cuenta) ? 'not-allowed' : 'pointer',
                          }}
                        >
                          <Plus size={15} strokeWidth={1.9} />
                        </button>
                        <AccionesFila onVer={() => setDetalleClave(cuenta.clave)} />
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Panel>

      <Modal
        open={Boolean(cuentaDetalle)}
        onClose={() => setDetalleClave(null)}
        title={`Cuenta ${cuentaDetalle?.cotizacionId || ''}`}
        subtitle={cuentaDetalle ? `${cuentaDetalle.cliente} · ${cuentaDetalle.proyecto || 'Sin proyecto'}` : ''}
        icon={History}
        size="lg"
        footer={
          cuentaDetalle && (
            <>
              <Button onClick={() => setDetalleClave(null)}>Cerrar</Button>
              {!cuentaDetalle.esHistorica && cuentaDetalle.saldo > 0 && !cuentaVencida(cuentaDetalle) && (
                <Button variant="primary" icon={Plus} onClick={() => abrirRegistrar(cuentaDetalle)}>
                  Registrar abono
                </Button>
              )}
            </>
          )
        }
      >
        {cuentaDetalle && (
          <div className="mca-stack">
            {cuentaDetalle.esHistorica && (
              <div className="mca-notice is-warning">
                <div>
                  <strong>Cotización eliminada.</strong> El historial de pagos se conserva y la cuenta
                  sigue siendo localizable por su ID desde el buscador.
                </div>
              </div>
            )}

            {cuentaVencida(cuentaDetalle) && (
              <div className="mca-notice is-danger">
                <div>
                  <strong>Cotización vencida.</strong> Pasó su vigencia y no admite abonos nuevos;
                  los abonos existentes se conservan.
                </div>
              </div>
            )}

            <DetailGrid>
              <DetailItem label="Cliente">{cuentaDetalle.cliente}</DetailItem>
              <DetailItem label="Documento">{cuentaDetalle.documento || '—'}</DetailItem>
              <DetailItem label="Proyecto" full>{cuentaDetalle.proyecto || '—'}</DetailItem>
              <DetailItem label="Facturado">
                {formatearMoneda(cuentaDetalle.montoTotal, 'COP')}
              </DetailItem>
              <DetailItem label="Abonado">
                <span className="mca-strong">{formatearMoneda(cuentaDetalle.abonado, 'COP')}</span>
              </DetailItem>
              <DetailItem label="Saldo pendiente">
                <span className={cuentaDetalle.saldo > 0 ? 'mca-yellow mca-strong' : 'mca-strong'}>
                  {formatearMoneda(cuentaDetalle.saldo, 'COP')}
                </span>
              </DetailItem>
              <DetailItem label="Estado de la cuenta">
                <EstadoToggle estado={cuentaDetalle.estado} estados={ESTADOS.pago} width={118} />
              </DetailItem>
              <DetailItem label="Estado de la cotización">
                {cuentaDetalle.cotizacionEstado || '—'}
              </DetailItem>
              <DetailItem label="Cotización generada">
                {formatearGeneracionCotizacion(cuentaDetalle.fechaGeneracion)
                  || (cuentaDetalle.fecha ? formatearFecha(cuentaDetalle.fecha) : '—')}
              </DetailItem>
              <DetailItem label="Abonos registrados">{cuentaDetalle.pagos.length}</DetailItem>
            </DetailGrid>

            <div>
              <h3 className="mca-panel__title" style={{ fontSize: 13, marginBottom: 10 }}>
                Historial de abonos
              </h3>

              {cuentaDetalle.pagos.length === 0 ? (
                <div className="mca-notice is-info">
                  <div>Esta cuenta todavía no registra abonos.</div>
                </div>
              ) : (
                <div className="mca-table-wrap">
                  <table className="mca-table mca-table--payment-history">
                    <thead>
                      <tr>
                        <th>ID pago</th>
                        <th>Fecha / hora</th>
                        <th>Método</th>
                        <th>Referencia</th>
                        <th className="is-number">Monto</th>
                        <th className="mca-center">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cuentaDetalle.pagos.map((pago) => (
                        <tr key={pago.id}>
                          <td className="is-nowrap">
                            <div className="mca-row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                              <Badge tone="info">{pago.id}</Badge>
                              {pago.estado === 'Anulado' && <Badge tone="danger">Anulado</Badge>}
                            </div>
                          </td>
                          <td className="is-nowrap">
                            <div className="is-primary" style={{ fontSize: 12 }}>
                              {formatearFecha(pago.fecha)}
                            </div>
                            <div className="mca-soft" style={{ fontSize: 11, marginTop: 2 }}>
                              {formatearHora12(pago.hora)}
                            </div>
                          </td>
                          <td>{pago.metodo}</td>
                          <td>
                            <div>{pago.referencia || '—'}</div>
                            {pago.nota && (
                              <div className="mca-soft" style={{ fontSize: 11, marginTop: 2 }}>
                                {pago.nota}
                              </div>
                            )}
                          </td>
                          <td className="is-number mca-strong">
                            {formatearMoneda(pago.monto, 'COP')}
                          </td>
                          <td className="mca-center">
                            <AccionesFila
                              onEditar={pago.estado === 'Anulado' ? undefined : () => abrirEditarPago(pago)}
                              onAnular={pago.estado === 'Anulado' ? undefined : () => setPagoAnular(pago)}
                              onEliminar={() => setPagoEliminar(pago)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={modalPago}
        onClose={cerrarModalPago}
        title={modoPago === 'editar' ? 'Editar abono' : 'Registrar abono'}
        subtitle={
          modoPago === 'editar'
            ? `Actualiza los datos del pago ${pagoEditando?.id || ''}.`
            : 'Selecciona la cotización y registra el pago recibido.'
        }
        icon={Banknote}
        footer={
          <Button variant="primary" type="submit" form="form-abono">
            {modoPago === 'editar' ? 'Guardar cambios' : 'Registrar abono'}
          </Button>
        }
      >
        <form id="form-abono" className="mca-form-grid" onSubmit={handleGuardarPago} noValidate>
          {modoPago === 'crear' && (
            <Field
              label="Cotización"
              required
              full
              error={erroresPago.cotizacionId}
              hint="Solo se listan cotizaciones aprobadas con saldo pendiente."
            >
              <Combobox
                value={formPago.cotizacionId}
                onChange={(valor) => {
                  setFormPago((prev) => ({ ...prev, cotizacionId: valor }));
                  setErroresPago((prev) => ({ ...prev, cotizacionId: undefined, monto: undefined }));
                }}
                options={opcionesCuentas}
                placeholder="Buscar por ID, cliente o documento..."
                emptyText="No hay cuentas con saldo pendiente"
              />
            </Field>
          )}

          {cuentaFormulario && (
            <div className="mca-field mca-field--full">
              <div className="mca-notice is-info">
                <div>
                  <strong>{cuentaFormulario.cliente}</strong>
                  {cuentaFormulario.documento ? ` · ${cuentaFormulario.documento}` : ''}
                  <br />
                  {cuentaFormulario.proyecto || 'Sin proyecto'}
                  <br />
                  Facturado {formatearMoneda(cuentaFormulario.montoTotal, 'COP')} · Abonado{' '}
                  {formatearMoneda(cuentaFormulario.abonado, 'COP')} ·{' '}
                  <strong>Disponible {formatearMoneda(disponibleFormulario, 'COP')}</strong>
                </div>
              </div>
            </div>
          )}

          <Field
            label="Monto del abono"
            required
            error={erroresPago.monto}
            hint={
              primerAbono
                ? `Abono inicial: mínimo ${formatearMoneda(minimoInicial, 'COP')} (${ABONO_MINIMO_PORCENTAJE}% del total). Disponible ${formatearMoneda(disponibleFormulario, 'COP')}.`
                : `Disponible para aplicar: ${formatearMoneda(disponibleFormulario, 'COP')}. Referencia del ${ABONO_MINIMO_PORCENTAJE}% del total: ${formatearMoneda(minimoInicial, 'COP')}.`
            }
          >
            <input
              className="mca-input"
              type="text"
              inputMode="decimal"
              value={formPago.monto}
              onChange={(evento) => {
                const formateado = normalizarEntradaMonto(evento.target.value);
                setFormPago((prev) => ({ ...prev, monto: formateado }));
                setErroresPago((prev) => ({ ...prev, monto: validarMontoPago(formateado) }));
              }}
              placeholder={normalizarEntradaMonto(String(montoSugerido))}
            />
            <div className="mca-row" style={{ gap: 6, marginTop: 6 }}>
              <Button size="sm" variant="ghost" onClick={aplicarMinimoInicial}>
                {ABONO_MINIMO_PORCENTAJE}% del total ({formatearMoneda(montoSugerido, 'COP')})
              </Button>
              <Button size="sm" variant="ghost" onClick={() => aplicarPorcentaje(1)}>
                Saldo total ({formatearMoneda(disponibleFormulario, 'COP')})
              </Button>
            </div>
          </Field>

          <Field label="Método de pago" required error={erroresPago.metodo}>
            <select
              className="mca-select"
              value={formPago.metodo}
              onChange={(event) => setFormPago((prev) => ({ ...prev, metodo: event.target.value }))}
            >
              {METODOS_PAGO.map((metodo) => (
                <option key={metodo} value={metodo}>
                  {metodo}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label="Fecha del pago"
            required
            error={erroresPago.fecha}
            hint="Se registra el día en que se recibió el dinero: hoy o una fecha anterior."
          >
            <input
              className="mca-input"
              type="date"
              max={fechaISO()}
              value={formPago.fecha}
              onChange={(event) => {
                setFormPago((prev) => ({ ...prev, fecha: event.target.value }));
                setErroresPago((prev) => ({ ...prev, fecha: undefined }));
              }}
            />
          </Field>

          <Field label="Hora del pago" required error={erroresPago.hora}>
            <input
              className="mca-input"
              type="time"
              value={formPago.hora}
              onChange={(event) => {
                setFormPago((prev) => ({ ...prev, hora: event.target.value }));
                setErroresPago((prev) => ({ ...prev, hora: undefined }));
              }}
            />
          </Field>

          <Field label="Referencia" full hint="Número de transacción, comprobante o soporte del pago.">
            <input
              className="mca-input"
              type="text"
              value={formPago.referencia}
              onChange={(event) => setFormPago((prev) => ({ ...prev, referencia: event.target.value }))}
              placeholder="Ej. TRF-84920, comprobante Nequi..."
            />
          </Field>

          <Field label="Nota" full>
            <textarea
              className="mca-textarea"
              rows={2}
              value={formPago.nota}
              onChange={(event) => setFormPago((prev) => ({ ...prev, nota: event.target.value }))}
              placeholder="Observaciones del abono (opcional)"
            />
          </Field>

          <div className="mca-field mca-field--full">
            <div className="mca-notice is-info">
              <div>
                Primero se recibe la plata: la cotización solo se aprueba cuando el abono alcanza el{' '}
                {ABONO_MINIMO_PORCENTAJE}% del total. El estado de la cuenta (Pendiente, Abono parcial
                o Liquidado) se calcula automáticamente con la suma de los abonos registrados.
              </div>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pagoEliminar)}
        title="Eliminar abono"
        message={
          pagoEliminar
            ? `Se eliminará el abono ${pagoEliminar.id} por ${formatearMoneda(pagoEliminar.monto, 'COP')} de la cuenta ${pagoEliminar.cotizacionId}. El saldo pendiente se recalculará automáticamente.`
            : ''
        }
        confirmLabel="Eliminar abono"
        onCancel={() => setPagoEliminar(null)}
        onConfirm={confirmarEliminarPago}
      />

      <ConfirmDialog
        open={Boolean(pagoAnular)}
        title="Anular abono"
        message={
          pagoAnular
            ? `Se anulará el abono ${pagoAnular.id} por ${formatearMoneda(pagoAnular.monto, 'COP')} de la cuenta ${pagoAnular.cotizacionId}. Dejará de contar en el saldo y su registro quedará marcado como Anulado.`
            : ''
        }
        confirmLabel="Anular abono"
        onCancel={() => setPagoAnular(null)}
        onConfirm={confirmarAnularPago}
      />

      <Toast toast={toast} onClose={close} />
    </PageShell>
  );
}
