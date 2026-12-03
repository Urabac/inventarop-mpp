import React, { useState, useEffect } from "react";
import { 
  ShoppingBag, 
  Package, 
  CreditCard, 
  ArrowUpRight, 
  LayoutDashboard,
  LogOut,
  Edit,
  Trash2,
  Plus,
  Minus,
  X,
  DollarSign,
  Search,
  Printer,
  AlertTriangle,
  RefreshCw,
  Lock,
  Mail,
  ShieldCheck,
  RotateCcw,
  Clock,
  Coins,
  FileText
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// --- CONFIGURACIÓN DE FIREBASE ---
import { initializeApp } from "firebase/app";
import { getFirestore, collection, addDoc, updateDoc, deleteDoc, doc, setDoc, onSnapshot, writeBatch, increment, deleteField } from "firebase/firestore";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyDXvWnkdShjz__lIZKIZY2qaEhRrcp_gCo",
  authDomain: "atelier-536a6.firebaseapp.com",
  projectId: "atelier-536a6",
  storageBucket: "atelier-536a6.firebasestorage.app",
  messagingSenderId: "27237769110",
  appId: "1:27237769110:web:fd91605d39e3fb2e5547b7",
  measurementId: "G-MLL1DCD2ZE"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

const COLLECTION_INVENTARIO = "motopartes_pirueta_inventario";
const COLLECTION_VENTAS = "motopartes_pirueta_ventas";
const COLLECTION_DEVOLUCIONES = "motopartes_pirueta_devoluciones";
const COLLECTION_INTERCAMBIOS = "motopartes_pirueta_intercambios";
const COLLECTION_GASTOS = "motopartes_pirueta_gastos";
const COLLECTION_CONFIG = "motopartes_pirueta_configuracion";
const COLLECTION_AUDITORIA = "motopartes_pirueta_auditoria";
const COLLECTION_DANADOS = "motopartes_pirueta_danados";

// --- CONSTANTES Y UTILIDADES ---
const METODOS_PAGO = ["Efectivo", "Divisas", "Pago movil", "Transferencia"];
const TOLERANCIA = 0.01; // margen de redondeo en dólares

const necesitaReferencia = (metodo: string) => metodo === "Pago movil" || metodo === "Transferencia";
const fmtBs = (n: number) => (n || 0).toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const redondear = (n: number) => Number((n || 0).toFixed(2));
const escapeHtml = (s: any) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

// Resumen de métodos usados: "Efectivo + Pago movil" (solo cuenta los cobros, no los reembolsos)
const resumenMetodos = (pagos: any[]) =>
  Array.from(new Set(pagos.filter((p) => p.monto > 0).map((p) => p.metodo))).join(" + ");
const resumenReferencias = (pagos: any[]) =>
  pagos.filter((p) => p.monto > 0).map((p) => p.referencia).filter(Boolean).join(", ");

// Devuelve los pagos de una venta. Las ventas antiguas (sin "pagos") se convierten al nuevo formato.
const obtenerPagosVenta = (sale: any): any[] => {
  if (Array.isArray(sale.pagos)) return sale.pagos;
  const m = sale.metodoPago;
  return [{
    fecha: sale.fecha,
    tipo: "venta",
    metodo: m,
    monto: m === "Divisas" ? sale.totalDolares : sale.totalBs,
    montoDolares: sale.totalDolares,
    referencia: sale.referencia || ""
  }];
};

const sumaDolares = (pagos: any[]) => pagos.reduce((acc, p) => acc + (p.montoDolares || 0), 0);

// Muestra un pago en su moneda nativa (los reembolsos salen con signo negativo)
const fmtPago = (p: any) => {
  const abs = Math.abs(p.monto || 0);
  const txt = p.metodo === "Divisas" ? `$${abs.toFixed(2)}` : `${fmtBs(abs)} BS`;
  return p.monto < 0 ? `-${txt}` : txt;
};

// Monto en su moneda según el método ($ para Divisas, BS para el resto)
const fmtMonto = (metodo: string, monto: number) =>
  metodo === "Divisas" ? `$${(monto || 0).toFixed(2)}` : `${fmtBs(monto)} BS`;

// Lista de pagos de un intercambio. Los intercambios guardados antes tenían un solo "recibido" y un solo "entregado".
const pagosIntercambio = (it: any, lado: "recibidos" | "entregados"): any[] => {
  if (Array.isArray(it[lado])) return it[lado];
  const viejo = lado === "recibidos" ? it.recibido : it.entregado;
  return viejo ? [viejo] : [];
};

// "$50.00 (Divisas) + 20.000,00 BS (Pago movil · Ref: 4829)"
const textoPagosLista = (pagos: any[]) =>
  pagos.map((p) => `${fmtMonto(p.metodo, p.monto)} (${p.metodo}${p.referencia ? ` · Ref: ${p.referencia}` : ""})`).join(" + ");

// Dinero entregado/cobrado en una devolución. Las antiguas tenían un solo método; las nuevas una lista "pagos".
const textoLiquidacion = (liq: any) =>
  Array.isArray(liq?.pagos)
    ? textoPagosLista(liq.pagos)
    : `${fmtMonto(liq.metodo, liq.monto)} (${liq.metodo})`;
const totalLiquidacion = (liq: any) =>
  Array.isArray(liq?.pagos)
    ? (liq.pagos.length === 1 ? fmtMonto(liq.pagos[0].metodo, liq.pagos[0].monto) : `$${(liq.montoDolares || 0).toFixed(2)} (${fmtBs(liq.montoBs || 0)} BS equiv.)`)
    : fmtMonto(liq.metodo, liq.monto);

const fechaLocalTexto = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const etiquetaTipoPago = (tipo: string) =>
  tipo === "edicion" ? "Ajuste por edición"
  : tipo === "abono" ? "Abono"
  : tipo === "final" ? "Pago final"
  : tipo === "devolucion" ? "Reembolso"
  : tipo === "vuelto" ? "Vuelto entregado"
  : tipo === "cambio" ? "Cobro por cambio"
  : "Pago inicial";

// --- FORMULARIO REUTILIZABLE DE MÚLTIPLES MÉTODOS DE PAGO ---
function useFormularioPagos(inicial: string = "Efectivo") {
  const [metodos, setMetodos] = useState<string[]>([inicial]);
  const [montos, setMontos] = useState<Record<string, string>>({});
  const [refs, setRefs] = useState<Record<string, string>>({});
  // Segundo Pago móvil opcional (para ventas con dos bancos/referencias distintos)
  const [segundoPagoMovil, setSegundoPagoMovil] = useState(false);
  const [montoPagoMovil2, setMontoPagoMovil2] = useState("");
  const [refPagoMovil2, setRefPagoMovil2] = useState("");

  const toggleMetodo = (m: string) => {
    if (metodos.includes(m)) {
      if (metodos.length === 1) return; // siempre debe haber al menos uno
      setMetodos(metodos.filter((x) => x !== m));
      setMontos((p) => { const n = { ...p }; delete n[m]; return n; });
      setRefs((p) => { const n = { ...p }; delete n[m]; return n; });
      if (m === "Pago movil") {
        setSegundoPagoMovil(false);
        setMontoPagoMovil2("");
        setRefPagoMovil2("");
      }
    } else {
      setMetodos([...metodos, m]);
    }
  };
  const setMonto = (m: string, v: string) => setMontos((p) => ({ ...p, [m]: v }));
  const setRef = (m: string, v: string) => setRefs((p) => ({ ...p, [m]: v.replace(/\D/g, "").slice(0, 4) }));
  const agregarSegundoPagoMovil = () => setSegundoPagoMovil(true);
  const quitarSegundoPagoMovil = () => {
    setSegundoPagoMovil(false);
    setMontoPagoMovil2("");
    setRefPagoMovil2("");
  };
  const setRef2 = (v: string) => setRefPagoMovil2(v.replace(/\D/g, "").slice(0, 4));
  const reset = () => {
    setMetodos([inicial]);
    setMontos({});
    setRefs({});
    setSegundoPagoMovil(false);
    setMontoPagoMovil2("");
    setRefPagoMovil2("");
  };
  // Borra solo los montos escritos (se conservan los métodos elegidos)
  const resetMontos = () => {
    setMontos({});
    setMontoPagoMovil2("");
  };
  // Carga métodos, montos y referencias (para editar un registro)
  const cargar = (ms: string[], mo: Record<string, string>, rf: Record<string, string>) => {
    setMetodos(ms.length > 0 ? ms : [inicial]);
    setMontos(mo);
    setRefs(rf);
    setSegundoPagoMovil(false);
    setMontoPagoMovil2("");
    setRefPagoMovil2("");
  };

  return {
    metodos,
    montos,
    refs,
    segundoPagoMovil,
    montoPagoMovil2,
    refPagoMovil2,
    toggleMetodo,
    setMonto,
    setRef,
    agregarSegundoPagoMovil,
    quitarSegundoPagoMovil,
    setMontoPagoMovil2,
    setRef2,
    reset,
    resetMontos,
    cargar
  };
}
type FormPagos = ReturnType<typeof useFormularioPagos>;

function SelectorPagos({
  form,
  auto,
  objetivoDolares,
  objetivoBs,
  pagadoDolares = 0,
  tasa = 1,
  ocultarMetodo = null,
  titulo = "Método de pago",
  mostrarResumen = true,
  sugerirMonto = false,
  permitirSegundoPagoMovil = false,
  etiquetaTotal = "Total a cubrir",
  etiquetaPorPagar = "Monto por pagar"
}: {
  form: FormPagos;
  auto: boolean;
  objetivoDolares: number;
  objetivoBs: number;
  pagadoDolares?: number;
  tasa?: number;
  ocultarMetodo?: string | null;
  titulo?: string;
  mostrarResumen?: boolean;
  sugerirMonto?: boolean;
  permitirSegundoPagoMovil?: boolean;
  etiquetaTotal?: string;
  etiquetaPorPagar?: string;
}) {
  const porPagarDolares = Math.max(0, objetivoDolares - pagadoDolares);
  const mostrarResumenCalculo = mostrarResumen && (form.metodos.length > 1 || (permitirSegundoPagoMovil && form.segundoPagoMovil));
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <label className="block text-xs font-bold text-gray-600 uppercase">
          {titulo} <span className="normal-case font-medium text-gray-400">(puedes elegir varios)</span>
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {METODOS_PAGO.map((metodo) => (
            <button
              key={metodo}
              type="button"
              onClick={() => form.toggleMetodo(metodo)}
              className={cn(
                "py-2 px-3 text-xs font-bold rounded-xl border transition text-center cursor-pointer",
                form.metodos.includes(metodo) ? "bg-emerald-600 text-white border-emerald-600 shadow-sm" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
              )}
            >
              {metodo}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {form.metodos.map((m) => (
          <React.Fragment key={m}>
            <div className="p-3 bg-white rounded-xl border border-gray-200 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-gray-700">
                  {m === "Pago movil" && permitirSegundoPagoMovil && form.segundoPagoMovil ? "Pago movil #1" : m} {m === "Divisas" ? "($)" : "(BS)"}
                </span>
                {auto ? (
                  <span className="text-sm font-black text-gray-900">
                    {m === "Divisas" ? `$${objetivoDolares.toFixed(2)}` : `${fmtBs(objetivoBs)} BS`}
                  </span>
                ) : ocultarMetodo === m ? (
                  <span className="text-xs text-gray-400">Se calcula con el monto recibido</span>
                ) : (
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.montos[m] ?? ""}
                    onChange={(e) => form.setMonto(m, e.target.value)}
                    placeholder={sugerirMonto && form.metodos.length === 1 && !(permitirSegundoPagoMovil && form.segundoPagoMovil) ? (m === "Divisas" ? objetivoDolares : objetivoBs).toFixed(2) : "0.00"}
                    className="w-36 px-3 py-1.5 rounded-lg border border-gray-200 text-sm font-bold text-right bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                )}
              </div>
              {necesitaReferencia(m) && (
                <input
                  type="text"
                  maxLength={4}
                  value={form.refs[m] ?? ""}
                  onChange={(e) => form.setRef(m, e.target.value)}
                  placeholder="Referencia: últimos 4 dígitos (Ej: 4829)"
                  className="w-full px-3 py-1.5 rounded-lg border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              )}
              {m === "Pago movil" && permitirSegundoPagoMovil && !form.segundoPagoMovil && (
                <button
                  type="button"
                  onClick={form.agregarSegundoPagoMovil}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 hover:text-emerald-800 hover:underline pt-0.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Agregar otro Pago móvil
                </button>
              )}
            </div>

            {m === "Pago movil" && permitirSegundoPagoMovil && form.segundoPagoMovil && (
              <div className="p-3 bg-emerald-50/40 rounded-xl border border-emerald-200 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-emerald-900">Pago movil #2 (BS)</span>
                    <button
                      type="button"
                      onClick={form.quitarSegundoPagoMovil}
                      className="text-[11px] font-bold text-red-600 hover:underline cursor-pointer"
                    >
                      Quitar
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.montoPagoMovil2}
                    onChange={(e) => form.setMontoPagoMovil2(e.target.value)}
                    placeholder="0.00"
                    className="w-36 px-3 py-1.5 rounded-lg border border-emerald-200 text-sm font-bold text-right bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <input
                  type="text"
                  maxLength={4}
                  value={form.refPagoMovil2}
                  onChange={(e) => form.setRef2(e.target.value)}
                  placeholder="Referencia #2: últimos 4 dígitos (Ej: 7314)"
                  className="w-full px-3 py-1.5 rounded-lg border border-emerald-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      {mostrarResumenCalculo && (
        <>
          <p className="text-[11px] text-gray-500">
            Anota cuánto paga con cada método. Efectivo, Pago móvil y Transferencia se anotan en BS; Divisas en $.
          </p>
          <div className="p-3 bg-gray-50 rounded-xl border border-gray-200 space-y-1.5 text-xs">
            <div className="flex justify-between gap-3">
              <span className="font-bold text-gray-500 uppercase">{etiquetaTotal}</span>
              <span className="font-bold text-gray-800">${objetivoDolares.toFixed(2)} · {fmtBs(objetivoBs)} BS</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="font-bold text-gray-500 uppercase">Ya anotado</span>
              <span className="font-bold text-emerald-700">${pagadoDolares.toFixed(2)} · {fmtBs(pagadoDolares * tasa)} BS</span>
            </div>
            <div className="flex justify-between gap-3 border-t border-gray-200 pt-1.5">
              <span className="font-black text-gray-700 uppercase">{etiquetaPorPagar}</span>
              <span className="font-black text-amber-700">${porPagarDolares.toFixed(2)} · {fmtBs(porPagarDolares * tasa)} BS</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function FinancialDashboard(props: any) {
  const [user, setUser] = useState<any>(null);
  const [cargandoAuth, setCargandoAuth] = useState(true);
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [errorLogin, setErrorLogin] = useState("");

  const [currentSection, setCurrentSection] = useState("inicio");
  const [tasaBcv, setTasaBcv] = useState<number>(877.90);
  const [editandoTasa, setEditandoTasa] = useState(false);
  const [tempTasa, setTempTasa] = useState(tasaBcv.toString());
  const [cargandoBcv, setCargandoBcv] = useState(false);

  // Tasa DIVISA (manual)
  const [tasaDivisa, setTasaDivisa] = useState<number>(0);
  const [editandoDivisa, setEditandoDivisa] = useState(false);
  const [tempDivisa, setTempDivisa] = useState("0");

  const [products, setProducts] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [devoluciones, setDevoluciones] = useState<any[]>([]);

  // Intercambio interno (cambio de divisas / bolívares en caja)
  const [intercambios, setIntercambios] = useState<any[]>([]);
  // Caja: saldo acumulado por método, se actualiza solo con cada venta, abono, devolución, intercambio o gasto
  const [caja, setCaja] = useState<{ efectivo: number; divisas: number; pagoMovil: number; transferencia: number } | null>(null);
  const [modalCajaOpen, setModalCajaOpen] = useState(false);
  // Valores iniciales de caja que diste: se precargan en el formulario la primera vez, antes de que exista el documento en Firestore
  const [cajaForm, setCajaForm] = useState({ efectivo: "87300", divisas: "1312", pagoMovil: "70238.65", transferencia: "0" });
  const [guardandoCaja, setGuardandoCaja] = useState(false);
  const [filtroIntercambios, setFiltroIntercambios] = useState("dia");
  const [modalIntercambioOpen, setModalIntercambioOpen] = useState(false);
  const [intercambioEditId, setIntercambioEditId] = useState<string | null>(null);
  const formRec = useFormularioPagos("Divisas");
  const formEnt = useFormularioPagos("Efectivo");
  const [intercambioNota, setIntercambioNota] = useState("");
  const [guardandoIntercambio, setGuardandoIntercambio] = useState(false);

  // Gastos del negocio
  const [gastos, setGastos] = useState<any[]>([]);
  const [filtroGastos, setFiltroGastos] = useState("dia");
  const [mesGasto, setMesGasto] = useState<number>(() => new Date().getMonth());
  const [anioGasto, setAnioGasto] = useState<number>(() => new Date().getFullYear());
  const [modalGastoOpen, setModalGastoOpen] = useState(false);
  const [gastoEditId, setGastoEditId] = useState<string | null>(null);
  const [gastoConcepto, setGastoConcepto] = useState("");
  const [gastoFecha, setGastoFecha] = useState("");
  const [gastoNota, setGastoNota] = useState("");
  const [gastoComision, setGastoComision] = useState("");
  const [gastoComisionMetodo, setGastoComisionMetodo] = useState("Pago movil");
  const formGasto = useFormularioPagos();
  const [guardandoGasto, setGuardandoGasto] = useState(false);

  const [busquedaInventario, setBusquedaInventario] = useState("");
  const [modalStockBajoOpen, setModalStockBajoOpen] = useState(false);

  // Estados para Devoluciones
  const [busquedaVentaDev, setBusquedaVentaDev] = useState("");
  const [modalDevolucionOpen, setModalDevolucionOpen] = useState(false);
  const [ventaDevId, setVentaDevId] = useState<string | null>(null);
  // Productos a devolver: posición del producto dentro de la venta -> unidades a devolver
  const [devSel, setDevSel] = useState<Record<number, number>>({});
  const [tipoDevolucion, setTipoDevolucion] = useState<"devolucion" | "cambio">("devolucion");
  // Productos nuevos del cambio (varios)
  const [cambioNuevos, setCambioNuevos] = useState<{ id: string; qty: number }[]>([]);
  // Dinero que se entrega o se cobra en la devolución/cambio (puede ser con varios métodos)
  const formLiq = useFormularioPagos("Efectivo");
  // Buscador del producto nuevo en un cambio
  const [busquedaCambio, setBusquedaCambio] = useState("");
  const [comisionDevolucion, setComisionDevolucion] = useState("");
  const [comisionDevolucionBs, setComisionDevolucionBs] = useState("");

  // Productos dañados
  const [danados, setDanados] = useState<any[]>([]);
  const [busquedaDanados, setBusquedaDanados] = useState("");
  const [marcandoDanadoId, setMarcandoDanadoId] = useState<string | null>(null);
  const [devolviendoDanadoId, setDevolviendoDanadoId] = useState<string | null>(null);

  // Estados para Editar venta
  const [editVentaId, setEditVentaId] = useState<string | null>(null);
  const [editItems, setEditItems] = useState<any[]>([]);
  const [editTotal, setEditTotal] = useState<{ d: string; bs: string } | null>(null);
  const [editBusqueda, setEditBusqueda] = useState("");
  const [editMetodoLiq, setEditMetodoLiq] = useState("Efectivo");
  const [editMontoLiq, setEditMontoLiq] = useState("");
  const [editRefLiq, setEditRefLiq] = useState("");
  const [editConcepto, setEditConcepto] = useState("");
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);

  const [modalProductoOpen, setModalProductoOpen] = useState(false);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [formCodigo, setFormCodigo] = useState("");
  const [formNombre, setFormNombre] = useState("");
  const [formCantidad, setFormCantidad] = useState("");
  const [formPCompra, setFormPCompra] = useState("");

  // Estados de Nueva Venta
  const [modalVentaOpen, setModalVentaOpen] = useState(false);
  const [carrito, setCarrito] = useState<any[]>([]);
  const [busquedaProducto, setBusquedaProducto] = useState("");
  const pagoVenta = useFormularioPagos();
  const [esPagoPendiente, setEsPagoPendiente] = useState(false);
  const [clienteNombre, setClienteNombre] = useState("");
  // Concepto / información extra de la venta (opcional)
  const [conceptoVenta, setConceptoVenta] = useState("");
  // Precio final editable (rebajas). null = se usa el total calculado del carrito.
  const [totalEditado, setTotalEditado] = useState<{ d: string; bs: string } | null>(null);
  const [darVuelto, setDarVuelto] = useState(false);
  const [metodoVuelto, setMetodoVuelto] = useState("Divisas");
  const [montoRecibido, setMontoRecibido] = useState("");
  // Vuelto mixto: parte del vuelto en divisa ($) y parte en efectivo (BS)
  const [vueltoMixto, setVueltoMixto] = useState(false);
  const [vueltoMixtoD, setVueltoMixtoD] = useState("");
  const [vueltoMixtoBs, setVueltoMixtoBs] = useState("");
  const [filtroVentas, setFiltroVentas] = useState<"dia" | "semana" | "mes" | "anual">("dia");
  const [mesReporte, setMesReporte] = useState<number>(() => new Date().getMonth());
  const [anioReporte, setAnioReporte] = useState<number>(() => new Date().getFullYear());
  const [auditoria, setAuditoria] = useState<any[]>([]);
  const [editPagoIdx, setEditPagoIdx] = useState<number | null>(null);
  const [editPagoMetodo, setEditPagoMetodo] = useState("Efectivo");
  const [editPagoMonto, setEditPagoMonto] = useState("");
  const [editPagoRef, setEditPagoRef] = useState("");

  // Estados para Crear deuda (selector y formulario de préstamo)
  const [modalDeudaOpen, setModalDeudaOpen] = useState(false);
  const [modalPrestamoOpen, setModalPrestamoOpen] = useState(false);
  const [prestamoCliente, setPrestamoCliente] = useState("");
  const [prestamoMetodo, setPrestamoMetodo] = useState("Divisas");
  const [prestamoMonto, setPrestamoMonto] = useState("");
  const [prestamoACobrar, setPrestamoACobrar] = useState("");
  const [prestamoFecha, setPrestamoFecha] = useState("");
  const [prestamoNota, setPrestamoNota] = useState("");
  const [guardandoPrestamo, setGuardandoPrestamo] = useState(false);

  // Estados de Pagos Pendientes
  const [pendienteId, setPendienteId] = useState<string | null>(null);
  const [modoPendiente, setModoPendiente] = useState<"detalle" | "abonar" | "finalizar">("detalle");
  const [abonoMetodo, setAbonoMetodo] = useState("Efectivo");
  const [abonoMonto, setAbonoMonto] = useState("");
  const [abonoRef, setAbonoRef] = useState("");
  const pagoFinal = useFormularioPagos();
  const [guardandoPendiente, setGuardandoPendiente] = useState(false);

  // Cooldown States para evitar doble clic
  const [guardandoVenta, setGuardandoVenta] = useState(false);
  const [guardandoProductoState, setGuardandoProductoState] = useState(false);
  const [guardandoDevolucionState, setGuardandoDevolucionState] = useState(false);

  // Si cambian los productos del carrito, el precio editado deja de aplicar y vuelve el total calculado
  useEffect(() => {
    setTotalEditado(null);
  }, [carrito]);

  // Igual al editar una venta: si cambian sus productos, el total editado se recalcula
  useEffect(() => {
    setEditTotal(null);
  }, [editItems]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setCargandoAuth(false);
    });
    return () => unsubscribe();
  }, []);

  const obtenerTasaBcvOficial = async () => {
    setCargandoBcv(true);
    try {
      const res = await fetch("https://ve.dolarapi.com/v1/dolares/oficial");
      if (res.ok) {
        const data = await res.json();
        const valorOficial = typeof data.promedio === "number" ? data.promedio : parseFloat(data.promedio);
        if (!isNaN(valorOficial) && valorOficial > 0) {
          setTasaBcv(valorOficial);
          setTempTasa(valorOficial.toString());
          await setDoc(doc(db, COLLECTION_CONFIG, "bcv"), { valor: valorOficial });
          setCargandoBcv(false);
          return;
        }
      }
    } catch (e) {
      console.warn("Fallo primera fuente BCV, intentando respaldo...", e);
    }

    try {
      const resBackup = await fetch("https://pydolarve.org/api/v1/dollar?page=bcv");
      if (resBackup.ok) {
        const dataBackup = await resBackup.json();
        if (dataBackup && dataBackup.monedas && dataBackup.monedas.usd) {
          const valorUsd = parseFloat(dataBackup.monedas.usd.promedio);
          if (!isNaN(valorUsd) && valorUsd > 0) {
            setTasaBcv(valorUsd);
            setTempTasa(valorUsd.toString());
            await setDoc(doc(db, COLLECTION_CONFIG, "bcv"), { valor: valorUsd });
          }
        }
      }
    } catch (error) {
      console.warn("No se pudo obtener la tasa BCV automáticamente:", error);
    } finally {
      setCargandoBcv(false);
    }
  };

  useEffect(() => {
    if (!user) return;
    obtenerTasaBcvOficial();

    const unsubProducts = onSnapshot(collection(db, COLLECTION_INVENTARIO), (snapshot) => {
      const listaProd = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setProducts(listaProd);
    });

    const unsubSales = onSnapshot(collection(db, COLLECTION_VENTAS), (snapshot) => {
      const listaVentas = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      listaVentas.sort((a: any, b: any) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
      setSales(listaVentas);
    });

    const unsubDev = onSnapshot(collection(db, COLLECTION_DEVOLUCIONES), (snapshot) => {
      const listaDev = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      listaDev.sort((a: any, b: any) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
      setDevoluciones(listaDev);
    });

    const unsubInter = onSnapshot(collection(db, COLLECTION_INTERCAMBIOS), (snapshot) => {
      const lista = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      lista.sort((a: any, b: any) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
      setIntercambios(lista);
    });

    const unsubGastos = onSnapshot(collection(db, COLLECTION_GASTOS), (snapshot) => {
      const lista = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      lista.sort((a: any, b: any) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
      setGastos(lista);
    });

    const unsubDanados = onSnapshot(collection(db, COLLECTION_DANADOS), (snapshot) => {
      const lista = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      lista.sort((a: any, b: any) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
      setDanados(lista);
    });

    const unsubAuditoria = onSnapshot(collection(db, COLLECTION_AUDITORIA), (snapshot) => {
      const lista = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      lista.sort((a: any, b: any) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
      setAuditoria(lista);
    });

    const unsubTasa = onSnapshot(doc(db, COLLECTION_CONFIG, "bcv"), (docSnap) => {
      if (docSnap.exists()) {
        const val = docSnap.data().valor;
        setTasaBcv(val);
        setTempTasa(val.toString());
      }
    });

    const unsubDivisa = onSnapshot(doc(db, COLLECTION_CONFIG, "divisa"), (docSnap) => {
      if (docSnap.exists()) {
        const val = docSnap.data().valor;
        setTasaDivisa(val);
        setTempDivisa(val.toString());
      }
    });

    const unsubCaja = onSnapshot(doc(db, COLLECTION_CONFIG, "caja"), (docSnap) => {
      if (docSnap.exists()) {
        const d = docSnap.data();
        setCaja({
          efectivo: Number(d.efectivo) || 0,
          divisas: Number(d.divisas) || 0,
          pagoMovil: Number(d.pagoMovil) || 0,
          transferencia: Number(d.transferencia) || 0
        });
      } else {
        setCaja({ efectivo: 0, divisas: 0, pagoMovil: 0, transferencia: 0 });
      }
    });

    return () => {
      unsubProducts();
      unsubSales();
      unsubDev();
      unsubInter();
      unsubGastos();
      unsubDanados();
      unsubAuditoria();
      unsubTasa();
      unsubDivisa();
      unsubCaja();
    };
  }, [user]);

  const registrarAuditoria = async (
    accion: "Editado" | "Eliminado",
    modulo: "Ventas" | "Pagos pendientes" | "Intercambio interno" | "Gastos" | "Inventario" | "Caja",
    resumen: string,
    detalle: string = ""
  ) => {
    try {
      await addDoc(collection(db, COLLECTION_AUDITORIA), {
        fecha: new Date().toISOString(),
        usuario: user?.email || "Administrador",
        accion,
        modulo,
        resumen,
        detalle
      });
    } catch (e) {
      console.error("Error registrando auditoría:", e);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorLogin("");
    try {
      await signInWithEmailAndPassword(auth, emailInput, passwordInput);
    } catch (err: any) {
      console.error("Error de autenticación:", err);
      setErrorLogin("Correo o contraseña incorrectos.");
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      if (props.logout) props.logout();
    } catch (err) {
      console.error("Error al cerrar sesión:", err);
    }
  };

  const guardarTasa = async () => {
    const val = parseFloat(tempTasa);
    if (!isNaN(val) && val > 0) {
      setTasaBcv(val);
      setEditandoTasa(false);
      try {
        await setDoc(doc(db, COLLECTION_CONFIG, "bcv"), { valor: val });
      } catch (e) {
        console.error("Error guardando tasa en Firestore:", e);
      }
    }
  };

  const guardarTasaDivisa = async () => {
    const val = parseFloat(tempDivisa);
    if (!isNaN(val) && val > 0) {
      setTasaDivisa(val);
      setEditandoDivisa(false);
      try {
        await setDoc(doc(db, COLLECTION_CONFIG, "divisa"), { valor: val });
      } catch (e) {
        console.error("Error guardando tasa DIVISA en Firestore:", e);
      }
    }
  };

  const calcularPrecios = (pCompra: number) => {
    // Compra menor a $1 (0.99 o menos): precio fijo de venta $1.50.
    // Compra desde $1 hasta menos de $2: ganancia del 100% (precio de venta = el doble).
    // Compra de $2 o más: ganancia del 70% (precio de venta = compra x 1.7). Ej: $10 -> $17.
    let pVenta = 0;
    if (pCompra < 1) {
      pVenta = 1.5;
    } else if (pCompra < 2) {
      pVenta = pCompra * 2;
    } else {
      pVenta = pCompra * 1.7;
    }
    const pFinalBs = pVenta * tasaBcv;
    return {
      pVenta: Number(pVenta.toFixed(2)),
      pFinalBs: Number(pFinalBs.toFixed(2))
    };
  };

  // Convierte un monto (en la moneda nativa del método) a dólares
  const tasaBcvSegura = tasaBcv > 0 ? tasaBcv : 1;
  const aDolares = (metodo: string, monto: number) => (metodo === "Divisas" ? monto : monto / tasaBcvSegura);
  // Texto "$X (Y BS)" para mensajes
  const fmtDolaresYBs = (d: number) => `$${d.toFixed(2)} (${fmtBs(d * tasaBcvSegura)} BS)`;

  // --- CAJA: saldo por método, se ajusta con increment() en cada movimiento de dinero ---
  const campoCaja = (metodo: string): "efectivo" | "divisas" | "pagoMovil" | "transferencia" | null =>
    metodo === "Efectivo" ? "efectivo"
    : metodo === "Divisas" ? "divisas"
    : metodo === "Pago movil" ? "pagoMovil"
    : metodo === "Transferencia" ? "transferencia"
    : null;

  const sumarPorMetodo = (pagos: { metodo: string; monto: number }[]) => {
    const r: Record<string, number> = {};
    (pagos || []).forEach((p) => { r[p.metodo] = (r[p.metodo] || 0) + (p.monto || 0); });
    return r;
  };

  const restarMapas = (a: Record<string, number>, b: Record<string, number>) => {
    const r: Record<string, number> = { ...a };
    Object.entries(b).forEach(([k, v]) => { r[k] = (r[k] || 0) - v; });
    return r;
  };

  // Objeto listo para pasar a setDoc(..., {merge:true}) o batch.set(..., {merge:true})
  const datosCaja = (deltas: Record<string, number>) => {
    const data: any = {};
    Object.entries(deltas).forEach(([metodo, monto]) => {
      const campo = campoCaja(metodo);
      if (campo && Math.abs(monto) > 0.004) data[campo] = increment(redondear(monto));
    });
    return data;
  };

  const refCaja = doc(db, COLLECTION_CONFIG, "caja");

  const guardarCaja = async () => {
    if (guardandoCaja) return;
    setGuardandoCaja(true);
    try {
      await setDoc(refCaja, {
        efectivo: redondear(parseFloat(cajaForm.efectivo) || 0),
        divisas: redondear(parseFloat(cajaForm.divisas) || 0),
        pagoMovil: redondear(parseFloat(cajaForm.pagoMovil) || 0),
        transferencia: redondear(parseFloat(cajaForm.transferencia) || 0)
      });
      setModalCajaOpen(false);
    } catch (e) {
      console.error("Error al ajustar la caja:", e);
    } finally {
      setGuardandoCaja(false);
    }
  };

  // Arma la lista de pagos a partir de un formulario de métodos de pago.
  // "fijo" permite fijar el monto de un método (el que lleva vuelto) con lo que realmente se queda.
  const armarPagos = (
    form: {
      metodos: string[];
      montos: Record<string, string>;
      refs: Record<string, string>;
      segundoPagoMovil?: boolean;
      montoPagoMovil2?: string;
      refPagoMovil2?: string;
    },
    auto: boolean,
    objetivoDolares: number,
    objetivoBs: number,
    tipo: string,
    fecha: string,
    fijo: { metodo: string; monto: number; montoDolares: number } | null = null
  ) => {
    const lista: any[] = [];
    form.metodos.forEach((m) => {
      let monto = 0;
      let montoDolares = 0;
      if (fijo && m === fijo.metodo) {
        monto = fijo.monto;
        montoDolares = fijo.montoDolares;
      } else if (auto) {
        monto = m === "Divisas" ? objetivoDolares : objetivoBs;
        montoDolares = objetivoDolares;
      } else {
        monto = parseFloat(form.montos[m]) || 0;
        montoDolares = aDolares(m, monto);
      }
      if (monto > 0) {
        lista.push({
          fecha,
          tipo,
          metodo: m,
          monto: Number(monto.toFixed(2)),
          montoDolares: Number(montoDolares.toFixed(2)),
          referencia: necesitaReferencia(m) ? (form.refs[m] || "") : ""
        });
      }
      if (m === "Pago movil" && form.segundoPagoMovil) {
        const monto2 = parseFloat(form.montoPagoMovil2 || "") || 0;
        if (monto2 > 0) {
          lista.push({
            fecha,
            tipo,
            metodo: "Pago movil",
            monto: Number(monto2.toFixed(2)),
            montoDolares: Number(aDolares("Pago movil", monto2).toFixed(2)),
            referencia: form.refPagoMovil2 || ""
          });
        }
      }
    });
    return lista;
  };

  const abrirModalNuevo = () => {
    setEditandoId(null);
    setFormCodigo("");
    setFormNombre("");
    setFormCantidad("");
    setFormPCompra("");
    setModalProductoOpen(true);
  };

  const abrirModalEditar = (prod: any) => {
    setEditandoId(prod.id);
    setFormCodigo(prod.codigo);
    setFormNombre(prod.nombre);
    setFormCantidad(prod.cantidad.toString());
    setFormPCompra(prod.pCompra.toString());
    setModalProductoOpen(true);
  };

  const guardarProducto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guardandoProductoState) return;
    setGuardandoProductoState(true);

    const pCompraNum = parseFloat(formPCompra) || 0;
    const cantidadNum = parseInt(formCantidad) || 0;

    const datosProd = {
      codigo: formCodigo || `MP-${Math.floor(Math.random() * 900 + 100)}`,
      nombre: formNombre || "Sin nombre",
      cantidad: cantidadNum,
      pCompra: pCompraNum
    };

    try {
      if (editandoId) {
        const prodAntes = products.find((p) => p.id === editandoId);
        await updateDoc(doc(db, COLLECTION_INVENTARIO, editandoId), datosProd);
        await registrarAuditoria(
          "Editado",
          "Inventario",
          `Producto editado: ${datosProd.nombre} (${datosProd.codigo})`,
          prodAntes
            ? `Antes: ${prodAntes.nombre} (${prodAntes.codigo}) · Stock: ${prodAntes.cantidad} · Costo: $${prodAntes.pCompra}
Después: ${datosProd.nombre} (${datosProd.codigo}) · Stock: ${datosProd.cantidad} · Costo: $${datosProd.pCompra}`
            : `Stock: ${datosProd.cantidad} · Costo: $${datosProd.pCompra}`
        );
      } else {
        await addDoc(collection(db, COLLECTION_INVENTARIO), datosProd);
      }
      setModalProductoOpen(false);
    } catch (error: any) {
      console.error("Error al guardar en Firebase:", error);
    } finally {
      setTimeout(() => setGuardandoProductoState(false), 2000);
    }
  };

  const eliminarProducto = async (id: string, nombre?: string) => {
    const prod = products.find((p) => p.id === id);
    if (!window.confirm(`¿Eliminar "${nombre || "este producto"}" del inventario? Esta acción no se puede deshacer.`)) return;
    try {
      await deleteDoc(doc(db, COLLECTION_INVENTARIO, id));
      await registrarAuditoria(
        "Eliminado",
        "Inventario",
        `Producto eliminado: ${prod?.nombre || nombre || id}${prod?.codigo ? ` (${prod.codigo})` : ""}`,
        prod ? `Stock al eliminar: ${prod.cantidad} · Costo: $${prod.pCompra}` : ""
      );
    } catch (e: any) {
      console.error("Error eliminando:", e);
    }
  };

  const marcarProductoDanadoIndividual = async (prod: any) => {
    if (!prod || marcandoDanadoId) return;
    if ((Number(prod.cantidad) || 0) <= 0) return;
    setMarcandoDanadoId(prod.id);
    try {
      const fecha = new Date().toISOString();
      const batch = writeBatch(db);
      batch.update(doc(db, COLLECTION_INVENTARIO, prod.id), {
        cantidad: increment(-1)
      });
      batch.set(doc(collection(db, COLLECTION_DANADOS)), {
        fecha,
        productoId: prod.id,
        codigo: prod.codigo || "",
        nombre: prod.nombre || "Sin nombre",
        cantidad: 1,
        pCompra: Number(prod.pCompra) || 0
      });
      await batch.commit();
    } catch (error) {
      console.error("Error marcando producto como dañado:", error);
    } finally {
      setMarcandoDanadoId(null);
    }
  };

  const devolverDanadoAInventario = async (danadoItem: any) => {
    if (!danadoItem || devolviendoDanadoId) return;
    setDevolviendoDanadoId(danadoItem.id);
    try {
      const qtyToRestore = Number(danadoItem.cantidad) || 1;
      const batch = writeBatch(db);
      const prodExistente = products.find((p) => p.id === danadoItem.productoId);
      if (prodExistente) {
        batch.update(doc(db, COLLECTION_INVENTARIO, prodExistente.id), {
          cantidad: increment(qtyToRestore)
        });
      } else {
        batch.set(doc(collection(db, COLLECTION_INVENTARIO)), {
          codigo: danadoItem.codigo || `MP-${Math.floor(Math.random() * 900 + 100)}`,
          nombre: danadoItem.nombre || "Sin nombre",
          cantidad: qtyToRestore,
          pCompra: Number(danadoItem.pCompra) || 0
        });
      }
      batch.delete(doc(db, COLLECTION_DANADOS, danadoItem.id));
      await batch.commit();
      await registrarAuditoria(
        "Editado",
        "Inventario",
        `Producto dañado devuelto al inventario: ${danadoItem.nombre} (${danadoItem.codigo || "N/A"})`,
        `Devuelto al stock: ${qtyToRestore} un. · Costo: $${(Number(danadoItem.pCompra) || 0).toFixed(2)}`
      );
    } catch (error) {
      console.error("Error devolviendo producto dañado a inventario:", error);
    } finally {
      setDevolviendoDanadoId(null);
    }
  };

  const agregarAlCarrito = (prod: any) => {
    const productoInventario = products.find(p => p.id === prod.id);
    const stockDisponible = productoInventario ? productoInventario.cantidad : 0;

    const calc = calcularPrecios(prod.pCompra);
    const itemExistente = carrito.find(item => item.id === prod.id);
    const cantidadActualEnCarrito = itemExistente ? itemExistente.qty : 0;

    if (cantidadActualEnCarrito + 1 > stockDisponible) return;

    if (itemExistente) {
      setCarrito(carrito.map(item => item.id === prod.id ? { ...item, qty: item.qty + 1 } : item));
    } else {
      setCarrito([...carrito, { ...prod, pVenta: calc.pVenta, pFinalBs: calc.pFinalBs, qty: 1 }]);
    }
  };

  const cambiarCantidadCarrito = (id: string, delta: number) => {
    const productoInventario = products.find(p => p.id === id);
    const stockDisponible = productoInventario ? productoInventario.cantidad : 0;

    setCarrito(carrito.map(item => {
      if (item.id === id) {
        const nuevaQty = item.qty + delta;
        if (delta > 0 && nuevaQty > stockDisponible) return item;
        return nuevaQty > 0 ? { ...item, qty: nuevaQty } : null;
      }
      return item;
    }).filter(Boolean));
  };

  // Total calculado con los precios del inventario
  const totalCarritoDolares = carrito.reduce((sum, item) => sum + (item.pVenta * item.qty), 0);
  const totalCarritoBs = carrito.reduce((sum, item) => sum + (item.pFinalBs * item.qty), 0);

  // Total final de la venta: el calculado, o el que el vendedor editó para hacer una rebaja
  const editadoD = totalEditado ? parseFloat(totalEditado.d) : NaN;
  const editadoBs = totalEditado ? parseFloat(totalEditado.bs) : NaN;
  const hayTotalEditado = carrito.length > 0 && !isNaN(editadoD) && !isNaN(editadoBs) && editadoD > 0 && editadoBs > 0;
  const totalVentaDolares = hayTotalEditado ? editadoD : totalCarritoDolares;
  const totalVentaBs = hayTotalEditado ? editadoBs : totalCarritoBs;
  const rebajaDolares = hayTotalEditado ? totalCarritoDolares - totalVentaDolares : 0;
  const rebajaBs = hayTotalEditado ? totalCarritoBs - totalVentaBs : 0;

  // Editar el precio final en $ actualiza los Bs, y al revés
  const editarTotalDolares = (v: string) => {
    const n = parseFloat(v);
    setTotalEditado({ d: v, bs: !isNaN(n) && n > 0 ? (n * tasaBcvSegura).toFixed(2) : "" });
  };
  const editarTotalBs = (v: string) => {
    const n = parseFloat(v);
    setTotalEditado({ bs: v, d: !isNaN(n) && n > 0 ? (n / tasaBcvSegura).toFixed(2) : "" });
  };

  // --- CÁLCULOS DE PAGO DE LA NUEVA VENTA ---
  const autoCompleto = pagoVenta.metodos.length === 1 && !pagoVenta.segundoPagoMovil && !esPagoPendiente;

  // El vuelto se puede dar cuando se paga con Divisas ($) o con Efectivo (BS)
  const metodosVuelto: string[] = pagoVenta.metodos.filter((m) => m === "Divisas" || m === "Efectivo");
  const vueltoDisponible = metodosVuelto.length > 0 && !esPagoPendiente;
  const vueltoActivo = darVuelto && vueltoDisponible;
  const metodoVueltoSel = metodosVuelto.includes(metodoVuelto) ? metodoVuelto : (metodosVuelto[0] || "Divisas");

  // Lo que se paga con los demás métodos (para saber cuánto debe cubrir el método con vuelto)
  const pagosOtros = armarPagos(
    { ...pagoVenta, metodos: pagoVenta.metodos.filter((m) => m !== metodoVueltoSel) },
    false, totalVentaDolares, totalVentaBs, "venta", ""
  );
  const restanteDolares = vueltoActivo ? Math.max(0, totalVentaDolares - sumaDolares(pagosOtros)) : 0;
  const restanteBsVuelto = vueltoActivo
    ? (pagosOtros.length === 0 ? totalVentaBs : restanteDolares * tasaBcv)
    : 0;
  const restanteMetodo = metodoVueltoSel === "Divisas" ? restanteDolares : restanteBsVuelto;
  const recibidoNum = parseFloat(montoRecibido) || 0;
  const recibidoDolares = aDolares(metodoVueltoSel, recibidoNum);
  const vueltoMetodo = vueltoActivo ? Math.max(0, recibidoNum - restanteMetodo) : 0; // en la moneda del método
  const vueltoDolares = aDolares(metodoVueltoSel, vueltoMetodo);
  const vueltoBsBcv = metodoVueltoSel === "Divisas" ? vueltoDolares * tasaBcv : vueltoMetodo;
  const vueltoBsDivisa = vueltoDolares * tasaDivisa;

  const pagoFijoVuelto = vueltoActivo
    ? { metodo: metodoVueltoSel, monto: restanteMetodo, montoDolares: restanteDolares }
    : null;

  // --- VUELTO MIXTO: una parte del vuelto en divisa ($) y otra en efectivo (BS) ---
  const vueltoMixtoActivo = vueltoActivo && vueltoMixto;
  const mixDivisaNum = parseFloat(vueltoMixtoD) || 0;
  const mixBsNum = parseFloat(vueltoMixtoBs) || 0;
  // Vuelto que corresponde dar en total (en $) y lo que ya se repartió entre divisa y efectivo (BS a tasa BCV)
  const vueltoRequeridoDolares = vueltoActivo ? Math.max(0, recibidoDolares - restanteDolares) : 0;
  const vueltoDadoMixtoDolares = mixDivisaNum + mixBsNum / tasaBcvSegura;
  const vueltoMixtoRestanteDolares = vueltoRequeridoDolares - vueltoDadoMixtoDolares; // > 0: falta dar. < 0: te pasas

  // Con vuelto mixto cada método queda con su monto neto: lo recibido menos el vuelto que salió de esa caja.
  // Ej: recibes $20 y das $5 + 850 BS -> Divisas +$15 y Efectivo -850 BS (el vuelto en BS sale de la caja de efectivo).
  const armarPagosMixto = (fecha: string) => {
    const lista: any[] = [];
    // Conserva pagos con referencia (ej. dos Pago móvil separados con su propia referencia)
    pagosOtros
      .filter((p) => necesitaReferencia(p.metodo))
      .forEach((p) => {
        lista.push({ ...p, fecha, tipo: "venta" });
      });
    const neto: Record<string, number> = {};
    pagosOtros
      .filter((p) => !necesitaReferencia(p.metodo))
      .forEach((p) => { neto[p.metodo] = (neto[p.metodo] || 0) + p.monto; });
    neto[metodoVueltoSel] = (neto[metodoVueltoSel] || 0) + recibidoNum;
    neto["Divisas"] = (neto["Divisas"] || 0) - mixDivisaNum;
    neto["Efectivo"] = (neto["Efectivo"] || 0) - mixBsNum;
    Object.entries(neto)
      .filter(([, monto]) => Math.abs(monto) > 0.004)
      .forEach(([m, monto]) => {
        lista.push({
          fecha,
          tipo: monto < 0 ? "vuelto" : "venta",
          metodo: m,
          monto: redondear(monto),
          montoDolares: redondear(aDolares(m, monto)),
          referencia: ""
        });
      });
    return lista;
  };

  const pagosVentaPreview = vueltoMixtoActivo
    ? armarPagosMixto("")
    : armarPagos(pagoVenta, autoCompleto, totalVentaDolares, totalVentaBs, "venta", "", pagoFijoVuelto);
  const pagadoVentaDolares = sumaDolares(pagosVentaPreview);
  const pendienteVentaDolares = Math.max(0, totalVentaDolares - pagadoVentaDolares);

  const validarVenta = (): string | null => {
    if (carrito.length === 0) return "Agrega al menos un producto.";
    if (pagosVentaPreview.some((p) => necesitaReferencia(p.metodo) && p.referencia.length !== 4)) {
      return "Ingresa los 4 últimos dígitos de la referencia.";
    }
    if (esPagoPendiente) {
      if (!clienteNombre.trim()) return "Escribe el nombre del cliente.";
      if (totalVentaDolares - pagadoVentaDolares <= TOLERANCIA) return "En un pago pendiente, el monto pagado debe ser menor al total.";
      return null;
    }
    if (vueltoActivo && recibidoDolares < restanteDolares - TOLERANCIA) {
      return "El monto recibido es menor a lo que falta por pagar.";
    }
    // Con vuelto mixto no se exige que el vuelto cuadre: se guarda lo que realmente se recibió y se entregó
    if (!vueltoMixtoActivo && pagadoVentaDolares < totalVentaDolares - TOLERANCIA) {
      return `Faltan ${fmtDolaresYBs(totalVentaDolares - pagadoVentaDolares)} por cubrir.`;
    }
    return null;
  };
  const errorVenta = validarVenta();

  // Cierra "Registrar Nueva Venta" y deja todos los campos vacíos para la próxima vez
  const cerrarModalVenta = () => {
    setCarrito([]);
    setTotalEditado(null);
    pagoVenta.reset();
    setEsPagoPendiente(false);
    setClienteNombre("");
    setConceptoVenta("");
    setDarVuelto(false);
    setMetodoVuelto("Divisas");
    setMontoRecibido("");
    setVueltoMixto(false);
    setVueltoMixtoD("");
    setVueltoMixtoBs("");
    setBusquedaProducto("");
    setModalVentaOpen(false);
  };

  const confirmarVenta = async () => {
    if (guardandoVenta || validarVenta()) return;

    setGuardandoVenta(true);
    try {
      const fecha = new Date().toISOString();
      const pagos = vueltoMixtoActivo
        ? armarPagosMixto(fecha)
        : armarPagos(pagoVenta, autoCompleto, totalVentaDolares, totalVentaBs, "venta", fecha, pagoFijoVuelto);
      const montoPendiente = esPagoPendiente
        ? Number(Math.max(0, totalVentaDolares - sumaDolares(pagos)).toFixed(2))
        : 0;

      const nuevaVenta = {
        fecha,
        items: [...carrito],
        totalDolares: totalVentaDolares,
        totalBs: totalVentaBs,
        // Si se hizo una rebaja, se guarda el precio original para tener el registro
        ...(hayTotalEditado
          ? { precioOriginalDolares: redondear(totalCarritoDolares), precioOriginalBs: redondear(totalCarritoBs) }
          : {}),
        metodoPago: resumenMetodos(pagos) || "Pendiente",
        referencia: resumenReferencias(pagos),
        pagos,
        pendiente: esPagoPendiente,
        cliente: esPagoPendiente ? clienteNombre.trim() : "",
        concepto: conceptoVenta.trim(),
        montoPendiente,
        vuelto: vueltoActivo && vueltoDolares > 0
          ? (vueltoMixtoActivo
              ? {
                  metodo: metodoVueltoSel,
                  mixto: true,
                  recibido: Number(recibidoNum.toFixed(2)),
                  dolares: Number(vueltoDadoMixtoDolares.toFixed(2)),
                  bsBcv: Number((vueltoDadoMixtoDolares * tasaBcv).toFixed(2)),
                  bsDivisa: Number((vueltoDadoMixtoDolares * tasaDivisa).toFixed(2)),
                  entregadoDivisas: Number(mixDivisaNum.toFixed(2)),
                  entregadoBs: Number(mixBsNum.toFixed(2))
                }
              : {
                  metodo: metodoVueltoSel,
                  recibido: Number(recibidoNum.toFixed(2)),
                  dolares: Number(vueltoDolares.toFixed(2)),
                  bsBcv: Number(vueltoBsBcv.toFixed(2)),
                  bsDivisa: Number(vueltoBsDivisa.toFixed(2))
                })
          : null
      };

      // Todo en un solo lote: o se guarda la venta y se descuenta el stock, o no se guarda nada
      const batch = writeBatch(db);
      carrito.forEach((item) => {
        if (products.some((p) => p.id === item.id)) {
          batch.update(doc(db, COLLECTION_INVENTARIO, item.id), { cantidad: increment(-item.qty) });
        }
      });
      batch.set(doc(collection(db, COLLECTION_VENTAS)), nuevaVenta);
      const deltaCajaVenta = datosCaja(sumarPorMetodo(pagos));
      if (Object.keys(deltaCajaVenta).length > 0) batch.set(refCaja, deltaCajaVenta, { merge: true });
      await batch.commit();

      setCarrito([]);
      setTotalEditado(null);
      pagoVenta.reset();
      setEsPagoPendiente(false);
      setClienteNombre("");
      setConceptoVenta("");
      setDarVuelto(false);
      setMontoRecibido("");
      setVueltoMixto(false);
      setVueltoMixtoD("");
      setVueltoMixtoBs("");
      setBusquedaProducto("");
      setMetodoVuelto("Divisas");
      setModalVentaOpen(false);
    } catch (e: any) {
      console.error("Error al procesar la venta en Firebase:", e);
    } finally {
      setTimeout(() => setGuardandoVenta(false), 2000);
    }
  };

  // --- CREAR DEUDA (selector: deuda por productos o préstamo) ---
  const abrirSelectorDeuda = () => setModalDeudaOpen(true);

  const elegirDeudaProductos = () => {
    setModalDeudaOpen(false);
    setEsPagoPendiente(true);
    setModalVentaOpen(true);
  };

  const cerrarModalPrestamo = () => {
    setModalPrestamoOpen(false);
    setPrestamoMetodo("Divisas");
    setPrestamoCliente("");
    setPrestamoMonto("");
    setPrestamoACobrar("");
    setPrestamoFecha("");
    setPrestamoNota("");
  };

  const elegirPrestamo = () => {
    setModalDeudaOpen(false);
    setPrestamoMetodo("Divisas");
    setPrestamoACobrar("");
    setPrestamoFecha("");
    setModalPrestamoOpen(true);
  };

  // Montos tal como se escriben, en la moneda elegida ($ para Divisas, BS para Efectivo o Pago móvil)
  const prestamoMontoNum = parseFloat(prestamoMonto) || 0;
  const prestamoACobrarNum = parseFloat(prestamoACobrar) || 0;
  // Equivalente en $ para guardarlo igual que el resto del sistema (montoPendiente siempre en $)
  const prestamoMontoDolares = aDolares(prestamoMetodo, prestamoMontoNum);
  const prestamoACobrarDolares = aDolares(prestamoMetodo, prestamoACobrarNum);
  const prestamoGananciaNum = prestamoACobrarDolares - prestamoMontoDolares;
  const prestamoEsBs = prestamoMetodo !== "Divisas";
  const prestamoUnidad = prestamoEsBs ? "BS" : "$";

  const validarPrestamo = (): string | null => {
    if (!prestamoCliente.trim()) return "Escribe el nombre del cliente.";
    if (prestamoMontoNum <= 0) return "Ingresa cuánto le prestas.";
    if (prestamoACobrarNum <= 0) return "Ingresa cuánto le vas a cobrar.";
    if (prestamoACobrarNum < prestamoMontoNum) return "Lo que cobrarás no puede ser menor a lo prestado.";
    if (!prestamoFecha) return "Selecciona la fecha de pago.";
    return null;
  };
  const errorPrestamo = validarPrestamo();

  const confirmarPrestamo = async () => {
    if (guardandoPrestamo || validarPrestamo()) return;
    setGuardandoPrestamo(true);
    try {
      const fecha = new Date().toISOString();
      const nuevoPrestamo = {
        fecha,
        tipo: "prestamo",
        items: [{
          id: "prestamo",
          nombre: "Préstamo de dinero",
          qty: 1,
          pVenta: redondear(prestamoACobrarDolares),
          pFinalBs: redondear(prestamoACobrarDolares * tasaBcvSegura)
        }],
        totalDolares: redondear(prestamoACobrarDolares),
        totalBs: redondear(prestamoACobrarDolares * tasaBcvSegura),
        metodoPago: "Pendiente",
        referencia: "",
        pagos: [],
        pendiente: true,
        cliente: prestamoCliente.trim(),
        concepto: prestamoNota.trim(),
        montoPendiente: redondear(prestamoACobrarDolares),
        prestamo: {
          moneda: prestamoMetodo,
          montoPrestadoNativo: redondear(prestamoMontoNum),
          montoACobrarNativo: redondear(prestamoACobrarNum),
          montoPrestado: redondear(prestamoMontoDolares),
          montoACobrar: redondear(prestamoACobrarDolares),
          ganancia: redondear(prestamoGananciaNum),
          fechaLimite: prestamoFecha
        }
      };
      await addDoc(collection(db, COLLECTION_VENTAS), nuevoPrestamo);
      cerrarModalPrestamo();
    } catch (e: any) {
      console.error("Error al registrar el préstamo:", e);
    } finally {
      setTimeout(() => setGuardandoPrestamo(false), 1200);
    }
  };

  // --- PAGOS PENDIENTES ---
  const ventasPendientes = sales.filter((s: any) => s.pendiente);
  const totalPendienteDolares = ventasPendientes.reduce((acc: number, s: any) => acc + (s.montoPendiente || 0), 0);
  const ventaPendienteActual = sales.find((s: any) => s.id === pendienteId) || null;

  const abrirPendiente = (id: string) => {
    setPendienteId(id);
    setModoPendiente("detalle");
  };

  const cerrarPendiente = () => {
    setPendienteId(null);
    setModoPendiente("detalle");
    setAbonoMetodo("Efectivo");
    setAbonoMonto("");
    setAbonoRef("");
    setEditPagoIdx(null);
    setEditPagoMetodo("Efectivo");
    setEditPagoMonto("");
    setEditPagoRef("");
    pagoFinal.reset();
  };

  const abrirEditarPagoPendiente = (idx: number, pago: any) => {
    setEditPagoIdx(idx);
    setEditPagoMetodo(pago.metodo || "Efectivo");
    setEditPagoMonto(String(Math.abs(Number(pago.monto) || 0)));
    setEditPagoRef(pago.referencia || "");
  };

  const guardarEdicionPagoPendiente = async () => {
    const venta = ventaPendienteActual;
    if (!venta || editPagoIdx === null || guardandoPendiente) return;
    const pagosActuales = [...(venta.pagos || [])];
    const pagoAnterior = pagosActuales[editPagoIdx];
    if (!pagoAnterior) return;

    const nuevoMonto = parseFloat(editPagoMonto) || 0;
    if (nuevoMonto <= 0) {
      alert("Ingresa un monto válido mayor a 0.");
      return;
    }
    if (necesitaReferencia(editPagoMetodo) && editPagoRef.length !== 4) {
      alert("Ingresa los 4 últimos dígitos de la referencia.");
      return;
    }

    const signo = (Number(pagoAnterior.monto) || 0) < 0 ? -1 : 1;
    const nuevoMontoConSigno = signo * redondear(nuevoMonto);
    const nuevoDolaresConSigno = signo * redondear(aDolares(editPagoMetodo, nuevoMonto));

    const pagoActualizado = {
      ...pagoAnterior,
      metodo: editPagoMetodo,
      monto: nuevoMontoConSigno,
      montoDolares: nuevoDolaresConSigno,
      referencia: necesitaReferencia(editPagoMetodo) ? editPagoRef : "",
      editado: true,
      fechaEdicion: new Date().toISOString()
    };

    const nuevosPagos = pagosActuales.map((p: any, i: number) => (i === editPagoIdx ? pagoActualizado : p));
    const totalPagadoDolares = sumaDolares(nuevosPagos);
    const nuevoPendiente = Math.max(0, redondear((venta.totalDolares || 0) - totalPagadoDolares));
    const siguePendiente = nuevoPendiente > TOLERANCIA;

    setGuardandoPendiente(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, COLLECTION_VENTAS, venta.id), {
        pagos: nuevosPagos,
        metodoPago: resumenMetodos(nuevosPagos) || "Pendiente",
        referencia: resumenReferencias(nuevosPagos),
        montoPendiente: siguePendiente ? nuevoPendiente : 0,
        pendiente: siguePendiente
      });
      const deltaCaja = datosCaja(restarMapas(sumarPorMetodo([pagoActualizado]), sumarPorMetodo([pagoAnterior])));
      if (Object.keys(deltaCaja).length > 0) batch.set(refCaja, deltaCaja, { merge: true });
      await batch.commit();

      await registrarAuditoria(
        "Editado",
        "Pagos pendientes",
        `Pago editado en deuda de ${venta.cliente || "Cliente"} (ID: ${venta.id.slice(0, 8)})`,
        `Antes: ${etiquetaTipoPago(pagoAnterior.tipo)} · ${pagoAnterior.metodo}: ${fmtPago(pagoAnterior)}
Después: ${etiquetaTipoPago(pagoActualizado.tipo)} · ${pagoActualizado.metodo}: ${fmtPago(pagoActualizado)}`
      );

      setEditPagoIdx(null);
      if (!siguePendiente) cerrarPendiente();
    } catch (e) {
      console.error("Error al editar el pago pendiente:", e);
    } finally {
      setGuardandoPendiente(false);
    }
  };

  const eliminarPagoPendiente = async (idx: number) => {
    const venta = ventaPendienteActual;
    if (!venta || guardandoPendiente) return;
    const pagosActuales = [...(venta.pagos || [])];
    const pagoEliminado = pagosActuales[idx];
    if (!pagoEliminado) return;

    if (!window.confirm(`¿Eliminar este pago (${etiquetaTipoPago(pagoEliminado.tipo)} · ${pagoEliminado.metodo}: ${fmtPago(pagoEliminado)})? El saldo pendiente volverá a subir y se ajustará la caja.`)) return;

    const nuevosPagos = pagosActuales.filter((_: any, i: number) => i !== idx);
    const totalPagadoDolares = sumaDolares(nuevosPagos);
    const nuevoPendiente = Math.max(0, redondear((venta.totalDolares || 0) - totalPagadoDolares));
    const siguePendiente = nuevoPendiente > TOLERANCIA;

    setGuardandoPendiente(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, COLLECTION_VENTAS, venta.id), {
        pagos: nuevosPagos,
        metodoPago: resumenMetodos(nuevosPagos) || "Pendiente",
        referencia: resumenReferencias(nuevosPagos),
        montoPendiente: siguePendiente ? nuevoPendiente : 0,
        pendiente: siguePendiente
      });
      // Revertir en caja el dinero que había ingresado con ese pago
      const deltaCaja = datosCaja({ [pagoEliminado.metodo]: -(Number(pagoEliminado.monto) || 0) });
      if (Object.keys(deltaCaja).length > 0) batch.set(refCaja, deltaCaja, { merge: true });
      await batch.commit();

      await registrarAuditoria(
        "Eliminado",
        "Pagos pendientes",
        `Abono/pago eliminado en deuda de ${venta.cliente || "Cliente"} (ID: ${venta.id.slice(0, 8)})`,
        `Pago eliminado: ${etiquetaTipoPago(pagoEliminado.tipo)} · ${pagoEliminado.metodo}: ${fmtPago(pagoEliminado)} · Nuevo saldo pendiente: $${nuevoPendiente.toFixed(2)}`
      );

      if (editPagoIdx === idx) setEditPagoIdx(null);
    } catch (e) {
      console.error("Error al eliminar el pago pendiente:", e);
    } finally {
      setGuardandoPendiente(false);
    }
  };

  // Abono
  const abonoMontoNum = parseFloat(abonoMonto) || 0;
  const abonoDolares = aDolares(abonoMetodo, abonoMontoNum);
  const validarAbono = (): string | null => {
    if (!ventaPendienteActual) return "Venta no encontrada.";
    if (abonoMontoNum <= 0) return "Ingresa el monto del abono.";
    if (necesitaReferencia(abonoMetodo) && abonoRef.length !== 4) return "Ingresa los 4 últimos dígitos de la referencia.";
    if (abonoDolares > ventaPendienteActual.montoPendiente + TOLERANCIA) return "El abono no puede ser mayor a lo que debe.";
    return null;
  };
  const errorAbono = validarAbono();

  const procesarAbono = async () => {
    const venta = ventaPendienteActual;
    if (!venta || guardandoPendiente || validarAbono()) return;
    setGuardandoPendiente(true);
    try {
      const nuevoPago = {
        fecha: new Date().toISOString(),
        tipo: "abono",
        metodo: abonoMetodo,
        monto: Number(abonoMontoNum.toFixed(2)),
        montoDolares: Number(abonoDolares.toFixed(2)),
        referencia: necesitaReferencia(abonoMetodo) ? abonoRef : ""
      };
      const pagos = [...(venta.pagos || []), nuevoPago];
      const nuevoPendiente = Math.max(0, Number((venta.montoPendiente - abonoDolares).toFixed(2)));
      const completo = nuevoPendiente <= TOLERANCIA; // si el abono cubre todo, la venta queda completa

      const batchAbono = writeBatch(db);
      batchAbono.update(doc(db, COLLECTION_VENTAS, venta.id), {
        pagos,
        metodoPago: resumenMetodos(pagos),
        referencia: resumenReferencias(pagos),
        montoPendiente: completo ? 0 : nuevoPendiente,
        pendiente: !completo
      });
      const deltaCajaAbono = datosCaja({ [abonoMetodo]: abonoMontoNum });
      if (Object.keys(deltaCajaAbono).length > 0) batchAbono.set(refCaja, deltaCajaAbono, { merge: true });
      await batchAbono.commit();

      setAbonoMonto("");
      setAbonoRef("");
      if (completo) cerrarPendiente();
      else setModoPendiente("detalle");
    } catch (e) {
      console.error("Error al registrar abono:", e);
    } finally {
      setGuardandoPendiente(false);
    }
  };

  // Pago finalizado
  const autoFinal = pagoFinal.metodos.length === 1;
  const debeDolares = ventaPendienteActual ? ventaPendienteActual.montoPendiente : 0;
  const debeBs = debeDolares * tasaBcvSegura;
  const pagosFinalPreview = ventaPendienteActual
    ? armarPagos(pagoFinal, autoFinal, debeDolares, debeBs, "final", "")
    : [];
  const pagadoFinalDolares = sumaDolares(pagosFinalPreview);
  const validarFinal = (): string | null => {
    if (!ventaPendienteActual) return "Venta no encontrada.";
    if (pagosFinalPreview.some((p) => necesitaReferencia(p.metodo) && p.referencia.length !== 4)) {
      return "Ingresa los 4 últimos dígitos de la referencia.";
    }
    if (pagadoFinalDolares < debeDolares - TOLERANCIA) return `Faltan ${fmtDolaresYBs(debeDolares - pagadoFinalDolares)} por cubrir.`;
    return null;
  };
  const errorFinal = validarFinal();

  const procesarPagoFinalizado = async () => {
    const venta = ventaPendienteActual;
    if (!venta || guardandoPendiente || validarFinal()) return;
    setGuardandoPendiente(true);
    try {
      const fecha = new Date().toISOString();
      const nuevos = armarPagos(pagoFinal, autoFinal, debeDolares, debeBs, "final", fecha);
      const pagos = [...(venta.pagos || []), ...nuevos];

      const batchFinal = writeBatch(db);
      batchFinal.update(doc(db, COLLECTION_VENTAS, venta.id), {
        pagos,
        metodoPago: resumenMetodos(pagos),
        referencia: resumenReferencias(pagos),
        pendiente: false,
        montoPendiente: 0,
        fechaFinalizado: fecha
      });
      const deltaCajaFinal = datosCaja(sumarPorMetodo(nuevos));
      if (Object.keys(deltaCajaFinal).length > 0) batchFinal.set(refCaja, deltaCajaFinal, { merge: true });
      await batchFinal.commit();
      cerrarPendiente();
    } catch (e) {
      console.error("Error al finalizar pago:", e);
    } finally {
      setGuardandoPendiente(false);
    }
  };

  // --- DEVOLUCIONES Y CAMBIOS ---
  // Si la venta tuvo una rebaja, se mantiene la misma proporción en lo que queda de la venta
  // (en ventas sin rebaja el factor es 1 y nada cambia)
  const factoresVenta = (venta: any) => {
    const sumaOriginalD = venta.items.reduce((a: number, i: any) => a + i.pVenta * i.qty, 0);
    const sumaOriginalBs = venta.items.reduce((a: number, i: any) => a + i.pFinalBs * i.qty, 0);
    let factorD = sumaOriginalD > 0 ? venta.totalDolares / sumaOriginalD : 1;
    let factorBs = sumaOriginalBs > 0 ? venta.totalBs / sumaOriginalBs : 1;
    if (!isFinite(factorD) || Math.abs(factorD - 1) < 1e-6) factorD = 1;
    if (!isFinite(factorBs) || Math.abs(factorBs - 1) < 1e-6) factorBs = 1;
    return { factorD, factorBs };
  };

  const ventaDev = sales.find((s: any) => s.id === ventaDevId) || null;

  // Productos seleccionados para devolver (cada uno con su cantidad)
  const itemsDevSel: { idx: number; item: any; qty: number }[] = ventaDev
    ? Object.entries(devSel)
        .map(([k, q]) => {
          const item = ventaDev.items[Number(k)];
          return { idx: Number(k), item, qty: item ? Math.min(item.qty, Math.max(0, Math.floor(Number(q) || 0))) : 0 };
        })
        .filter((x) => x.item && x.qty > 0)
    : [];

  // Unidades devueltas y unidades nuevas por producto (para el stock)
  const devueltoPorId: Record<string, number> = {};
  itemsDevSel.forEach((x) => { devueltoPorId[x.item.id] = (devueltoPorId[x.item.id] || 0) + x.qty; });
  // Stock disponible de un producto nuevo (si también se devuelve ese producto, esas unidades vuelven al stock)
  const stockDisponibleCambio = (id: string) => {
    const p = products.find((pr) => pr.id === id);
    return (p ? p.cantidad : 0) + (devueltoPorId[id] || 0);
  };
  const lineasCambio: { id: string; qty: number; producto: any }[] = cambioNuevos
    .map((l) => ({ ...l, producto: products.find((p) => p.id === l.id) || null }))
    .filter((l: any) => l.producto && l.qty > 0);
  const nuevoPorId: Record<string, number> = {};
  lineasCambio.forEach((l) => { nuevoPorId[l.id] = (nuevoPorId[l.id] || 0) + l.qty; });

  // Resultado de la operación: nuevos ítems, nuevos totales y saldo entre cliente y negocio
  const calcDev = (() => {
    if (!ventaDev || itemsDevSel.length === 0) return null;
    const itemsRestantes = ventaDev.items.flatMap((it: any, i: number) => {
      const q = itemsDevSel.find((x) => x.idx === i)?.qty || 0;
      return it.qty - q > 0 ? [{ ...it, qty: it.qty - q }] : [];
    });
    const itemsNuevos: any[] = tipoDevolucion === "cambio"
      ? lineasCambio.map((l) => {
          const c = calcularPrecios(l.producto.pCompra);
          return { ...l.producto, pVenta: c.pVenta, pFinalBs: c.pFinalBs, qty: l.qty };
        })
      : [];
    const itemsFinales = [...itemsRestantes, ...itemsNuevos];
    const { factorD, factorBs } = factoresVenta(ventaDev);
    const nuevoTotalDolares = redondear(itemsFinales.reduce((a: number, i: any) => a + i.pVenta * i.qty, 0) * factorD);
    const nuevoTotalBs = redondear(itemsFinales.reduce((a: number, i: any) => a + i.pFinalBs * i.qty, 0) * factorBs);
    // La diferencia del cambio/devolución es exclusivamente la variación en el total de la venta:
    // Si cambia un producto de $4.25 por otro de $4.25, nuevoTotalDolares === ventaDev.totalDolares y saldo === 0.
    // Si la venta tenía una deuda pendiente previa, esa deuda (ventaDev.montoPendiente) se conserva aparte y no se suma como diferencia nueva.
    const saldo = redondear(nuevoTotalDolares - redondear(ventaDev.totalDolares || 0));
    return {
      itemsFinales,
      itemsNuevos,
      nuevoTotalDolares,
      nuevoTotalBs,
      saldo,
      valorDevueltoDolares: redondear(itemsDevSel.reduce((a, x) => a + x.item.pVenta * x.qty, 0)),
      valorNuevoDolares: redondear(itemsNuevos.reduce((a: number, i: any) => a + i.pVenta * i.qty, 0))
    };
  })();

  const saldoDev = calcDev ? calcDev.saldo : 0;
  const esVentaPendienteDev = !!(ventaDev && ventaDev.pendiente);
  // Si el cliente debe pagar y la venta ya era pendiente, simplemente aumenta lo que debe (no se cobra ahora)
  const liquidaAhora = !!calcDev && (saldoDev < -TOLERANCIA || (saldoDev > TOLERANCIA && !esVentaPendienteDev));
  // Comisión en BS aplicada al reembolso/devolución (se descuenta del monto restante a entregar al cliente)
  const comisionDevBsNum = saldoDev < -TOLERANCIA ? redondear(Math.max(0, parseFloat(comisionDevolucionBs) || 0)) : 0;
  const comisionDevDolaresNum = redondear(comisionDevBsNum / tasaBcvSegura);
  const reembolsoBrutoDolares = saldoDev < -TOLERANCIA ? Math.abs(saldoDev) : 0;
  const reembolsoBrutoBs = reembolsoBrutoDolares * tasaBcvSegura;
  const restanteReembolsoBs = saldoDev < -TOLERANCIA ? Math.max(0, redondear(reembolsoBrutoBs - comisionDevBsNum)) : 0;
  const restanteReembolsoDolares = saldoDev < -TOLERANCIA ? redondear(restanteReembolsoBs / tasaBcvSegura) : 0;
  // Monto sugerido a entregar/cobrar (en reembolsos se descuenta la comisión en BS)
  const liqObjetivoDolares = liquidaAhora
    ? (saldoDev < -TOLERANCIA ? restanteReembolsoDolares : Math.abs(saldoDev))
    : 0;
  const liqObjetivoBs = liquidaAhora
    ? (saldoDev < -TOLERANCIA ? restanteReembolsoBs : Math.abs(saldoDev) * tasaBcvSegura)
    : 0;
  // Pagos de la liquidación (uno o varios métodos). Con un solo método y sin monto escrito, se usa el sugerido.
  const pagosLiqPrev: any[] = liquidaAhora
    ? formLiq.metodos
        .map((m) => {
          const txt = formLiq.montos[m];
          const escrito = txt !== undefined && txt !== "";
          const monto = escrito
            ? (parseFloat(txt) || 0)
            : (formLiq.metodos.length === 1 ? (m === "Divisas" ? liqObjetivoDolares : liqObjetivoBs) : 0);
          const montoDolares = !escrito && formLiq.metodos.length === 1 ? liqObjetivoDolares : aDolares(m, monto);
          return {
            metodo: m,
            monto: redondear(monto),
            montoDolares: redondear(montoDolares),
            referencia: necesitaReferencia(m) ? (formLiq.refs[m] || "") : ""
          };
        })
        .filter((p) => p.monto > 0)
    : [];
  const liqDolares = sumaDolares(pagosLiqPrev);
  // Equivalente en BS de lo entregado/cobrado (los BS tal cual, las divisas a tasa BCV)
  const liqBs = pagosLiqPrev.reduce((a, p) => a + (p.metodo === "Divisas" ? p.montoDolares * tasaBcvSegura : p.monto), 0);
  const liqBsConComision = saldoDev < -TOLERANCIA ? redondear(liqBs + comisionDevBsNum) : redondear(liqBs);

  const validarDevolucion = (): string | null => {
    if (!ventaDev) return "Selecciona la venta.";
    if (itemsDevSel.length === 0) return "Selecciona al menos un producto a devolver.";
    if (tipoDevolucion === "cambio") {
      if (lineasCambio.length === 0) return "Agrega al menos un producto de reemplazo.";
      const sinStock = Object.keys(nuevoPorId).find((id) => nuevoPorId[id] > stockDisponibleCambio(id));
      if (sinStock) return `No hay suficiente stock de ${products.find((p) => p.id === sinStock)?.nombre || "un producto nuevo"}.`;
    }
    if (liquidaAhora) {
      if (saldoDev < -TOLERANCIA && comisionDevBsNum > reembolsoBrutoBs + 0.01) {
        return `La comisión (${fmtBs(comisionDevBsNum)} BS) no puede superar el reembolso (${fmtBs(reembolsoBrutoBs)} BS).`;
      }
      if (pagosLiqPrev.length === 0) return saldoDev < 0 ? "Indica el monto a entregar al cliente." : "Indica el monto que paga el cliente.";
      if (pagosLiqPrev.some((p) => necesitaReferencia(p.metodo) && p.referencia.length !== 4)) return "Ingresa los 4 últimos dígitos de la referencia.";
      if (saldoDev > 0 && liqDolares < saldoDev - TOLERANCIA) return `El cliente debe pagar ${fmtDolaresYBs(saldoDev)}.`;
      if (saldoDev < 0 && liqBsConComision > reembolsoBrutoBs + 0.5) {
        return `El reembolso más comisión (${fmtBs(liqBsConComision)} BS) supera el total a devolver (${fmtBs(reembolsoBrutoBs)} BS).`;
      }
    }
    return null;
  };
  const errorDevolucion = validarDevolucion();

  const cerrarModalDevolucion = () => {
    setModalDevolucionOpen(false);
    setBusquedaVentaDev("");
    setVentaDevId(null);
    setDevSel({});
    setTipoDevolucion("devolucion");
    setCambioNuevos([]);
    formLiq.reset();
    setBusquedaCambio("");
    setComisionDevolucion("");
    setComisionDevolucionBs("");
  };

  const alternarItemDev = (idx: number) => {
    setDevSel((prev) => {
      const n = { ...prev };
      if (n[idx]) delete n[idx];
      else n[idx] = 1;
      return n;
    });
    formLiq.resetMontos();
  };

  const cambiarCantidadDevolver = (idx: number, delta: number) => {
    if (!ventaDev) return;
    const max = ventaDev.items[idx]?.qty || 1;
    setDevSel((prev) => ({ ...prev, [idx]: Math.min(max, Math.max(1, (prev[idx] || 1) + delta)) }));
    formLiq.resetMontos();
  };

  const agregarProductoCambio = (id: string) => {
    if (!id) return;
    const yaAgregado = cambioNuevos.find((l) => l.id === id)?.qty || 0;
    if (yaAgregado + 1 > stockDisponibleCambio(id)) return;
    setCambioNuevos((prev) => {
      const ex = prev.find((l) => l.id === id);
      if (ex) return prev.map((l) => (l.id === id ? { ...l, qty: l.qty + 1 } : l));
      return [...prev, { id, qty: 1 }];
    });
    formLiq.resetMontos();
  };

  const cambiarCantidadCambio = (id: string, delta: number) => {
    setCambioNuevos((prev) =>
      prev.flatMap((l) => {
        if (l.id !== id) return [l];
        const n = l.qty + delta;
        return n < 1 ? [] : [{ ...l, qty: n }];
      })
    );
    formLiq.resetMontos();
  };

  const procesarDevolucionOCambio = async () => {
    if (guardandoDevolucionState || validarDevolucion() || !ventaDev || !calcDev) return;
    setGuardandoDevolucionState(true);

    try {
      const fecha = new Date().toISOString();
      const batch = writeBatch(db);

      // Stock: vuelve lo devuelto y sale lo entregado en el cambio (un solo ajuste por producto)
      const deltaStock: Record<string, number> = {};
      Object.entries(devueltoPorId).forEach(([id, q]) => { deltaStock[id] = (deltaStock[id] || 0) + q; });
      if (tipoDevolucion === "cambio") {
        Object.entries(nuevoPorId).forEach(([id, q]) => { deltaStock[id] = (deltaStock[id] || 0) - q; });
      }
      Object.entries(deltaStock).forEach(([id, d]) => {
        if (d !== 0 && products.some((p) => p.id === id)) {
          batch.update(doc(db, COLLECTION_INVENTARIO, id), { cantidad: increment(d) });
        }
      });

      // Pagos: si hay dinero que entregar o cobrar, queda registrado dentro de la venta
      let pagos = obtenerPagosVenta(ventaDev);
      let liquidacion: any = null;
      if (liquidaAhora) {
        const signo = saldoDev < 0 ? -1 : 1;
        const pagosLiq = pagosLiqPrev.map((p) => ({
          fecha,
          tipo: saldoDev < 0 ? "devolucion" : "cambio",
          metodo: p.metodo,
          monto: signo * p.monto,
          montoDolares: signo * p.montoDolares,
          referencia: p.referencia
        }));
        pagos = [...pagos, ...pagosLiq];
        liquidacion = {
          sentido: saldoDev < 0 ? "entregar" : "cobrar",
          metodo: Array.from(new Set(pagosLiqPrev.map((p) => p.metodo))).join(" + "),
          pagos: pagosLiqPrev,
          montoDolares: redondear(liqDolares),
          montoBs: redondear(liqBs)
        };
      }

      // Estado de pendiente de la venta: se ajusta la deuda anterior con la diferencia neta del cambio/devolución
      let pendiente = !!ventaDev.pendiente;
      let montoPendiente = redondear(ventaDev.montoPendiente || 0);
      if (ventaDev.pendiente) {
        const deudaActualizada = redondear(montoPendiente + saldoDev);
        if (deudaActualizada > TOLERANCIA) {
          pendiente = true;
          montoPendiente = deudaActualizada;
        } else {
          pendiente = false;
          montoPendiente = 0;
        }
      }

      const ventaAnulada = calcDev.itemsFinales.length === 0;
      batch.update(doc(db, COLLECTION_VENTAS, ventaDev.id), {
        items: calcDev.itemsFinales,
        totalDolares: calcDev.nuevoTotalDolares,
        totalBs: calcDev.nuevoTotalBs,
        pagos,
        metodoPago: resumenMetodos(pagos) || (ventaAnulada ? "Devuelta" : "Pendiente"),
        referencia: resumenReferencias(pagos),
        pendiente,
        montoPendiente,
        devuelta: ventaAnulada
      });

      const itemsDevueltos = itemsDevSel.map((x) => ({ nombre: x.item.nombre, codigo: x.item.codigo || "", qty: x.qty }));
      const itemsNuevosReg = tipoDevolucion === "cambio"
        ? lineasCambio.map((l) => ({ nombre: l.producto.nombre, codigo: l.producto.codigo || "", qty: l.qty }))
        : [];
      const txt = (arr: { nombre: string; qty: number }[]) => arr.map((i) => `${i.qty}x ${i.nombre}`).join(", ");

      const detalleOperacion =
        tipoDevolucion === "devolucion"
          ? (ventaAnulada ? `Devolución de ${txt(itemsDevueltos)} (venta devuelta por completo)` : `Devolución parcial de ${txt(itemsDevueltos)}`)
          : `Cambio de [${txt(itemsDevueltos)}] por [${txt(itemsNuevosReg)}]`;

      const reembolsoEntregadoBs = liquidacion && liquidacion.sentido === "entregar" ? redondear(liquidacion.montoBs) : 0;
      const reembolsoEntregadoDolares = liquidacion && liquidacion.sentido === "entregar" ? redondear(liquidacion.montoDolares) : 0;
      const comisionGuardadaBs = liquidacion && liquidacion.sentido === "entregar" ? comisionDevBsNum : 0;
      const comisionGuardadaDolares = liquidacion && liquidacion.sentido === "entregar" ? comisionDevDolaresNum : 0;

      batch.set(doc(collection(db, COLLECTION_DEVOLUCIONES)), {
        fecha,
        ventaId: ventaDev.id,
        tipo: tipoDevolucion,
        detalle: detalleOperacion,
        productoDevuelto: txt(itemsDevueltos),
        cantidadDevuelta: itemsDevueltos.reduce((a, i) => a + i.qty, 0),
        productoNuevo: tipoDevolucion === "cambio" ? txt(itemsNuevosReg) : "N/A",
        cantidadNueva: itemsNuevosReg.reduce((a, i) => a + i.qty, 0),
        itemsDevueltos,
        itemsNuevos: itemsNuevosReg,
        diferenciaDolares: saldoDev,
        liquidacion,
        montoReembolsoBrutoBs: liquidacion && liquidacion.sentido === "entregar" ? redondear(reembolsoBrutoBs) : 0,
        comisionBs: comisionGuardadaBs,
        comisionDolares: comisionGuardadaDolares,
        montoReembolsoBs: reembolsoEntregadoBs,
        montoReembolsoDolares: reembolsoEntregadoDolares,
        comision: comisionGuardadaBs > 0 ? `${fmtBs(comisionGuardadaBs)} BS` : (comisionDevolucion || "Sin comisión"),
        notaComision: comisionDevolucion.trim()
      });

      if (liquidaAhora && pagosLiqPrev.length > 0) {
        const mapaCajaDev = sumarPorMetodo(pagos.slice(pagos.length - pagosLiqPrev.length));
        if (liquidacion && liquidacion.sentido === "entregar" && comisionGuardadaBs > 0) {
          const metodoComDev = pagosLiqPrev.find((p) => p.metodo !== "Divisas")?.metodo || "Pago movil";
          mapaCajaDev[metodoComDev] = (mapaCajaDev[metodoComDev] || 0) - comisionGuardadaBs;
        }
        const deltaCajaDev = datosCaja(mapaCajaDev);
        if (Object.keys(deltaCajaDev).length > 0) batch.set(refCaja, deltaCajaDev, { merge: true });
      }
      await batch.commit();
      cerrarModalDevolucion();
    } catch (e: any) {
      console.error("Error al procesar devolución:", e);
    } finally {
      setTimeout(() => setGuardandoDevolucionState(false), 2000);
    }
  };

  // --- EDITAR VENTA ---
  const ventaEdit = sales.find((s: any) => s.id === editVentaId) || null;

  const origQtyPorId: Record<string, number> = {};
  (ventaEdit ? ventaEdit.items : []).forEach((i: any) => { origQtyPorId[i.id] = (origQtyPorId[i.id] || 0) + i.qty; });
  const editQtyPorId: Record<string, number> = {};
  editItems.forEach((i: any) => { editQtyPorId[i.id] = (editQtyPorId[i.id] || 0) + i.qty; });
  // Stock disponible para la venta editada: lo que hay en inventario más lo que esta venta ya tenía separado
  const stockDisponibleEdit = (id: string) => {
    const p = products.find((pr) => pr.id === id);
    return (p ? p.cantidad : 0) + (origQtyPorId[id] || 0);
  };

  const calcEdit = (() => {
    if (!ventaEdit) return null;
    const { factorD, factorBs } = factoresVenta(ventaEdit);
    const sumD = editItems.reduce((a: number, i: any) => a + i.pVenta * i.qty, 0);
    const sumBs = editItems.reduce((a: number, i: any) => a + i.pFinalBs * i.qty, 0);
    const calcD = redondear(sumD * factorD);
    const calcBs = redondear(sumBs * factorBs);
    const edD = editTotal ? parseFloat(editTotal.d) : NaN;
    const edBs = editTotal ? parseFloat(editTotal.bs) : NaN;
    const hayTotalEdit = editItems.length > 0 && !isNaN(edD) && !isNaN(edBs) && edD > 0 && edBs > 0;
    const totalD = hayTotalEdit ? redondear(edD) : calcD;
    const totalBs = hayTotalEdit ? redondear(edBs) : calcBs;
    const pagadoPrevio = sumaDolares(obtenerPagosVenta(ventaEdit));
    // saldo > 0: el cliente debe pagar. saldo < 0: el negocio debe devolver dinero.
    const saldo = redondear(totalD - pagadoPrevio);
    return { sumD, sumBs, calcD, calcBs, hayTotalEdit, totalD, totalBs, pagadoPrevio, saldo };
  })();

  const editarTotalEditDolares = (v: string) => {
    const n = parseFloat(v);
    setEditTotal({ d: v, bs: !isNaN(n) && n > 0 ? (n * tasaBcvSegura).toFixed(2) : "" });
  };
  const editarTotalEditBs = (v: string) => {
    const n = parseFloat(v);
    setEditTotal({ bs: v, d: !isNaN(n) && n > 0 ? (n / tasaBcvSegura).toFixed(2) : "" });
  };

  const saldoEd = calcEdit ? calcEdit.saldo : 0;
  const esPendienteEd = !!(ventaEdit && ventaEdit.pendiente);
  const liqAhoraEd = !!calcEdit && (saldoEd < -TOLERANCIA || (saldoEd > TOLERANCIA && !esPendienteEd));
  const liqAutoEd = liqAhoraEd
    ? (editMetodoLiq === "Divisas" ? Math.abs(saldoEd) : Math.abs(saldoEd) * tasaBcvSegura)
    : 0;
  const liqMontoEd = editMontoLiq !== "" ? (parseFloat(editMontoLiq) || 0) : liqAutoEd;
  const liqDolaresEd = aDolares(editMetodoLiq, liqMontoEd);

  const itemsEditIguales = !!ventaEdit
    && editItems.length === ventaEdit.items.length
    && editItems.every((it: any, i: number) => {
      const o = ventaEdit.items[i];
      return o && it.id === o.id && it.qty === o.qty && it.pVenta === o.pVenta && it.pFinalBs === o.pFinalBs;
    });

  const validarEdicion = (): string | null => {
    if (!ventaEdit || !calcEdit) return "Venta no encontrada.";
    if (editItems.length === 0) return "La venta debe tener al menos un producto. Para devolver todo usa Devoluciones.";
    const sinStock = Object.keys(editQtyPorId).find((id) => editQtyPorId[id] > stockDisponibleEdit(id));
    if (sinStock) return `No hay suficiente stock de ${editItems.find((i: any) => i.id === sinStock)?.nombre || "un producto"}.`;
    if (calcEdit.totalD <= 0 || calcEdit.totalBs <= 0) return "El total debe ser mayor a 0.";
    if (
      itemsEditIguales &&
      Math.abs(calcEdit.totalD - ventaEdit.totalDolares) < 0.005 &&
      Math.abs(calcEdit.totalBs - ventaEdit.totalBs) < 0.005 &&
      editConcepto.trim() === (ventaEdit.concepto || "").trim()
    ) return "No hay cambios para guardar.";
    if (liqAhoraEd) {
      if (liqMontoEd <= 0) return saldoEd < 0 ? "Indica el monto a entregar al cliente." : "Indica el monto que paga el cliente.";
      if (necesitaReferencia(editMetodoLiq) && editRefLiq.length !== 4) return "Ingresa los 4 últimos dígitos de la referencia.";
      if (saldoEd > 0 && liqDolaresEd < saldoEd - TOLERANCIA) return `El cliente debe pagar ${fmtDolaresYBs(saldoEd)}.`;
      if (saldoEd < 0 && liqDolaresEd > -saldoEd + TOLERANCIA) return `No puedes entregar más de ${fmtDolaresYBs(-saldoEd)}.`;
    }
    return null;
  };
  const errorEdicion = validarEdicion();

  const abrirEditarVenta = (sale: any) => {
    setEditVentaId(sale.id);
    setEditItems(sale.items.map((i: any) => ({ ...i })));
    setEditTotal(null);
    setEditConcepto(sale.concepto || "");
    setEditBusqueda("");
    setEditMetodoLiq("Efectivo");
    setEditMontoLiq("");
    setEditRefLiq("");
  };

  const cerrarEditarVenta = () => {
    setEditVentaId(null);
    setEditItems([]);
    setEditTotal(null);
    setEditConcepto("");
    setEditBusqueda("");
    setEditMetodoLiq("Efectivo");
    setEditMontoLiq("");
    setEditRefLiq("");
  };

  const agregarProductoEdit = (prod: any) => {
    if ((editQtyPorId[prod.id] || 0) + 1 > stockDisponibleEdit(prod.id)) return;
    const c = calcularPrecios(prod.pCompra);
    setEditItems((prev) => {
      const i = prev.findIndex((it: any) => it.id === prod.id && it.pVenta === c.pVenta && it.pFinalBs === c.pFinalBs);
      if (i >= 0) return prev.map((it: any, k: number) => (k === i ? { ...it, qty: it.qty + 1 } : it));
      return [...prev, { ...prod, pVenta: c.pVenta, pFinalBs: c.pFinalBs, qty: 1 }];
    });
    setEditMontoLiq("");
  };

  const cambiarCantidadEdit = (idx: number, delta: number) => {
    const item = editItems[idx];
    if (!item) return;
    if (delta > 0 && (editQtyPorId[item.id] || 0) + 1 > stockDisponibleEdit(item.id)) return;
    setEditItems((prev) => prev.map((it: any, k: number) => (k === idx ? { ...it, qty: Math.max(1, it.qty + delta) } : it)));
    setEditMontoLiq("");
  };

  const quitarItemEdit = (idx: number) => {
    setEditItems((prev) => prev.filter((_: any, k: number) => k !== idx));
    setEditMontoLiq("");
  };

  const guardarEdicionVenta = async () => {
    if (guardandoEdicion || validarEdicion() || !ventaEdit || !calcEdit) return;
    setGuardandoEdicion(true);
    try {
      const fecha = new Date().toISOString();
      const batch = writeBatch(db);

      // Stock: lo que se quita vuelve al inventario y lo que se agrega se descuenta
      const ids = Array.from(new Set([...Object.keys(origQtyPorId), ...Object.keys(editQtyPorId)]));
      ids.forEach((id) => {
        const d = (origQtyPorId[id] || 0) - (editQtyPorId[id] || 0);
        if (d !== 0 && products.some((p) => p.id === id)) {
          batch.update(doc(db, COLLECTION_INVENTARIO, id), { cantidad: increment(d) });
        }
      });

      // Pagos: la diferencia de dinero (a favor o en contra) queda registrada en la venta y en la caja
      let pagos = obtenerPagosVenta(ventaEdit);
      if (liqAhoraEd) {
        const signo = saldoEd < 0 ? -1 : 1;
        pagos = [
          ...pagos,
          {
            fecha,
            tipo: "edicion",
            metodo: editMetodoLiq,
            monto: signo * redondear(liqMontoEd),
            montoDolares: signo * redondear(liqDolaresEd),
            referencia: necesitaReferencia(editMetodoLiq) ? editRefLiq : ""
          }
        ];
      }

      // Estado de pendiente de la venta
      let pendiente = !!ventaEdit.pendiente;
      let montoPendiente = ventaEdit.montoPendiente || 0;
      if (ventaEdit.pendiente) {
        if (saldoEd > TOLERANCIA) {
          montoPendiente = saldoEd;
        } else {
          pendiente = false;
          montoPendiente = 0;
        }
      }

      const textoItems = (arr: any[]) => arr.map((i: any) => `${i.qty}x ${i.nombre}`).join(", ");
      const registroEdicion = {
        fecha,
        totalAntesDolares: ventaEdit.totalDolares,
        totalAntesBs: ventaEdit.totalBs,
        totalDespuesDolares: calcEdit.totalD,
        totalDespuesBs: calcEdit.totalBs,
        itemsAntes: textoItems(ventaEdit.items),
        itemsDespues: textoItems(editItems),
        saldoDolares: saldoEd,
        ...(editConcepto.trim() !== (ventaEdit.concepto || "").trim()
          ? { conceptoAntes: ventaEdit.concepto || "", conceptoDespues: editConcepto.trim() }
          : {})
      };

      batch.update(doc(db, COLLECTION_VENTAS, ventaEdit.id), {
        items: editItems,
        totalDolares: calcEdit.totalD,
        totalBs: calcEdit.totalBs,
        precioOriginalDolares: redondear(calcEdit.sumD),
        precioOriginalBs: redondear(calcEdit.sumBs),
        pagos,
        metodoPago: resumenMetodos(pagos) || "Pendiente",
        referencia: resumenReferencias(pagos),
        pendiente,
        montoPendiente: redondear(montoPendiente),
        concepto: editConcepto.trim(),
        editada: true,
        fechaEdicion: fecha,
        ediciones: [...(ventaEdit.ediciones || []), registroEdicion]
      });

      if (liqAhoraEd) {
        const signoEd = saldoEd < 0 ? -1 : 1;
        const deltaCajaEd = datosCaja({ [editMetodoLiq]: signoEd * liqMontoEd });
        if (Object.keys(deltaCajaEd).length > 0) batch.set(refCaja, deltaCajaEd, { merge: true });
      }
      await batch.commit();
      await registrarAuditoria(
        "Editado",
        "Ventas",
        `Venta editada (ID: ${ventaEdit.id.slice(0, 8)})${ventaEdit.cliente ? ` · Cliente: ${ventaEdit.cliente}` : ""}`,
        `Total antes: $${ventaEdit.totalDolares.toFixed(2)} (${textoItems(ventaEdit.items)})
Total después: $${calcEdit.totalD.toFixed(2)} (${textoItems(editItems)})`
      );
      cerrarEditarVenta();
    } catch (e: any) {
      console.error("Error al editar la venta:", e);
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const eliminarVenta = async (sale: any) => {
    const esPrestamo = sale.tipo === "prestamo";
    const titulo = esPrestamo
      ? `el préstamo de ${sale.cliente || "Cliente"}`
      : `la venta #${sale.id.slice(0, 8)} por $${(sale.totalDolares || 0).toFixed(2)}`;
    if (!window.confirm(`¿Eliminar ${titulo}? Se devolverán los productos al inventario, se revertirán los movimientos de caja y quedará registrado en la bitácora de auditoría.`)) return;

    try {
      const batch = writeBatch(db);
      // 1. Devolver stock al inventario si tiene productos
      (sale.items || []).forEach((item: any) => {
        if (item.id && products.some((p) => p.id === item.id)) {
          batch.update(doc(db, COLLECTION_INVENTARIO, item.id), { cantidad: increment(item.qty || 0) });
        }
      });

      // 2. Revertir en caja todos los pagos registrados en esta venta (o el monto prestado si fue préstamo)
      const pagosVenta = obtenerPagosVenta(sale);
      const movimientosCaja = sumarPorMetodo(pagosVenta);
      if (esPrestamo && sale.prestamo?.moneda && sale.prestamo?.montoPrestadoNativo) {
        // Si es un préstamo, al crearse salió el dinero prestado y entraron los abonos
        movimientosCaja[sale.prestamo.moneda] = (movimientosCaja[sale.prestamo.moneda] || 0) - Number(sale.prestamo.montoPrestadoNativo);
      }
      const inversoCaja: Record<string, number> = {};
      Object.entries(movimientosCaja).forEach(([metodo, monto]) => {
        inversoCaja[metodo] = -monto;
      });
      const deltaCaja = datosCaja(inversoCaja);
      if (Object.keys(deltaCaja).length > 0) batch.set(refCaja, deltaCaja, { merge: true });

      // 3. Eliminar el documento
      batch.delete(doc(db, COLLECTION_VENTAS, sale.id));
      await batch.commit();

      const detalleItems = (sale.items || []).map((i: any) => `${i.qty}x ${i.nombre}`).join(", ");
      await registrarAuditoria(
        "Eliminado",
        esPrestamo ? "Pagos pendientes" : "Ventas",
        esPrestamo
          ? `Préstamo eliminado: ${sale.cliente || "Cliente"} (ID: ${sale.id.slice(0, 8)})`
          : `Venta eliminada (ID: ${sale.id.slice(0, 8)}) · Total: $${(sale.totalDolares || 0).toFixed(2)}`,
        `Fecha original: ${new Date(sale.fecha).toLocaleString()}${sale.cliente ? ` · Cliente: ${sale.cliente}` : ""}${detalleItems ? `
Productos: ${detalleItems}` : ""}`
      );

      if (pendienteId === sale.id) cerrarPendiente();
      if (editVentaId === sale.id) cerrarEditarVenta();
    } catch (e) {
      console.error("Error al eliminar la venta:", e);
    }
  };

  const NOMBRES_MESES = [
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"
  ];

  // --- FILTRO DE PERIODO (lista de ventas y reporte) ---
  const dentroDelFiltro = (fechaIso: string) => {
    const f = new Date(fechaIso);
    const ahora = new Date();
    if (filtroVentas === "dia") {
      return f.toDateString() === ahora.toDateString();
    } else if (filtroVentas === "semana") {
      const unaSemanaAtras = new Date();
      unaSemanaAtras.setDate(ahora.getDate() - 7);
      return f >= unaSemanaAtras;
    } else if (filtroVentas === "mes") {
      return f.getMonth() === mesReporte && f.getFullYear() === anioReporte;
    } else if (filtroVentas === "anual") {
      return f.getFullYear() === anioReporte;
    }
    return true;
  };

  const ventasFiltradas = sales.filter((sale: any) => dentroDelFiltro(sale.fecha));

  const productosFiltradosInventario = products
    .filter(p => 
      p.nombre.toLowerCase().includes(busquedaInventario.toLowerCase()) || 
      p.codigo.toLowerCase().includes(busquedaInventario.toLowerCase())
    )
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));

  const totalProductosRegistrados = products.length;
  const productosStockBajo = products
    .filter(p => Number(p.cantidad) <= 5)
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));

  // --- INTERCAMBIO INTERNO ---
  // Lo recibido y lo dado pueden tener varios métodos de pago, cada uno con su monto y su referencia
  const armarLadoIntercambio = (form: FormPagos) =>
    form.metodos
      .map((m) => ({
        metodo: m,
        monto: redondear(parseFloat(form.montos[m]) || 0),
        referencia: necesitaReferencia(m) ? (form.refs[m] || "") : ""
      }))
      .filter((p) => p.monto > 0);
  const recibidosPrev = armarLadoIntercambio(formRec);
  const entregadosPrev = armarLadoIntercambio(formEnt);

  const validarIntercambio = (): string | null => {
    if (recibidosPrev.length === 0) return "Escribe el monto recibido.";
    if (entregadosPrev.length === 0) return "Escribe el monto dado.";
    if (recibidosPrev.some((p) => necesitaReferencia(p.metodo) && p.referencia.length !== 4)) return "Ingresa los 4 últimos dígitos de la referencia de lo recibido.";
    if (entregadosPrev.some((p) => necesitaReferencia(p.metodo) && p.referencia.length !== 4)) return "Ingresa los 4 últimos dígitos de la referencia de lo dado.";
    return null;
  };
  const errorIntercambio = validarIntercambio();

  const limpiarFormIntercambio = () => {
    formRec.reset();
    formEnt.reset();
    setIntercambioNota("");
  };

  const abrirNuevoIntercambio = () => {
    setIntercambioEditId(null);
    limpiarFormIntercambio();
    setModalIntercambioOpen(true);
  };

  const cargarLadoEnForm = (form: FormPagos, pagos: any[]) => {
    const montos: Record<string, string> = {};
    const refs: Record<string, string> = {};
    pagos.forEach((p) => {
      montos[p.metodo] = String(p.monto);
      refs[p.metodo] = p.referencia || "";
    });
    form.cargar(pagos.map((p) => p.metodo), montos, refs);
  };

  const abrirEditarIntercambio = (it: any) => {
    setIntercambioEditId(it.id);
    cargarLadoEnForm(formRec, pagosIntercambio(it, "recibidos"));
    cargarLadoEnForm(formEnt, pagosIntercambio(it, "entregados"));
    setIntercambioNota(it.nota || "");
    setModalIntercambioOpen(true);
  };

  const cerrarModalIntercambio = () => {
    setModalIntercambioOpen(false);
    setIntercambioEditId(null);
    limpiarFormIntercambio();
  };

  const guardarIntercambio = async () => {
    if (guardandoIntercambio || validarIntercambio()) return;
    setGuardandoIntercambio(true);
    try {
      const datos = {
        recibidos: recibidosPrev,
        entregados: entregadosPrev,
        nota: intercambioNota.trim()
      };
      // Lo que entra a la caja menos lo que sale, con lo nuevo (y lo anterior si se está editando)
      const netoNuevo = restarMapas(sumarPorMetodo(recibidosPrev), sumarPorMetodo(entregadosPrev));
      const original = intercambioEditId ? intercambios.find((it: any) => it.id === intercambioEditId) : null;
      const netoViejo = original
        ? restarMapas(sumarPorMetodo(pagosIntercambio(original, "recibidos")), sumarPorMetodo(pagosIntercambio(original, "entregados")))
        : {};
      const deltaCajaInter = datosCaja(restarMapas(netoNuevo, netoViejo));

      const batchInter = writeBatch(db);
      if (intercambioEditId) {
        batchInter.update(doc(db, COLLECTION_INTERCAMBIOS, intercambioEditId), {
          ...datos,
          // Los intercambios anteriores guardaban un solo método: se reemplazan por las listas nuevas
          recibido: deleteField(),
          entregado: deleteField(),
          editado: true,
          fechaEdicion: new Date().toISOString()
        });
      } else {
        batchInter.set(doc(collection(db, COLLECTION_INTERCAMBIOS)), {
          fecha: new Date().toISOString(),
          ...datos,
          editado: false
        });
      }
      if (Object.keys(deltaCajaInter).length > 0) batchInter.set(refCaja, deltaCajaInter, { merge: true });
      await batchInter.commit();
      if (intercambioEditId && original) {
        await registrarAuditoria(
          "Editado",
          "Intercambio interno",
          `Intercambio editado (ID: ${intercambioEditId.slice(0, 8)})`,
          `Antes: Recibí ${textoPagosLista(pagosIntercambio(original, "recibidos"))} / Di ${textoPagosLista(pagosIntercambio(original, "entregados"))}
Después: Recibí ${textoPagosLista(recibidosPrev)} / Di ${textoPagosLista(entregadosPrev)}`
        );
      }
      cerrarModalIntercambio();
    } catch (e) {
      console.error("Error al guardar el intercambio:", e);
    } finally {
      setGuardandoIntercambio(false);
    }
  };

  const eliminarIntercambio = async (it: any) => {
    if (!window.confirm(`¿Eliminar este intercambio interno (ID: ${it.id.slice(0, 8)})? Se revertirán los montos en caja.`)) return;
    try {
      const rec = pagosIntercambio(it, "recibidos");
      const ent = pagosIntercambio(it, "entregados");
      // Al eliminar, lo que había entrado sale y lo que había salido vuelve
      const netoOriginal = restarMapas(sumarPorMetodo(rec), sumarPorMetodo(ent));
      const inverso: Record<string, number> = {};
      Object.entries(netoOriginal).forEach(([m, v]) => { inverso[m] = -v; });

      const batch = writeBatch(db);
      batch.delete(doc(db, COLLECTION_INTERCAMBIOS, it.id));
      const deltaCaja = datosCaja(inverso);
      if (Object.keys(deltaCaja).length > 0) batch.set(refCaja, deltaCaja, { merge: true });
      await batch.commit();

      await registrarAuditoria(
        "Eliminado",
        "Intercambio interno",
        `Intercambio eliminado (ID: ${it.id.slice(0, 8)})`,
        `Recibí: ${textoPagosLista(rec)} · Di: ${textoPagosLista(ent)}${it.nota ? ` · Nota: ${it.nota}` : ""}`
      );
    } catch (e) {
      console.error("Error eliminando el intercambio:", e);
    }
  };

  // --- GASTOS ---
  const enPeriodo = (fechaIso: string, filtro: string) => {
    const f = new Date(fechaIso);
    const ahora = new Date();
    if (filtro === "dia") return f.toDateString() === ahora.toDateString();
    if (filtro === "semana") {
      const unaSemanaAtras = new Date();
      unaSemanaAtras.setDate(ahora.getDate() - 7);
      return f >= unaSemanaAtras;
    }
    if (filtro === "mes") return f.getMonth() === mesGasto && f.getFullYear() === anioGasto;
    if (filtro === "anual") return f.getFullYear() === anioGasto;
    return true;
  };

  const armarPagosGasto = (form: FormPagos) =>
    form.metodos
      .map((m) => {
        const monto = redondear(parseFloat(form.montos[m]) || 0);
        return {
          metodo: m,
          monto,
          montoDolares: redondear(aDolares(m, monto)),
          referencia: necesitaReferencia(m) ? (form.refs[m] || "") : ""
        };
      })
      .filter((p) => p.monto > 0);
  const pagosGastoPrev = armarPagosGasto(formGasto);
  const comisionGastoBs = redondear(Math.max(0, parseFloat(gastoComision) || 0));
  const comisionGastoDolares = redondear(comisionGastoBs / tasaBcvSegura);
  const metodosBsGasto = formGasto.metodos.filter((m) => m !== "Divisas");
  const metodoComisionActivo = metodosBsGasto.includes(gastoComisionMetodo)
    ? gastoComisionMetodo
    : (metodosBsGasto[0] || "Pago movil");
  const totalGastoConComisionDolares = redondear(sumaDolares(pagosGastoPrev) + comisionGastoDolares);

  // Mapa de salidas de caja de un gasto (pagos + comisión en BS si existe)
  const salidasCajaDeGasto = (pagos: any[], comisionBs: number, comisionMetodo: string) => {
    const r = sumarPorMetodo(pagos || []);
    if ((comisionBs || 0) > 0) {
      const m = comisionMetodo && comisionMetodo !== "Divisas" ? comisionMetodo : "Pago movil";
      r[m] = (r[m] || 0) + comisionBs;
    }
    return r;
  };

  const validarGasto = (): string | null => {
    if (!gastoConcepto.trim()) return "Escribe qué gastaste.";
    if (!gastoFecha) return "Elige la fecha del gasto.";
    if (pagosGastoPrev.length === 0) return "Escribe cuánto pagaste.";
    if (pagosGastoPrev.some((p) => necesitaReferencia(p.metodo) && p.referencia.length !== 4)) return "Ingresa los 4 últimos dígitos de la referencia.";
    return null;
  };
  const errorGasto = validarGasto();

  const abrirNuevoGasto = () => {
    setGastoEditId(null);
    setGastoConcepto("");
    setGastoFecha(fechaLocalTexto(new Date()));
    setGastoNota("");
    setGastoComision("");
    setGastoComisionMetodo("Pago movil");
    formGasto.reset();
    setModalGastoOpen(true);
  };

  const abrirEditarGasto = (g: any) => {
    setGastoEditId(g.id);
    setGastoConcepto(g.concepto || "");
    setGastoFecha(fechaLocalTexto(new Date(g.fecha)));
    setGastoNota(g.nota || "");
    setGastoComision(g.comisionBs ? String(g.comisionBs) : "");
    setGastoComisionMetodo(g.comisionMetodo || "Pago movil");
    cargarLadoEnForm(formGasto, g.pagos || []);
    setModalGastoOpen(true);
  };

  const cerrarModalGasto = () => {
    setModalGastoOpen(false);
    setGastoEditId(null);
    setGastoConcepto("");
    setGastoFecha("");
    setGastoNota("");
    setGastoComision("");
    setGastoComisionMetodo("Pago movil");
    formGasto.reset();
  };

  const guardarGasto = async () => {
    if (guardandoGasto || validarGasto()) return;
    setGuardandoGasto(true);
    try {
      // Si se conserva la misma fecha al editar, se mantiene la hora original
      let fechaIso: string;
      const original = gastoEditId ? gastos.find((g: any) => g.id === gastoEditId) : null;
      if (original && fechaLocalTexto(new Date(original.fecha)) === gastoFecha) fechaIso = original.fecha;
      else if (gastoFecha === fechaLocalTexto(new Date())) fechaIso = new Date().toISOString();
      else fechaIso = new Date(`${gastoFecha}T12:00:00`).toISOString();

      const datos = {
        fecha: fechaIso,
        concepto: gastoConcepto.trim(),
        pagos: pagosGastoPrev,
        comisionBs: comisionGastoBs,
        comisionDolares: comisionGastoDolares,
        comisionMetodo: comisionGastoBs > 0 ? metodoComisionActivo : "",
        totalDolares: totalGastoConComisionDolares,
        nota: gastoNota.trim()
      };
      // Un gasto (y su comisión) resta de la caja; si se edita, solo se aplica la diferencia contra lo que ya estaba restado
      const gastoNuevo = salidasCajaDeGasto(pagosGastoPrev, comisionGastoBs, metodoComisionActivo);
      const gastoViejo = original
        ? salidasCajaDeGasto(original.pagos || [], original.comisionBs || 0, original.comisionMetodo || "Pago movil")
        : {};
      const deltaCajaGasto = datosCaja(restarMapas(gastoViejo, gastoNuevo)); // viejo - nuevo: si el gasto subió, resta más

      const batchGasto = writeBatch(db);
      if (gastoEditId) {
        batchGasto.update(doc(db, COLLECTION_GASTOS, gastoEditId), {
          ...datos,
          editado: true,
          fechaEdicion: new Date().toISOString()
        });
      } else {
        batchGasto.set(doc(collection(db, COLLECTION_GASTOS)), { ...datos, editado: false });
      }
      if (Object.keys(deltaCajaGasto).length > 0) batchGasto.set(refCaja, deltaCajaGasto, { merge: true });
      await batchGasto.commit();
      if (gastoEditId && original) {
        await registrarAuditoria(
          "Editado",
          "Gastos",
          `Gasto editado: ${datos.concepto} (ID: ${gastoEditId.slice(0, 8)})`,
          `Antes: ${original.concepto} · $${(original.totalDolares || 0).toFixed(2)} (${textoPagosLista(original.pagos || [])})
Después: ${datos.concepto} · $${datos.totalDolares.toFixed(2)} (${textoPagosLista(datos.pagos || [])})`
        );
      }
      cerrarModalGasto();
    } catch (e) {
      console.error("Error al guardar el gasto:", e);
    } finally {
      setGuardandoGasto(false);
    }
  };

  const eliminarGasto = async (g: any) => {
    if (!window.confirm(`¿Eliminar el gasto "${g.concepto}"? Esta acción no se puede deshacer.`)) return;
    try {
      // Al borrar el gasto, ese dinero (incluyendo su comisión) vuelve a la caja
      const deltaCajaElim = datosCaja(salidasCajaDeGasto(g.pagos || [], g.comisionBs || 0, g.comisionMetodo || "Pago movil"));
      const batchElim = writeBatch(db);
      batchElim.delete(doc(db, COLLECTION_GASTOS, g.id));
      if (Object.keys(deltaCajaElim).length > 0) batchElim.set(refCaja, deltaCajaElim, { merge: true });
      await batchElim.commit();
      await registrarAuditoria(
        "Eliminado",
        "Gastos",
        `Gasto eliminado: ${g.concepto} ($${(g.totalDolares || 0).toFixed(2)})`,
        `Pagado con: ${textoPagosLista(g.pagos || [])}${g.nota ? ` · Nota: ${g.nota}` : ""}`
      );
    } catch (e) {
      console.error("Error eliminando el gasto:", e);
    }
  };

  const gastosFiltrados = gastos.filter((g: any) => enPeriodo(g.fecha, filtroGastos));
  const totalGastosFiltradosDolares = gastosFiltrados.reduce((a: number, g: any) => a + (g.totalDolares || 0), 0);
  const gastosFiltradosPorMetodo: Record<string, number> = {};
  gastosFiltrados.forEach((g: any) => {
    (g.pagos || []).forEach((p: any) => {
      gastosFiltradosPorMetodo[p.metodo] = (gastosFiltradosPorMetodo[p.metodo] || 0) + p.monto;
    });
    if ((g.comisionBs || 0) > 0) {
      const mCom = g.comisionMetodo || "Pago movil";
      gastosFiltradosPorMetodo[mCom] = (gastosFiltradosPorMetodo[mCom] || 0) + g.comisionBs;
    }
  });

  // Filtro propio de la lista de intercambios (el reporte usa el filtro de Ventas)
  const intercambiosFiltrados = intercambios.filter((it: any) => {
    const f = new Date(it.fecha);
    const ahora = new Date();
    if (filtroIntercambios === "dia") return f.toDateString() === ahora.toDateString();
    if (filtroIntercambios === "semana") {
      const unaSemanaAtras = new Date();
      unaSemanaAtras.setDate(ahora.getDate() - 7);
      return f >= unaSemanaAtras;
    }
    if (filtroIntercambios === "mes") return f.getMonth() === ahora.getMonth() && f.getFullYear() === ahora.getFullYear();
    return true;
  });

  // --- REPORTE DE VENTAS (sigue el filtro Día / Semana / Mes) ---
  const generarReportePDF = () => {
    const etiquetaPeriodo =
      filtroVentas === "dia"
        ? "Diario"
        : filtroVentas === "semana"
        ? "de los Últimos 7 Días"
        : filtroVentas === "mes"
        ? `Mensual (${NOMBRES_MESES[mesReporte]} ${anioReporte})`
        : `Anual (${anioReporte})`;

    const ventasPeriodo = sales.filter((sale: any) => dentroDelFiltro(sale.fecha));
    const devPeriodo = devoluciones.filter((dev: any) => dentroDelFiltro(dev.fecha));

    // Dinero realmente movido en el periodo (incluye abonos, pagos finales y reembolsos como negativos)
    const pagosPeriodo = sales
      .flatMap((s: any) => obtenerPagosVenta(s))
      .filter((p: any) => dentroDelFiltro(p.fecha));

    let efectivoBs = 0;
    let divisaDolar = 0;
    let pagoMovilBs = 0;
    let transferenciaBs = 0;

    pagosPeriodo.forEach((p: any) => {
      if (p.metodo === "Efectivo") efectivoBs += p.monto;
      else if (p.metodo === "Divisas") divisaDolar += p.monto;
      else if (p.metodo === "Pago movil") pagoMovilBs += p.monto;
      else if (p.metodo === "Transferencia") transferenciaBs += p.monto;
    });

    // Intercambios internos del periodo: lo recibido suma a la caja y lo dado resta
    const interPeriodo = intercambios.filter((it: any) => dentroDelFiltro(it.fecha));
    let cajaEfectivoBs = efectivoBs;
    let cajaDivisaDolar = divisaDolar;
    let cajaPagoMovilBs = pagoMovilBs;
    let cajaTransferenciaBs = transferenciaBs;
    const moverCaja = (metodo: string, monto: number) => {
      if (metodo === "Efectivo") cajaEfectivoBs += monto;
      else if (metodo === "Divisas") cajaDivisaDolar += monto;
      else if (metodo === "Pago movil") cajaPagoMovilBs += monto;
      else if (metodo === "Transferencia") cajaTransferenciaBs += monto;
    };
    interPeriodo.forEach((it: any) => {
      pagosIntercambio(it, "recibidos").forEach((p: any) => moverCaja(p.metodo, p.monto));
      pagosIntercambio(it, "entregados").forEach((p: any) => moverCaja(p.metodo, -p.monto));
    });

    // Gastos del periodo: salen de la caja (incluyendo la comisión en BS si tiene)
    const gastosPeriodo = gastos.filter((g: any) => dentroDelFiltro(g.fecha));
    gastosPeriodo.forEach((g: any) => {
      (g.pagos || []).forEach((p: any) => moverCaja(p.metodo, -p.monto));
      if ((g.comisionBs || 0) > 0) moverCaja(g.comisionMetodo || "Pago movil", -g.comisionBs);
    });
    const totalGastosDolar = gastosPeriodo.reduce((a: number, g: any) => a + (g.totalDolares || 0), 0);
    const tituloCajaNeta =
      "Movimiento neto de caja por método (ventas" +
      (interPeriodo.length > 0 ? " + intercambios" : "") +
      (gastosPeriodo.length > 0 ? " − gastos" : "") +
      ")";

    const totalCobradoDolar = sumaDolares(pagosPeriodo);
    const reembolsosDolar = Math.abs(sumaDolares(pagosPeriodo.filter((p: any) => p.monto < 0 && p.tipo !== "vuelto")));
    const totalPorCobrarDolar = ventasPendientes.reduce((acc: number, s: any) => acc + (s.montoPendiente || 0), 0);

    // Lo que cuenta como ingreso es SOLO el dinero cobrado dentro del periodo.
    // Una venta pendiente de $100 con $10 pagados hoy suma $10 hoy; cada abono suma el día en que se recibe.
    const bsEquivPagos = (pagos: any[]) =>
      pagos.reduce((a: number, p: any) => a + (p.metodo === "Divisas" ? (p.montoDolares || 0) * tasaBcvSegura : (p.monto || 0)), 0);
    const totalCobradoBs = bsEquivPagos(pagosPeriodo);

    // Ventas hechas en el periodo: cuánto se cobró de cada una dentro del periodo y cuánto deben todavía
    const filasVentas = ventasPeriodo.map((s: any) => {
      const pagosEnPeriodo = obtenerPagosVenta(s).filter((p: any) => dentroDelFiltro(p.fecha));
      return {
        s,
        cobradoD: sumaDolares(pagosEnPeriodo),
        cobradoBs: bsEquivPagos(pagosEnPeriodo),
        debeD: s.pendiente ? (s.montoPendiente || 0) : 0
      };
    });
    const cobradoVentasPeriodoD = filasVentas.reduce((a, f) => a + f.cobradoD, 0);
    const pendienteVentasPeriodoD = filasVentas.reduce((a, f) => a + f.debeD, 0);
    // Valor de las ventas hechas (incluye lo no cobrado). Solo informativo, NO es dinero cobrado.
    const valorVentasPeriodoD = ventasPeriodo.reduce((acc, s) => acc + s.totalDolares, 0);

    // Abonos, pagos finales y ajustes recibidos en el periodo de ventas hechas en otros días
    const movOtrasVentas = sales
      .filter((s: any) => !dentroDelFiltro(s.fecha))
      .flatMap((s: any) => obtenerPagosVenta(s).filter((p: any) => dentroDelFiltro(p.fecha)).map((p: any) => ({ p, s })))
      .sort((a: any, b: any) => new Date(a.p.fecha).getTime() - new Date(b.p.fecha).getTime());
    const cobradoOtrasVentasD = movOtrasVentas.reduce((a: number, m: any) => a + (m.p.montoDolares || 0), 0);
    const horaOFecha = (iso: string) => filtroVentas === "dia" ? new Date(iso).toLocaleTimeString() : new Date(iso).toLocaleString();

    const totalDevueltoBs = devPeriodo.reduce((acc, d) => acc + (d.montoReembolsoBs || 0), 0);
    const totalComisionDevBs = devPeriodo.reduce((acc, d) => acc + (Number(d.comisionBs) || 0), 0);
    const totalDevueltoDolar = totalDevueltoBs / tasaBcvSegura;

    const ventanaReporte = window.open("", "_blank");
    if (!ventanaReporte) return;

    ventanaReporte.document.write(`
      <html>
        <head>
          <title>Reporte de Ventas - Moto Partes Pirueta</title>
          <style>
            body { font-family: Arial, sans-serif; color: #333; margin: 30px; }
            h2 { text-align: center; color: #047857; margin-bottom: 5px; }
            p.subtitle { text-align: center; font-size: 12px; color: #666; margin-top: 0; }
            .info { margin: 20px 0; font-size: 14px; }
            table { width: 100%; border-collapse: collapse; margin-top: 20px; font-size: 13px; }
            th, td { border: 1px solid #cbd5e1; padding: 10px; text-align: left; }
            th { background-color: #f1f5f9; color: #1e293b; font-weight: bold; }
            td.num, th.num { text-align: right; }
            .totales-box { margin-top: 25px; border: 2px solid #047857; padding: 15px; border-radius: 8px; background-color: #f0fdf4; }
            .totales-box h3 { margin: 0 0 10px 0; color: #047857; font-size: 16px; border-bottom: 1px solid #bbf7d0; padding-bottom: 5px; }
            .totales-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 14px; }
            .totales-grid div { display: flex; justify-content: space-between; padding: 4px 8px; background: white; border-radius: 4px; border: 1px solid #e2e8f0; }
            .total-final { margin-top: 15px; font-size: 16px; font-weight: bold; text-align: right; color: #0f172a; border-top: 1px dashed #047857; padding-top: 10px; }
            .print-btn { margin-top: 30px; text-align: center; }
            .print-btn button { background: #047857; color: white; border: none; padding: 10px 20px; font-size: 14px; border-radius: 6px; cursor: pointer; }
            .total-final p { margin: 4px 0; }
            .dev-box { margin-top: 25px; padding: 15px; border: 1px solid #f59e0b; background: #fffbeb; border-radius: 8px; }
            /* Evita que una fila o un cuadro de totales se parta entre dos páginas */
            tr, .totales-box, .dev-box { page-break-inside: avoid; break-inside: avoid; }
            thead { display: table-header-group; }
            @page { size: A4; margin: 10mm; }
            @media print {
              body { margin: 0; }
              h2 { margin-top: 0; }
              .info { margin: 12px 0; }
              table { margin-top: 12px; }
              th, td { padding: 6px 8px; }
              .dev-box, .totales-box { margin-top: 14px; padding: 10px; }
              .print-btn { display: none; }
            }
          </style>
        </head>
        <body>
          <h2>MOTO PARTES PIRUETA</h2>
          <p class="subtitle">Reporte ${etiquetaPeriodo} de Ventas (solo dinero cobrado en el periodo, neto de devoluciones)</p>
          <div class="info">
            <strong>Fecha del reporte:</strong> ${new Date().toLocaleDateString()} <br>
            <strong>Tasa BCV aplicada:</strong> ${fmtBs(tasaBcv)} BS <br>
            <strong>Tasa DIVISA:</strong> ${fmtBs(tasaDivisa)} BS
          </div>
          <table>
            <thead>
              <tr>
                <th>Fecha / Hora</th>
                <th>Método de Pago</th>
                <th>Ref.</th>
                <th>Productos Vendidos</th>
                <th class="num">Valor venta</th>
                <th class="num">Cobrado en el periodo</th>
                <th class="num">Pendiente</th>
              </tr>
            </thead>
            <tbody>
              ${filasVentas.map(({ s, cobradoD, cobradoBs, debeD }) => `
                <tr>
                  <td>${horaOFecha(s.fecha)}</td>
                  <td>${escapeHtml(s.metodoPago)}${s.pendiente ? `<br><strong style="color:#b45309;">&#9888; Pendiente: ${escapeHtml(s.cliente)}</strong>` : ""}</td>
                  <td>${escapeHtml(s.referencia) || "N/A"}</td>
                  <td>${s.items.length > 0 ? s.items.map((i: any) => `${i.qty}x ${escapeHtml(i.nombre)}`).join(", ") : "<em>Venta devuelta por completo</em>"}${s.concepto ? `<br><em style="color:#475569;">Concepto: ${escapeHtml(s.concepto)}</em>` : ""}</td>
                  <td class="num">$${s.totalDolares.toFixed(2)}<br><span style="font-size:11px;color:#64748b;">${fmtBs(s.totalBs)} BS</span></td>
                  <td class="num"><strong>$${cobradoD.toFixed(2)}</strong><br><span style="font-size:11px;color:#64748b;">${fmtBs(cobradoBs)} BS</span></td>
                  <td class="num" style="${debeD > 0 ? "color:#b45309;font-weight:bold;" : ""}">${debeD > 0 ? `$${debeD.toFixed(2)}` : "—"}</td>
                </tr>
              `).join("")}
            </tbody>
          </table>

          ${movOtrasVentas.length > 0 ? `
          <div class="dev-box" style="border-color:#10b981; background:#f0fdf4;">
            <h3 style="margin: 0 0 8px 0; color: #047857; font-size: 15px;">Abonos y pagos recibidos de ventas de días anteriores (${movOtrasVentas.length})</h3>
            <table>
              <thead>
                <tr>
                  <th>Fecha / Hora del pago</th>
                  <th>Cliente / Venta</th>
                  <th>Tipo</th>
                  <th>Método</th>
                  <th class="num">Monto</th>
                  <th class="num">$ equiv.</th>
                </tr>
              </thead>
              <tbody>
                ${movOtrasVentas.map(({ p, s }: any) => `
                  <tr>
                    <td>${horaOFecha(p.fecha)}</td>
                    <td>${escapeHtml(s.cliente || "Sin nombre")}<br><span style="font-size:11px;color:#64748b;">Venta del ${new Date(s.fecha).toLocaleDateString()} (ID: ${escapeHtml(s.id.slice(0, 8))})${s.pendiente ? ` · aún debe $${(s.montoPendiente || 0).toFixed(2)}` : " · pagada por completo"}</span></td>
                    <td>${escapeHtml(etiquetaTipoPago(p.tipo))}</td>
                    <td>${escapeHtml(p.metodo)}${p.referencia ? ` (Ref: ${escapeHtml(p.referencia)})` : ""}</td>
                    <td class="num">${fmtPago(p)}</td>
                    <td class="num">$${(p.montoDolares || 0).toFixed(2)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
            <p style="margin: 8px 0 0 0; font-size: 14px; text-align: right;"><strong>Total recibido de ventas anteriores: $${cobradoOtrasVentasD.toFixed(2)}</strong></p>
          </div>
          ` : ""}

          <div class="dev-box">
            <h3 style="margin: 0 0 8px 0; color: #b45309; font-size: 15px;">Resumen de Devoluciones del Periodo</h3>
            <p style="margin: 4px 0; font-size: 13px;">Cantidad de devoluciones/cambios: <strong>${devPeriodo.length}</strong></p>
            <p style="margin: 4px 0; font-size: 13px;">Monto total reembolsado: <strong>$${totalDevueltoDolar.toFixed(2)} (${fmtBs(totalDevueltoBs)} BS)</strong></p>
          </div>

          <div class="totales-box">
            <h3>Dinero cobrado por método (neto de reembolsos)</h3>
            <div class="totales-grid">
              <div><span>Efectivo (Bolívares):</span> <strong>${fmtBs(efectivoBs)} BS</strong></div>
              <div><span>Divisa (Dólares):</span> <strong>$${divisaDolar.toFixed(2)}</strong></div>
              <div><span>Pago Móvil (BS):</span> <strong>${fmtBs(pagoMovilBs)} BS</strong></div>
              <div><span>Transferencia (BS):</span> <strong>${fmtBs(transferenciaBs)} BS</strong></div>
            </div>
            <div class="total-final">
              <p style="font-size:13px;font-weight:normal;">Cobrado de las ventas del periodo: $${cobradoVentasPeriodoD.toFixed(2)}</p>
              ${movOtrasVentas.length > 0 ? `<p style="font-size:13px;font-weight:normal;">Abonos/pagos de ventas anteriores: $${cobradoOtrasVentasD.toFixed(2)}</p>` : ""}
              <p style="font-size:13px;font-weight:normal;">Reembolsos entregados en el periodo (ya descontados): $${reembolsosDolar.toFixed(2)}</p>
              <p style="font-size:18px;color:#047857;">TOTAL COBRADO EN EL PERIODO: $${totalCobradoDolar.toFixed(2)} (${fmtBs(totalCobradoBs)} BS equiv.)</p>
              <p style="color:#b45309;">Quedó pendiente de las ventas del periodo: $${pendienteVentasPeriodoD.toFixed(2)}</p>
              <p style="color:#b45309;">Pendiente por cobrar (todos los clientes): $${totalPorCobrarDolar.toFixed(2)}</p>
              <p style="font-size:12px;font-weight:normal;color:#64748b;">Valor de las ventas realizadas en el periodo (incluye lo no cobrado, solo informativo): $${valorVentasPeriodoD.toFixed(2)}</p>
            </div>
          </div>

          ${interPeriodo.length > 0 ? `
          <div class="dev-box" style="border-color:#0ea5e9; background:#f0f9ff;">
            <h3 style="margin: 0 0 8px 0; color: #0369a1; font-size: 15px;">Intercambios internos del periodo (${interPeriodo.length})</h3>
            <table>
              <thead>
                <tr>
                  <th>Fecha / Hora</th>
                  <th>Recibí</th>
                  <th>Di</th>
                  <th>Nota</th>
                </tr>
              </thead>
              <tbody>
                ${interPeriodo.map((it: any) => `
                  <tr>
                    <td>${filtroVentas === "dia" ? new Date(it.fecha).toLocaleTimeString() : new Date(it.fecha).toLocaleString()}${it.editado ? " <em>(editado)</em>" : ""}</td>
                    <td>${escapeHtml(textoPagosLista(pagosIntercambio(it, "recibidos")))}</td>
                    <td>${escapeHtml(textoPagosLista(pagosIntercambio(it, "entregados")))}</td>
                    <td>${escapeHtml(it.nota) || ""}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
          </div>
          ` : ""}

          ${gastosPeriodo.length > 0 ? `
          <div class="dev-box" style="border-color:#e11d48; background:#fff1f2;">
            <h3 style="margin: 0 0 8px 0; color: #be123c; font-size: 15px;">Gastos del periodo (${gastosPeriodo.length})</h3>
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Concepto</th>
                  <th>Pagado con</th>
                  <th class="num">Total ($ equiv.)</th>
                </tr>
              </thead>
              <tbody>
                ${gastosPeriodo.map((g: any) => `
                  <tr>
                    <td>${new Date(g.fecha).toLocaleDateString()}</td>
                    <td>${escapeHtml(g.concepto)}${g.nota ? `<br><em>${escapeHtml(g.nota)}</em>` : ""}</td>
                    <td>${escapeHtml(textoPagosLista(g.pagos || []))}${(g.comisionBs || 0) > 0 ? `<br><span style="font-size:11px;color:#be123c;">+ Comisión: ${fmtBs(g.comisionBs)} BS (${escapeHtml(g.comisionMetodo || "Pago movil")})</span>` : ""}</td>
                    <td class="num">$${(g.totalDolares || 0).toFixed(2)}</td>
                  </tr>
                `).join("")}
              </tbody>
            </table>
            <p style="margin: 8px 0 0 0; font-size: 14px; text-align: right;"><strong>Total de gastos: $${totalGastosDolar.toFixed(2)}</strong></p>
          </div>
          ` : ""}

          ${interPeriodo.length > 0 || gastosPeriodo.length > 0 ? `
          <div class="totales-box">
            <h3>${tituloCajaNeta}</h3>
            <div class="totales-grid">
              <div><span>Efectivo (Bolívares):</span> <strong>${fmtBs(cajaEfectivoBs)} BS</strong></div>
              <div><span>Divisa (Dólares):</span> <strong>$${cajaDivisaDolar.toFixed(2)}</strong></div>
              <div><span>Pago Móvil (BS):</span> <strong>${fmtBs(cajaPagoMovilBs)} BS</strong></div>
              <div><span>Transferencia (BS):</span> <strong>${fmtBs(cajaTransferenciaBs)} BS</strong></div>
            </div>
          </div>
          ` : ""}

          ${gastosPeriodo.length > 0 ? `
          <div class="totales-box">
            <h3>Resultado del periodo después de gastos</h3>
            <div class="total-final">
              <p>Total cobrado, neto de reembolsos ($ equivalente): $${totalCobradoDolar.toFixed(2)}</p>
              <p style="color:#be123c;">Gastos del periodo ($ equivalente): − $${totalGastosDolar.toFixed(2)}</p>
              <p>Total después de gastos ($ equivalente): $${(totalCobradoDolar - totalGastosDolar).toFixed(2)}</p>
            </div>
          </div>
          ` : ""}

          <div class="print-btn">
            <button onclick="window.print()">Imprimir / Guardar como PDF</button>
          </div>
        </body>
      </html>
    `);
    ventanaReporte.document.close();
  };

  if (cargandoAuth) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-emerald-900 via-teal-900 to-gray-900 flex items-center justify-center p-4">
        <div className="bg-white rounded-3xl max-w-md w-full p-8 shadow-2xl border border-gray-100 space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex p-3 bg-emerald-50 text-emerald-600 rounded-2xl mb-2">
              <ShieldCheck className="w-8 h-8" />
            </div>
            <h1 className="text-2xl font-black text-gray-900">Moto Partes Pirueta</h1>
            <p className="text-xs text-gray-500">Ingresa tus credenciales autorizadas de Firebase</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            {errorLogin && (
              <div className="p-3 bg-red-50 border border-red-200 text-red-600 text-xs font-bold rounded-xl text-center">
                {errorLogin}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Correo Electrónico</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" />
                <input 
                  type="email" 
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="admin@motopartes.com"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-gray-50/50"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Contraseña</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" />
                <input 
                  type="password" 
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500 bg-gray-50/50"
                  required
                />
              </div>
            </div>

            <Button 
              type="submit" 
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl shadow-md transition cursor-pointer"
            >
              Iniciar Sesión en el Sistema
            </Button>
          </form>

          <p className="text-center text-[10px] text-gray-400">Sistema protegido con Firebase Authentication</p>
        </div>
      </div>
    );
  }

  const navClase = (seccion: string) =>
    cn(
      "w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition cursor-pointer",
      currentSection === seccion ? "bg-emerald-50 text-emerald-700 font-bold" : "text-gray-600 hover:bg-gray-100"
    );

  return (
    <div className="min-h-screen bg-gray-50 flex">
      <aside className="w-64 bg-white border-r border-gray-200 hidden md:flex flex-col justify-between">
        <div>
          <div className="p-6 border-b border-gray-100">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-full">
              Sistema Nube
            </span>
            <h1 className="text-xl font-bold text-gray-900 mt-2">Moto Partes Pirueta</h1>
          </div>
          <nav className="p-4 space-y-1">
            <button onClick={() => setCurrentSection("inicio")} className={navClase("inicio")}>
              <LayoutDashboard className="w-5 h-5" />
              Inicio
            </button>
            <button onClick={() => setCurrentSection("ventas")} className={navClase("ventas")}>
              <CreditCard className="w-5 h-5" />
              Ventas
            </button>
            <button onClick={() => setCurrentSection("pendientes")} className={navClase("pendientes")}>
              <Clock className="w-5 h-5" />
              Pagos pendientes
              {ventasPendientes.length > 0 && (
                <span className="ml-auto text-[10px] font-black bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full">
                  {ventasPendientes.length}
                </span>
              )}
            </button>
            <button onClick={() => setCurrentSection("devoluciones")} className={navClase("devoluciones")}>
              <RotateCcw className="w-5 h-5" />
              Devoluciones
            </button>
            <button onClick={() => setCurrentSection("intercambios")} className={navClase("intercambios")}>
              <RefreshCw className="w-5 h-5" />
              Intercambio interno
            </button>
            <button onClick={() => setCurrentSection("gastos")} className={navClase("gastos")}>
              <DollarSign className="w-5 h-5" />
              Gastos
            </button>
            <button onClick={() => setCurrentSection("inventario")} className={navClase("inventario")}>
              <Package className="w-5 h-5" />
              Inventario
            </button>
            <button onClick={() => setCurrentSection("danados")} className={navClase("danados")}>
              <AlertTriangle className="w-5 h-5" />
              Productos dañados
              {danados.length > 0 && (
                <span className="ml-auto text-[10px] font-black bg-red-100 text-red-800 px-2 py-0.5 rounded-full">
                  {danados.length}
                </span>
              )}
            </button>
            <button onClick={() => setCurrentSection("auditoria")} className={navClase("auditoria")}>
              <FileText className="w-5 h-5" />
              Auditoría
            </button>
          </nav>
        </div>

        <div className="p-4 border-t border-gray-100">
          <div className="px-4 py-2 mb-2 text-xs text-gray-500 truncate">
            {user?.email || "Administrador"}
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        <header className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white shadow-md">
          <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
            <div>
              <span className="bg-white/20 text-white text-xs font-bold px-3 py-1 rounded-full uppercase tracking-wider">
                Moto Partes Pirueta
              </span>
              <h2 className="text-3xl font-black mt-2">
                {currentSection === "inicio" && "Panel Principal"}
                {currentSection === "ventas" && "Módulo de Ventas"}
                {currentSection === "pendientes" && "Pagos Pendientes"}
                {currentSection === "devoluciones" && "Módulo de Devoluciones y Cambios"}
                {currentSection === "intercambios" && "Intercambio Interno"}
                {currentSection === "gastos" && "Gastos del Negocio"}
                {currentSection === "inventario" && "Módulo de Inventario"}
                {currentSection === "danados" && "Productos Dañados"}
                {currentSection === "auditoria" && "Bitácora de Auditoría"}
              </h2>
              <p className="text-emerald-100 text-sm mt-1">
                Control seguro en la nube.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              {/* TASA BCV */}
              <div className="bg-white/10 backdrop-blur-md px-4 py-3 rounded-2xl border border-white/20 flex items-center gap-3">
                <DollarSign className="w-5 h-5 text-emerald-200" />
                <div>
                  <p className="text-xs text-emerald-100 font-medium">Precio del dólar BCV:</p>
                  {editandoTasa ? (
                    <div className="flex items-center gap-2 mt-1">
                      <input 
                        type="number" 
                        step="0.01"
                        value={tempTasa}
                        onChange={(e) => setTempTasa(e.target.value)}
                        className="w-28 px-2 py-1 text-gray-900 text-sm rounded font-bold bg-white"
                      />
                      <button onClick={guardarTasa} className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold rounded cursor-pointer">
                        Confirmar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-bold text-white">
                        {fmtBs(tasaBcv)} BS
                      </span>
                      <button 
                        onClick={() => { setTempTasa(tasaBcv.toString()); setEditandoTasa(true); }}
                        className="text-xs bg-white/20 hover:bg-white/30 text-white px-2 py-0.5 rounded font-medium transition cursor-pointer"
                      >
                        Editar
                      </button>
                      <button 
                        onClick={obtenerTasaBcvOficial}
                        disabled={cargandoBcv}
                        className="p-1 bg-white/20 hover:bg-white/30 text-white rounded transition cursor-pointer"
                        title="Sincronizar BCV oficial exacto"
                      >
                        <RefreshCw className={cn("w-3.5 h-3.5", cargandoBcv && "animate-spin")} />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* TASA DIVISA */}
              <div className="bg-white/10 backdrop-blur-md px-4 py-3 rounded-2xl border border-white/20 flex items-center gap-3">
                <DollarSign className="w-5 h-5 text-emerald-200" />
                <div>
                  <p className="text-xs text-emerald-100 font-medium">Tasa DIVISA:</p>
                  {editandoDivisa ? (
                    <div className="flex items-center gap-2 mt-1">
                      <input 
                        type="number" 
                        step="0.01"
                        value={tempDivisa}
                        onChange={(e) => setTempDivisa(e.target.value)}
                        className="w-28 px-2 py-1 text-gray-900 text-sm rounded font-bold bg-white"
                      />
                      <button onClick={guardarTasaDivisa} className="px-2.5 py-1 bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold rounded cursor-pointer">
                        Confirmar
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-bold text-white">
                        {fmtBs(tasaDivisa)} BS
                      </span>
                      <button 
                        onClick={() => { setTempDivisa(tasaDivisa.toString()); setEditandoDivisa(true); }}
                        className="text-xs bg-white/20 hover:bg-white/30 text-white px-2 py-0.5 rounded font-medium transition cursor-pointer"
                      >
                        Editar
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </header>

        <div className="max-w-7xl w-full mx-auto px-6 py-8">
          {currentSection === "inicio" && (
            <div className="space-y-8">
              <div>
                <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-4">Acciones rápidas</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <button 
                    onClick={() => { setModalVentaOpen(true); }}
                    className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm hover:border-emerald-500 hover:shadow-md transition text-left flex items-center justify-between group cursor-pointer"
                  >
                    <div className="flex items-center gap-4">
                      <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl group-hover:bg-emerald-600 group-hover:text-white transition">
                        <ShoppingBag className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="font-bold text-gray-900">Nueva Venta</p>
                        <p className="text-xs text-gray-500">Registrar transacción</p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-5 h-5 text-gray-400 group-hover:text-emerald-600" />
                  </button>

                  <button 
                    onClick={() => setCurrentSection("devoluciones")}
                    className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm hover:border-emerald-500 hover:shadow-md transition text-left flex items-center justify-between group cursor-pointer"
                  >
                    <div className="flex items-center gap-4">
                      <div className="p-3 bg-amber-50 text-amber-600 rounded-xl group-hover:bg-amber-600 group-hover:text-white transition">
                        <RotateCcw className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="font-bold text-gray-900">Devoluciones</p>
                        <p className="text-xs text-gray-500">Gestionar cambios y retornos</p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-5 h-5 text-gray-400 group-hover:text-amber-600" />
                  </button>

                  <button 
                    onClick={() => setCurrentSection("inventario")}
                    className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm hover:border-emerald-500 hover:shadow-md transition text-left flex items-center justify-between group cursor-pointer"
                  >
                    <div className="flex items-center gap-4">
                      <div className="p-3 bg-blue-50 text-blue-600 rounded-xl group-hover:bg-blue-600 group-hover:text-white transition">
                        <Package className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="font-bold text-gray-900">Inventario</p>
                        <p className="text-xs text-gray-500">Gestionar productos</p>
                      </div>
                    </div>
                    <ArrowUpRight className="w-5 h-5 text-gray-400 group-hover:text-blue-600" />
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Caja actual</h3>
                  <button
                    onClick={() => {
                      setCajaForm({
                        efectivo: caja ? String(caja.efectivo) : "",
                        divisas: caja ? String(caja.divisas) : "",
                        pagoMovil: caja ? String(caja.pagoMovil) : "",
                        transferencia: caja ? String(caja.transferencia) : ""
                      });
                      setModalCajaOpen(true);
                    }}
                    className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit className="w-3.5 h-3.5" /> Ajustar caja
                  </button>
                </div>
                <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm">
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Efectivo (BS)</p>
                    <p className="text-2xl font-black text-gray-900 mt-1">{caja ? fmtBs(caja.efectivo) : "—"}</p>
                  </div>
                  <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm">
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Divisas ($)</p>
                    <p className="text-2xl font-black text-gray-900 mt-1">{caja ? `$${caja.divisas.toFixed(2)}` : "—"}</p>
                  </div>
                  <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm">
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Pago móvil (BS)</p>
                    <p className="text-2xl font-black text-gray-900 mt-1">{caja ? fmtBs(caja.pagoMovil) : "—"}</p>
                  </div>
                  <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-sm">
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Transferencia (BS)</p>
                    <p className="text-2xl font-black text-gray-900 mt-1">{caja ? fmtBs(caja.transferencia) : "—"}</p>
                  </div>
                </section>
                <p className="text-[11px] text-gray-400 mt-2">
                  Se actualiza sola con cada venta, abono, devolución, intercambio o gasto. Usa "Ajustar caja" solo para la carga inicial o para corregir después de contar el efectivo físico.
                </p>
              </div>

              <div>
                <h3 className="text-sm font-bold text-gray-500 uppercase tracking-wider mb-4">Resumen general</h3>
                <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                  <div 
                    onClick={() => setCurrentSection("inventario")}
                    className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm cursor-pointer hover:border-emerald-500 transition flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Productos en inventario</p>
                      <p className="text-3xl font-black text-gray-900 mt-2">{totalProductosRegistrados}</p>
                    </div>
                    <div className="p-4 bg-blue-50 text-blue-600 rounded-2xl">
                      <Package className="w-7 h-7" />
                    </div>
                  </div>

                  <div 
                    onClick={() => setModalStockBajoOpen(true)}
                    className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm cursor-pointer hover:border-amber-500 transition flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Stock bajo (≤ 5)</p>
                      <p className="text-3xl font-black text-amber-600 mt-2">{productosStockBajo.length}</p>
                    </div>
                    <div className="p-4 bg-amber-50 text-amber-600 rounded-2xl">
                      <AlertTriangle className="w-7 h-7" />
                    </div>
                  </div>

                  <div 
                    onClick={() => setCurrentSection("ventas")}
                    className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm cursor-pointer hover:border-emerald-500 transition flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Ventas registradas</p>
                      <p className="text-3xl font-black text-gray-900 mt-2">{sales.filter((s: any) => !s.devuelta).length}</p>
                    </div>
                    <div className="p-4 bg-emerald-50 text-emerald-600 rounded-2xl">
                      <CreditCard className="w-7 h-7" />
                    </div>
                  </div>

                  <div 
                    onClick={() => setCurrentSection("pendientes")}
                    className="bg-white p-6 rounded-2xl border border-gray-200 shadow-sm cursor-pointer hover:border-amber-500 transition flex items-center justify-between"
                  >
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Pagos pendientes</p>
                      <p className="text-3xl font-black text-amber-600 mt-2">{ventasPendientes.length}</p>
                      {ventasPendientes.length > 0 && (
                        <p className="text-xs font-bold text-amber-700 mt-1">Por cobrar: ${totalPendienteDolares.toFixed(2)}</p>
                      )}
                    </div>
                    <div className="p-4 bg-amber-50 text-amber-600 rounded-2xl">
                      <Clock className="w-7 h-7" />
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {currentSection === "ventas" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white rounded-2xl border border-gray-200 p-6 shadow-sm gap-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Historial y Registro de Ventas</h3>
                  <p className="text-xs text-gray-500 mt-0.5">Filtra las ventas y genera reportes imprimibles (el reporte sigue el filtro elegido).</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex bg-gray-100 p-1 rounded-xl">
                      <button 
                        onClick={() => setFiltroVentas("dia")}
                        className={cn("px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer", filtroVentas === "dia" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900")}
                      >
                        Día
                      </button>
                      <button 
                        onClick={() => setFiltroVentas("semana")}
                        className={cn("px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer", filtroVentas === "semana" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900")}
                      >
                        Semana
                      </button>
                      <button 
                        onClick={() => setFiltroVentas("mes")}
                        className={cn("px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer", filtroVentas === "mes" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900")}
                      >
                        Mes
                      </button>
                      <button 
                        onClick={() => setFiltroVentas("anual")}
                        className={cn("px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer", filtroVentas === "anual" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900")}
                      >
                        Anual
                      </button>
                    </div>

                    {filtroVentas === "mes" && (
                      <select
                        value={mesReporte}
                        onChange={(e) => setMesReporte(Number(e.target.value))}
                        className="px-3 py-1.5 text-xs font-bold rounded-xl border border-gray-200 bg-white text-gray-800 cursor-pointer"
                      >
                        {NOMBRES_MESES.map((nombre, idx) => (
                          <option key={idx} value={idx}>{nombre}</option>
                        ))}
                      </select>
                    )}

                    {(filtroVentas === "mes" || filtroVentas === "anual") && (
                      <select
                        value={anioReporte}
                        onChange={(e) => setAnioReporte(Number(e.target.value))}
                        className="px-3 py-1.5 text-xs font-bold rounded-xl border border-gray-200 bg-white text-gray-800 cursor-pointer"
                      >
                        {Array.from(
                          new Set([
                            new Date().getFullYear(),
                            new Date().getFullYear() - 1,
                            new Date().getFullYear() - 2,
                            ...sales.map((s: any) => new Date(s.fecha).getFullYear()).filter((y: number) => !isNaN(y))
                          ])
                        )
                          .sort((a, b) => b - a)
                          .map((anio) => (
                            <option key={anio} value={anio}>{anio}</option>
                          ))}
                      </select>
                    )}
                  </div>
                  <Button onClick={generarReportePDF} variant="outline" className="border-gray-300 text-gray-700 font-bold flex items-center gap-2 cursor-pointer">
                    <Printer className="w-4 h-4" /> Generar Reporte
                  </Button>
                  <Button onClick={() => setModalVentaOpen(true)} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-2 cursor-pointer">
                    <Plus className="w-4 h-4" /> Nueva Venta
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                {ventasFiltradas && ventasFiltradas.length > 0 ? (
                  ventasFiltradas.map((sale: any) => (
                    <div key={sale.id} className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-4">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-gray-100 pb-4 gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold px-2.5 py-1 bg-emerald-50 text-emerald-700 rounded-lg">
                              Pago: {sale.metodoPago} {sale.referencia ? `(Ref: ${sale.referencia})` : ""}
                            </span>
                            {sale.pendiente && (
                              <span
                                className="inline-flex items-center gap-1 text-xs font-bold px-2 py-1 bg-amber-100 text-amber-800 rounded-lg"
                                title={`Pago pendiente de ${sale.cliente}: debe $${(sale.montoPendiente || 0).toFixed(2)}`}
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Pendiente
                              </span>
                            )}
                            {sale.devuelta && (
                              <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-1 bg-gray-100 text-gray-700 rounded-lg">
                                <RotateCcw className="w-3.5 h-3.5" />
                                Devuelta
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-gray-400 mt-2">{new Date(sale.fecha).toLocaleString()} (ID: {sale.id.slice(0, 8)})</p>
                          {sale.concepto && (
                            <p className="text-xs text-gray-700 mt-2 bg-gray-50 border border-gray-100 rounded-lg px-2.5 py-1.5 whitespace-pre-line">
                              <strong>Concepto:</strong> {sale.concepto}
                            </p>
                          )}
                          {sale.pendiente && (
                            <p className="text-[11px] text-amber-700 font-bold mt-1">
                              {sale.cliente || "Cliente"} · Cobrado: ${Math.max(0, sumaDolares(obtenerPagosVenta(sale))).toFixed(2)} · Debe: ${(sale.montoPendiente || 0).toFixed(2)}
                            </p>
                          )}
                          {sale.editada && (
                            <p className="text-[11px] text-blue-700 font-bold mt-1">
                              Venta editada{sale.fechaEdicion ? `: ${new Date(sale.fechaEdicion).toLocaleString()}` : ""}
                            </p>
                          )}
                          {Array.isArray(sale.pagos) && sale.pagos.length > 1 && (
                            <p className="text-[11px] text-gray-500 mt-1">
                              {sale.pagos.map((p: any) => `${p.metodo}: ${fmtPago(p)}`).join(" · ")}
                            </p>
                          )}
                          {typeof sale.precioOriginalDolares === "number" && Math.abs(sale.precioOriginalDolares - sale.totalDolares) > 0.005 && (
                            <p className="text-[11px] text-emerald-700 font-bold mt-1">
                              Precio ajustado: original ${sale.precioOriginalDolares.toFixed(2)} → ${sale.totalDolares.toFixed(2)}
                            </p>
                          )}
                          {sale.vuelto && (
                            <p className="text-[11px] text-gray-500 mt-1">
                              {sale.vuelto.mixto
                                ? `Vuelto mixto entregado: $${(sale.vuelto.entregadoDivisas || 0).toFixed(2)} en divisa + ${fmtBs(sale.vuelto.entregadoBs || 0)} BS en efectivo (≈ $${sale.vuelto.dolares.toFixed(2)})`
                                : sale.vuelto.metodo === "Efectivo"
                                ? `Vuelto entregado en efectivo: ${fmtBs(sale.vuelto.bsBcv)} BS (≈ $${sale.vuelto.dolares.toFixed(2)})`
                                : `Vuelto entregado: $${sale.vuelto.dolares.toFixed(2)} (${fmtBs(sale.vuelto.bsBcv)} BS BCV / ${fmtBs(sale.vuelto.bsDivisa)} BS divisa)`}
                            </p>
                          )}
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-black text-emerald-600">${sale.totalDolares.toFixed(2)}</p>
                          <p className="text-xs font-bold text-gray-500">{fmtBs(sale.totalBs)} BS</p>
                          <div className="mt-2 flex flex-wrap justify-end gap-1">
                            {sale.items.length > 0 && (
                              <button
                                onClick={() => abrirEditarVenta(sale)}
                                className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:bg-blue-50 px-2 py-1 rounded-lg transition cursor-pointer"
                              >
                                <Edit className="w-3.5 h-3.5" /> Editar
                              </button>
                            )}
                            <button
                              onClick={() => eliminarVenta(sale)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-red-600 hover:bg-red-50 px-2 py-1 rounded-lg transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" /> Eliminar
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-bold text-gray-500 uppercase">Productos vendidos:</p>
                        {sale.items.length > 0 ? (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {sale.items.map((item: any, idx: number) => (
                              <div key={idx} className="flex justify-between items-center bg-gray-50 px-3 py-2 rounded-xl text-xs">
                                <span className="font-bold text-gray-800">{item.qty}x {item.nombre}</span>
                                <span className="text-gray-600">${(item.pVenta * item.qty).toFixed(2)}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-gray-400">Todos los productos de esta venta fueron devueltos.</p>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-gray-500">
                    No hay ventas registradas para este filtro de tiempo.
                  </div>
                )}
              </div>
            </div>
          )}

          {currentSection === "pendientes" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white rounded-2xl border border-gray-200 p-6 shadow-sm gap-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Ventas con pago pendiente</h3>
                  <p className="text-xs text-gray-500 mt-0.5">Abre una venta para registrar un abono o finalizar el pago.</p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">Total por cobrar</p>
                    <p className="text-2xl font-black text-amber-600">${totalPendienteDolares.toFixed(2)}</p>
                    <p className="text-xs font-bold text-gray-500">{fmtBs(totalPendienteDolares * tasaBcv)} BS</p>
                  </div>
                  <Button onClick={abrirSelectorDeuda} className="bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-2 cursor-pointer">
                    <Plus className="w-4 h-4" /> Crear deuda
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                {ventasPendientes.length > 0 ? (
                  ventasPendientes.map((sale: any) => (
                    <div
                      key={sale.id}
                      onClick={() => abrirPendiente(sale.id)}
                      className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm hover:border-amber-500 hover:shadow-md transition cursor-pointer flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3"
                    >
                      <div className="flex items-center gap-4">
                        <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
                          <AlertTriangle className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="font-bold text-gray-900">{sale.cliente || "Cliente sin nombre"}</p>
                            {sale.tipo === "prestamo" && (
                              <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full">Préstamo</span>
                            )}
                          </div>
                          <p className="text-xs text-gray-400">{new Date(sale.fecha).toLocaleString()} (ID: {sale.id.slice(0, 8)})</p>
                          {sale.tipo === "prestamo" ? (
                            <p className="text-[11px] text-gray-500 mt-1">
                              Prestado: {sale.prestamo?.moneda === "Divisas"
                                ? `$${(sale.prestamo?.montoPrestadoNativo ?? sale.prestamo?.montoPrestado ?? 0).toFixed(2)}`
                                : `${fmtBs(sale.prestamo?.montoPrestadoNativo || 0)} BS (${sale.prestamo?.moneda || ""})`}
                              {" · Vence: "}{sale.prestamo?.fechaLimite || "—"}
                            </p>
                          ) : (
                            <p className="text-[11px] text-gray-500 mt-1">{sale.items.map((i: any) => `${i.qty}x ${i.nombre}`).join(", ")}</p>
                          )}
                          {sale.concepto && <p className="text-[11px] text-gray-600 mt-0.5"><strong>Nota:</strong> {sale.concepto}</p>}
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-gray-400">Total venta: ${sale.totalDolares.toFixed(2)}</p>
                        <p className="text-lg font-black text-amber-600">Debe: ${(sale.montoPendiente || 0).toFixed(2)}</p>
                        <p className="text-xs font-bold text-gray-500">{fmtBs((sale.montoPendiente || 0) * tasaBcv)} BS</p>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-gray-500">
                    No hay pagos pendientes. ¡Todo al día!
                  </div>
                )}
              </div>
            </div>
          )}

          {currentSection === "devoluciones" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white rounded-2xl border border-gray-200 p-6 shadow-sm gap-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Control de Devoluciones y Cambios</h3>
                  <p className="text-xs text-gray-500 mt-0.5">Busca una venta anterior para procesar retornos, reembolsos o intercambios de repuestos.</p>
                </div>
                <Button 
                  onClick={() => { setModalDevolucionOpen(true); }}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" /> Registrar Nueva Devolución
                </Button>
              </div>

              <div className="space-y-4">
                <h4 className="text-sm font-bold text-gray-500 uppercase tracking-wider">Historial de Devoluciones en la Nube</h4>
                {devoluciones && devoluciones.length > 0 ? (
                  devoluciones.map((dev: any) => (
                    <div key={dev.id} className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-3">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-gray-100 pb-3 gap-2">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 bg-amber-50 text-amber-700 rounded-xl">
                            <RotateCcw className="w-5 h-5" />
                          </div>
                          <div>
                            <span className="text-xs font-bold px-2.5 py-1 bg-amber-100 text-amber-800 rounded-lg uppercase">
                              {dev.tipo}
                            </span>
                            <p className="text-xs text-gray-400 mt-1">{new Date(dev.fecha).toLocaleString()}</p>
                          </div>
                        </div>
                        <div className="text-right">
                          {dev.liquidacion && dev.liquidacion.sentido === "cobrar" ? (
                            <p className="text-sm font-black text-emerald-700">
                              Cobrado al cliente: {totalLiquidacion(dev.liquidacion)}
                            </p>
                          ) : (
                            <p className="text-sm font-black text-amber-700">
                              Reembolso: {dev.liquidacion ? totalLiquidacion(dev.liquidacion) : `${fmtBs(dev.montoReembolsoBs || 0)} BS`}
                            </p>
                          )}
                          <p className="text-xs text-gray-500 font-medium">
                            Comisión: {(Number(dev.comisionBs) || 0) > 0 ? `${fmtBs(Number(dev.comisionBs))} BS` : (dev.comision || "Sin comisión")}
                          </p>
                        </div>
                      </div>
                      <div className="text-xs space-y-1 text-gray-700">
                        <p><strong>Detalle:</strong> {dev.detalle}</p>
                        <p><strong>{dev.itemsDevueltos ? "Productos devueltos:" : "Producto devuelto:"}</strong> {!dev.itemsDevueltos && dev.cantidadDevuelta ? `${dev.cantidadDevuelta}x ` : ""}{dev.productoDevuelto}</p>
                        {dev.tipo === "cambio" && <p><strong>{dev.itemsNuevos ? "Productos de cambio:" : "Producto de cambio:"}</strong> {!dev.itemsNuevos && dev.cantidadNueva ? `${dev.cantidadNueva}x ` : ""}{dev.productoNuevo}</p>}
                        {typeof dev.diferenciaDolares === "number" && dev.tipo === "cambio" && (
                          <p>
                            <strong>Diferencia:</strong>{" "}
                            {Math.abs(dev.diferenciaDolares) <= TOLERANCIA
                              ? "Sin diferencia"
                              : dev.diferenciaDolares > 0
                                ? `El cliente debía pagar $${dev.diferenciaDolares.toFixed(2)}`
                                : `Se debía devolver al cliente $${Math.abs(dev.diferenciaDolares).toFixed(2)}`}
                          </p>
                        )}
                        {dev.liquidacion && (
                          <p>
                            <strong>{dev.liquidacion.sentido === "entregar" ? "Entregado al cliente:" : "Cobrado al cliente:"}</strong>{" "}
                            {textoLiquidacion(dev.liquidacion)}
                          </p>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-gray-500">
                    No hay devoluciones registradas todavía.
                  </div>
                )}
              </div>
            </div>
          )}

          {currentSection === "intercambios" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white rounded-2xl border border-gray-200 p-6 shadow-sm gap-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Intercambio interno de caja</h3>
                  <p className="text-xs text-gray-500 mt-0.5">Anota cuando cambias dólares por bolívares (o al revés). Los montos los escribes tú. Aparecen en el reporte de ventas.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                  <div className="flex bg-gray-100 p-1 rounded-xl">
                    {[["dia", "Día"], ["semana", "Semana"], ["mes", "Mes"]].map(([val, label]) => (
                      <button
                        key={val}
                        onClick={() => setFiltroIntercambios(val)}
                        className={cn("px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer", filtroIntercambios === val ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900")}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <Button onClick={abrirNuevoIntercambio} className="bg-sky-600 hover:bg-sky-700 text-white font-bold flex items-center gap-2 cursor-pointer">
                    <Plus className="w-4 h-4" /> Nuevo intercambio
                  </Button>
                </div>
              </div>

              <div className="space-y-4">
                {intercambiosFiltrados.length > 0 ? (
                  intercambiosFiltrados.map((it: any) => (
                    <div key={it.id} className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold px-2.5 py-1 bg-sky-50 text-sky-700 rounded-lg">Intercambio</span>
                          {it.editado && (
                            <span
                              className="text-xs font-bold px-2 py-1 bg-gray-100 text-gray-600 rounded-lg"
                              title={it.fechaEdicion ? `Editado: ${new Date(it.fechaEdicion).toLocaleString()}` : "Editado"}
                            >
                              Editado
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400">{new Date(it.fecha).toLocaleString()} (ID: {it.id.slice(0, 8)})</p>
                        <p className="text-sm text-gray-800">
                          <strong>Recibí:</strong> {textoPagosLista(pagosIntercambio(it, "recibidos"))}
                        </p>
                        <p className="text-sm text-gray-800">
                          <strong>Di:</strong> {textoPagosLista(pagosIntercambio(it, "entregados"))}
                        </p>
                        {it.nota && <p className="text-xs text-gray-500">Nota: {it.nota}</p>}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => abrirEditarIntercambio(it)}
                          className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-blue-600 hover:bg-blue-50 rounded-lg transition cursor-pointer"
                        >
                          <Edit className="w-4 h-4" /> Editar
                        </button>
                        <button
                          onClick={() => eliminarIntercambio(it)}
                          className="flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" /> Eliminar
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-gray-500">
                    No hay intercambios registrados para este filtro de tiempo.
                  </div>
                )}
              </div>
            </div>
          )}

          {currentSection === "gastos" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white rounded-2xl border border-gray-200 p-6 shadow-sm gap-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Gastos del negocio</h3>
                  <p className="text-xs text-gray-500 mt-0.5">Anota lo que gastas (agua, artículos del baño, etc.). Se restan en el reporte de ventas.</p>
                </div>
                <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex bg-gray-100 p-1 rounded-xl">
                      {[["dia", "Día"], ["semana", "Semana"], ["mes", "Mes"], ["anual", "Año"]].map(([val, label]) => (
                        <button
                          key={val}
                          onClick={() => setFiltroGastos(val)}
                          className={cn("px-3 py-1.5 text-xs font-bold rounded-lg transition cursor-pointer", filtroGastos === val ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-900")}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {filtroGastos === "mes" && (
                      <select
                        value={mesGasto}
                        onChange={(e) => setMesGasto(Number(e.target.value))}
                        className="px-3 py-1.5 text-xs font-bold rounded-xl border border-gray-200 bg-white text-gray-800 cursor-pointer"
                      >
                        {NOMBRES_MESES.map((nombre, idx) => (
                          <option key={idx} value={idx}>{nombre}</option>
                        ))}
                      </select>
                    )}
                    {(filtroGastos === "mes" || filtroGastos === "anual") && (
                      <select
                        value={anioGasto}
                        onChange={(e) => setAnioGasto(Number(e.target.value))}
                        className="px-3 py-1.5 text-xs font-bold rounded-xl border border-gray-200 bg-white text-gray-800 cursor-pointer"
                      >
                        {Array.from(
                          new Set([
                            new Date().getFullYear(),
                            new Date().getFullYear() - 1,
                            new Date().getFullYear() - 2,
                            ...gastos.map((g: any) => new Date(g.fecha).getFullYear()).filter((y: number) => !isNaN(y))
                          ])
                        )
                          .sort((a, b) => b - a)
                          .map((anio) => (
                            <option key={anio} value={anio}>{anio}</option>
                          ))}
                      </select>
                    )}
                  </div>
                  <Button onClick={abrirNuevoGasto} className="bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-2 cursor-pointer">
                    <Plus className="w-4 h-4" /> Nuevo gasto
                  </Button>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col sm:flex-row justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                    Total gastado ({filtroGastos === "dia" ? "hoy" : filtroGastos === "semana" ? "últimos 7 días" : filtroGastos === "mes" ? `${NOMBRES_MESES[mesGasto]} ${anioGasto}` : `año ${anioGasto}`})
                  </p>
                  <p className="text-2xl font-black text-rose-600">${totalGastosFiltradosDolares.toFixed(2)} <span className="text-xs font-bold text-gray-500">equivalente</span></p>
                </div>
                <div className="text-xs font-bold text-gray-600 space-y-0.5 sm:text-right">
                  {Object.keys(gastosFiltradosPorMetodo).length > 0 ? (
                    Object.keys(gastosFiltradosPorMetodo).map((m) => (
                      <p key={m}>{m}: {fmtMonto(m, gastosFiltradosPorMetodo[m])}</p>
                    ))
                  ) : (
                    <p className="text-gray-400">Sin gastos en este periodo</p>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                {gastosFiltrados.length > 0 ? (
                  gastosFiltrados.map((g: any) => (
                    <div key={g.id} className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-bold text-gray-900">{g.concepto}</p>
                          {g.editado && (
                            <span className="text-xs font-bold px-2 py-0.5 bg-gray-100 text-gray-600 rounded-lg">Editado</span>
                          )}
                        </div>
                        <p className="text-xs text-gray-400">{new Date(g.fecha).toLocaleDateString()}</p>
                        <p className="text-sm text-gray-800">
                          <strong>Pagado con:</strong> {textoPagosLista(g.pagos || [])}
                        </p>
                        {(g.comisionBs || 0) > 0 && (
                          <p className="text-xs font-bold text-rose-600">
                            Comisión: {fmtBs(g.comisionBs)} BS ({g.comisionMetodo || "Pago movil"} · ${(g.comisionDolares || 0).toFixed(2)} equiv.)
                          </p>
                        )}
                        {g.nota && <p className="text-xs text-gray-500">Nota: {g.nota}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <p className="text-lg font-black text-rose-600 mr-2">${(g.totalDolares || 0).toFixed(2)}</p>
                        <button
                          onClick={() => abrirEditarGasto(g)}
                          className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition cursor-pointer"
                          title="Editar"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => eliminarGasto(g)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                          title="Eliminar"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-gray-500">
                    No hay gastos registrados para este filtro de tiempo.
                  </div>
                )}
              </div>
            </div>
          )}

          {currentSection === "inventario" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white rounded-2xl border border-gray-200 p-6 shadow-sm gap-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Inventario y Precios Automáticos</h3>
                  <p className="text-xs text-gray-500 mt-0.5">Los precios de venta y bolívares se calculan con base en la Tasa BCV ({fmtBs(tasaBcv)} BS).</p>
                </div>
                <Button onClick={abrirModalNuevo} className="bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-2 cursor-pointer">
                  <Plus className="w-4 h-4" /> Agregar Producto
                </Button>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                  <input 
                    type="text" 
                    value={busquedaInventario}
                    onChange={(e) => setBusquedaInventario(e.target.value)}
                    placeholder="Buscar repuesto por nombre o código en el inventario..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50/50"
                  />
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-xs font-black text-gray-600 uppercase tracking-wider">
                        <th className="py-4 px-6">Código</th>
                        <th className="py-4 px-6">Nombre</th>
                        <th className="py-4 px-6 text-center">Cantidad</th>
                        <th className="py-4 px-6 text-right">P. Compra ($)</th>
                        <th className="py-4 px-6 text-right">P. Venta ($)</th>
                        <th className="py-4 px-6 text-right">P. Final (BS)</th>
                        <th className="py-4 px-6 text-center">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-sm">
                      {productosFiltradosInventario && productosFiltradosInventario.length > 0 ? (
                        productosFiltradosInventario.map((prod: any) => {
                          const calc = calcularPrecios(prod.pCompra);
                          return (
                            <tr key={prod.id} className="hover:bg-gray-50/80 transition">
                              <td className="py-4 px-6 font-mono font-bold text-gray-700">{prod.codigo}</td>
                              <td className="py-4 px-6 font-bold text-gray-900">{prod.nombre}</td>
                              <td className="py-4 px-6 text-center">
                                <span className={cn("px-2.5 py-1 rounded-lg text-xs font-bold", prod.cantidad > 0 ? "bg-blue-50 text-blue-700" : "bg-red-50 text-red-700")}>
                                  {prod.cantidad} un.
                                </span>
                              </td>
                              <td className="py-4 px-6 text-right font-medium text-gray-600">${prod.pCompra.toFixed(2)}</td>
                              <td className="py-4 px-6 text-right font-bold text-emerald-600">${calc.pVenta.toFixed(2)}</td>
                              <td className="py-4 px-6 text-right font-black text-gray-900">{fmtBs(calc.pFinalBs)} BS</td>
                              <td className="py-4 px-6 text-center flex items-center justify-center gap-2">
                                <button 
                                  onClick={() => abrirModalEditar(prod)} 
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition cursor-pointer"
                                  title="Editar"
                                >
                                  <Edit className="w-4 h-4" />
                                </button>
                                <button 
                                  onClick={() => eliminarProducto(prod.id, prod.nombre)} 
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer"
                                  title="Eliminar"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={7} className="text-center py-12 text-gray-500">
                            No se encontraron productos en la base de datos.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

                    {currentSection === "danados" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-white rounded-2xl border border-gray-200 p-6 shadow-sm gap-4">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Productos Dañados</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Busca un producto y márcalo como dañado uno por uno (se descuenta 1 unidad del inventario). También puedes devolverlo al inventario si fue un error.
                  </p>
                </div>
                <div className="px-4 py-2 rounded-xl bg-red-50 border border-red-200 text-xs font-black text-red-700">
                  Registros dañados: {danados.length}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm space-y-3">
                <label className="block text-xs font-bold text-gray-500 uppercase">
                  Buscar producto en inventario para marcar como dañado (selección individual, 1 unidad)
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                  <input
                    type="text"
                    value={busquedaDanados}
                    onChange={(e) => setBusquedaDanados(e.target.value)}
                    placeholder="Escribe el nombre o código del producto dañado..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-red-500 bg-gray-50/50"
                  />
                </div>

                {busquedaDanados.trim() !== "" && (
                  <div className="mt-2 bg-white border border-gray-200 rounded-xl shadow-md max-h-60 overflow-y-auto divide-y divide-gray-100">
                    {products
                      .filter(
                        (p: any) =>
                          (p.nombre || "").toLowerCase().includes(busquedaDanados.toLowerCase()) ||
                          (p.codigo || "").toLowerCase().includes(busquedaDanados.toLowerCase())
                      )
                      .sort((a: any, b: any) => (a.nombre || "").localeCompare(b.nombre || "", "es", { sensitivity: "base" }))
                      .map((prod: any) => {
                        const sinStock = (Number(prod.cantidad) || 0) <= 0;
                        return (
                          <div key={prod.id} className="p-3 flex justify-between items-center hover:bg-gray-50 gap-3">
                            <div>
                              <p className="font-bold text-gray-900 text-sm">{prod.nombre}</p>
                              <p className="text-xs font-mono font-bold text-gray-600">Código: {prod.codigo || "N/A"}</p>
                              <p className="text-xs text-gray-500">
                                Stock disponible: <span className={cn("font-bold", sinStock ? "text-red-600" : "text-emerald-700")}>{prod.cantidad} un.</span> · Costo: ${(Number(prod.pCompra) || 0).toFixed(2)}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => marcarProductoDanadoIndividual(prod)}
                              disabled={sinStock || marcandoDanadoId === prod.id}
                              className="bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer shrink-0"
                            >
                              {marcandoDanadoId === prod.id ? "Moviendo..." : sinStock ? "Sin stock" : "Marcar dañado (1 un.)"}
                            </Button>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-200 text-xs font-black text-gray-600 uppercase tracking-wider">
                        <th className="py-4 px-6">Fecha</th>
                        <th className="py-4 px-6">Código</th>
                        <th className="py-4 px-6">Producto</th>
                        <th className="py-4 px-6 text-center">Cantidad</th>
                        <th className="py-4 px-6 text-right">Costo ($)</th>
                        <th className="py-4 px-6 text-center">Acción</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-sm">
                      {danados.length > 0 ? (
                        danados.map((item: any) => (
                          <tr key={item.id} className="hover:bg-gray-50/80 transition">
                            <td className="py-4 px-6 text-xs text-gray-500">
                              {item.fecha ? new Date(item.fecha).toLocaleString() : "—"}
                            </td>
                            <td className="py-4 px-6 font-mono font-bold text-gray-700">{item.codigo || "N/A"}</td>
                            <td className="py-4 px-6 font-bold text-gray-900">{item.nombre}</td>
                            <td className="py-4 px-6 text-center">
                              <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-red-50 text-red-700">
                                {item.cantidad || 1} un.
                              </span>
                            </td>
                            <td className="py-4 px-6 text-right font-medium text-gray-700">
                              ${(Number(item.pCompra) || 0).toFixed(2)}
                            </td>
                            <td className="py-4 px-6 text-center">
                              <button
                                type="button"
                                onClick={() => devolverDanadoAInventario(item)}
                                disabled={devolviendoDanadoId === item.id}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition cursor-pointer inline-flex items-center gap-1.5"
                                title="Devolver al inventario"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                {devolviendoDanadoId === item.id ? "Devolviendo..." : "Devolver al inventario"}
                              </button>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="text-center py-12 text-gray-500">
                            No hay productos registrados como dañados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

{currentSection === "auditoria" && (
            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">Historial de Ediciones y Eliminaciones</h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Registro permanente de seguridad. Ningún movimiento en esta bitácora puede editarse ni borrarse.
                  </p>
                </div>
                <span className="text-xs font-bold px-3 py-1.5 rounded-xl bg-gray-100 text-gray-700">
                  Total registros: {auditoria.length}
                </span>
              </div>

              <div className="space-y-3">
                {auditoria.length > 0 ? (
                  auditoria.map((log: any) => (
                    <div key={log.id} className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm flex flex-col sm:flex-row justify-between items-start gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              "text-xs font-black uppercase px-2.5 py-0.5 rounded-lg",
                              log.accion === "Eliminado" ? "bg-red-100 text-red-700" : "bg-blue-100 text-blue-700"
                            )}
                          >
                            {log.accion}
                          </span>
                          <span className="text-xs font-bold px-2.5 py-0.5 rounded-lg bg-gray-100 text-gray-700">
                            {log.modulo}
                          </span>
                          <span className="text-xs text-gray-400">
                            {new Date(log.fecha).toLocaleString()} · {log.usuario}
                          </span>
                        </div>
                        <p className="font-bold text-gray-900 text-sm">{log.resumen}</p>
                        {log.detalle && (
                          <p className="text-xs text-gray-600 whitespace-pre-line bg-gray-50 border border-gray-100 rounded-xl px-3 py-2 mt-1">
                            {log.detalle}
                          </p>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center text-gray-400 text-sm">
                    Aún no hay ediciones ni eliminaciones registradas.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </main>

      {/* MODAL: DETALLE DE PAGO PENDIENTE */}
      {/* MODAL: AJUSTAR CAJA */}
      {modalCajaOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 space-y-5">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="text-xl font-black text-gray-900">Ajustar caja</h3>
                <p className="text-xs text-gray-500 mt-0.5">Fija el saldo exacto de cada método. Úsalo para la carga inicial o para corregir tras contar el efectivo.</p>
              </div>
              <button
                onClick={() => setModalCajaOpen(false)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Efectivo (BS)</label>
                <input
                  type="number"
                  step="0.01"
                  value={cajaForm.efectivo}
                  onChange={(e) => setCajaForm((f) => ({ ...f, efectivo: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Divisas ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={cajaForm.divisas}
                  onChange={(e) => setCajaForm((f) => ({ ...f, divisas: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Pago móvil (BS)</label>
                <input
                  type="number"
                  step="0.01"
                  value={cajaForm.pagoMovil}
                  onChange={(e) => setCajaForm((f) => ({ ...f, pagoMovil: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Transferencia (BS)</label>
                <input
                  type="number"
                  step="0.01"
                  value={cajaForm.transferencia}
                  onChange={(e) => setCajaForm((f) => ({ ...f, transferencia: e.target.value }))}
                  placeholder="0.00"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalCajaOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <Button
                  onClick={guardarCaja}
                  disabled={guardandoCaja}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm cursor-pointer"
                >
                  {guardandoCaja ? "Guardando..." : "Guardar"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: SELECCIONAR TIPO DE DEUDA */}
      {modalDeudaOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100 space-y-5">
            <div className="flex justify-between items-center">
              <h3 className="text-xl font-black text-gray-900">Crear deuda</h3>
              <button
                onClick={() => setModalDeudaOpen(false)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-500">Elige qué tipo de deuda quieres registrar.</p>

            <div className="space-y-3">
              <button
                type="button"
                onClick={elegirDeudaProductos}
                className="w-full text-left p-4 rounded-2xl border border-gray-200 hover:border-amber-500 hover:shadow-md transition cursor-pointer flex items-center gap-4"
              >
                <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-gray-900">Deuda por productos</p>
                  <p className="text-xs text-gray-500">El cliente se lleva productos y paga después.</p>
                </div>
              </button>

              <button
                type="button"
                onClick={elegirPrestamo}
                className="w-full text-left p-4 rounded-2xl border border-gray-200 hover:border-blue-500 hover:shadow-md transition cursor-pointer flex items-center gap-4"
              >
                <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
                  <DollarSign className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-gray-900">Préstamo</p>
                  <p className="text-xs text-gray-500">Le prestas dinero y defines cuánto te debe devolver y cuándo.</p>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: NUEVO PRÉSTAMO */}
      {modalPrestamoOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-50 text-blue-600 rounded-xl">
                  <DollarSign className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900">Nuevo préstamo</h3>
                  <p className="text-xs text-gray-500">Se guardará en Pagos pendientes como una deuda.</p>
                </div>
              </div>
              <button
                onClick={cerrarModalPrestamo}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Nombre del cliente</label>
                <input
                  type="text"
                  value={prestamoCliente}
                  onChange={(e) => setPrestamoCliente(e.target.value)}
                  placeholder="Ej: Juan Pérez"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">¿En qué le prestas?</label>
                <div className="grid grid-cols-3 gap-2">
                  {["Divisas", "Efectivo", "Pago movil"].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPrestamoMetodo(m)}
                      className={cn(
                        "py-2 px-2 text-xs font-bold rounded-xl border transition text-center cursor-pointer",
                        prestamoMetodo === m ? "bg-blue-600 text-white border-blue-600 shadow-sm" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                      )}
                    >
                      {m === "Divisas" ? "Divisas ($)" : m === "Efectivo" ? "Efectivo (BS)" : "Pago móvil (BS)"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">¿Cuánto le prestas? ({prestamoUnidad})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={prestamoMonto}
                    onChange={(e) => {
                      setPrestamoMonto(e.target.value);
                      // Por defecto, lo que se cobra es igual a lo prestado (sin interés); se puede editar.
                      if (!prestamoACobrar) setPrestamoACobrar(e.target.value);
                    }}
                    placeholder="0.00"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">¿Cuánto le vas a cobrar? ({prestamoUnidad})</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={prestamoACobrar}
                    onChange={(e) => setPrestamoACobrar(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {prestamoMontoNum > 0 && prestamoACobrarNum > 0 && (
                <div className="space-y-1 bg-blue-50 border border-blue-100 rounded-xl px-3 py-2">
                  <div className="flex justify-between items-center text-xs font-bold text-blue-900">
                    <span>Ganancia por el préstamo:</span>
                    <span>${prestamoGananciaNum.toFixed(2)} ({fmtBs(prestamoGananciaNum * tasaBcvSegura)} BS)</span>
                  </div>
                  {prestamoEsBs && (
                    <p className="text-[11px] text-blue-800">
                      Equivale a ${prestamoMontoDolares.toFixed(2)} prestados y ${prestamoACobrarDolares.toFixed(2)} a cobrar, a la tasa BCV actual ({fmtBs(tasaBcvSegura)}).
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Fecha en que debe pagar</label>
                <input
                  type="date"
                  value={prestamoFecha}
                  onChange={(e) => setPrestamoFecha(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Nota (opcional)</label>
                <input
                  type="text"
                  value={prestamoNota}
                  onChange={(e) => setPrestamoNota(e.target.value)}
                  placeholder="Ej: Préstamo para repuestos de su moto"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {errorPrestamo && (prestamoCliente || prestamoMonto || prestamoACobrar || prestamoFecha) && (
                <p className="text-xs font-bold text-amber-700">{errorPrestamo}</p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={cerrarModalPrestamo}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <Button
                  onClick={confirmarPrestamo}
                  disabled={!!errorPrestamo || guardandoPrestamo}
                  className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm cursor-pointer"
                >
                  {guardandoPrestamo ? "Guardando..." : "Registrar préstamo"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {ventaPendienteActual && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900">Pago pendiente</h3>
                  <p className="text-xs text-gray-500">{new Date(ventaPendienteActual.fecha).toLocaleString()} (ID: {ventaPendienteActual.id.slice(0, 8)})</p>
                </div>
              </div>
              <button 
                onClick={cerrarPendiente}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-100 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-gray-500 uppercase">Cliente</span>
                <span className="text-sm font-black text-gray-900">{ventaPendienteActual.cliente || "Sin nombre"}</span>
              </div>
              {ventaPendienteActual.tipo === "prestamo" && (
                <div className="space-y-1 bg-blue-50 border border-blue-100 rounded-xl p-3">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-blue-900 uppercase">Monto prestado</span>
                    <span className="font-bold text-blue-900">
                      {ventaPendienteActual.prestamo?.moneda === "Divisas"
                        ? `$${(ventaPendienteActual.prestamo?.montoPrestadoNativo ?? ventaPendienteActual.prestamo?.montoPrestado ?? 0).toFixed(2)}`
                        : `${fmtBs(ventaPendienteActual.prestamo?.montoPrestadoNativo || 0)} BS`}
                    </span>
                  </div>
                  {ventaPendienteActual.prestamo?.moneda && ventaPendienteActual.prestamo.moneda !== "Divisas" && (
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-bold text-blue-900 uppercase">Vía</span>
                      <span className="font-bold text-blue-900">{ventaPendienteActual.prestamo.moneda}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-blue-900 uppercase">Ganancia esperada</span>
                    <span className="font-bold text-blue-900">${(ventaPendienteActual.prestamo?.ganancia || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-blue-900 uppercase">Fecha de pago</span>
                    <span className="font-bold text-blue-900">{ventaPendienteActual.prestamo?.fechaLimite || "—"}</span>
                  </div>
                </div>
              )}
              {ventaPendienteActual.concepto && (
                <div className="flex justify-between items-start gap-3">
                  <span className="text-xs font-bold text-gray-500 uppercase">{ventaPendienteActual.tipo === "prestamo" ? "Nota" : "Concepto"}</span>
                  <span className="text-xs font-medium text-gray-800 text-right whitespace-pre-line">{ventaPendienteActual.concepto}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-gray-500 uppercase">Total de la venta</span>
                <span className="text-sm font-bold text-gray-700">${ventaPendienteActual.totalDolares.toFixed(2)}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-gray-500 uppercase">Ya pagado</span>
                <span className="text-sm font-bold text-emerald-700">
                  ${Math.max(0, ventaPendienteActual.totalDolares - ventaPendienteActual.montoPendiente).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between items-center border-t border-amber-100 pt-2">
                <span className="text-sm font-bold text-gray-700">Monto que debe</span>
                <div className="text-right">
                  <p className="text-xl font-black text-amber-600">${ventaPendienteActual.montoPendiente.toFixed(2)}</p>
                  <p className="text-xs font-bold text-gray-500">{fmtBs(ventaPendienteActual.montoPendiente * tasaBcv)} BS</p>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-gray-500 uppercase">Productos:</p>
              <div className="space-y-2">
                {ventaPendienteActual.items.map((item: any, idx: number) => (
                  <div key={idx} className="flex justify-between items-center bg-gray-50 px-3 py-2 rounded-xl text-xs">
                    <span className="font-bold text-gray-800">{item.qty}x {item.nombre}</span>
                    <span className="text-gray-600">${(item.pVenta * item.qty).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>

            {Array.isArray(ventaPendienteActual.pagos) && ventaPendienteActual.pagos.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-gray-500 uppercase">Pagos registrados:</p>
                <div className="space-y-1.5">
                  {ventaPendienteActual.pagos.map((p: any, idx: number) => (
                    <div key={idx} className="bg-gray-50 px-3 py-2 rounded-lg space-y-2">
                      <div className="flex justify-between items-center text-[11px] text-gray-600 gap-2">
                        <span>
                          {etiquetaTipoPago(p.tipo)} · {p.metodo} · {new Date(p.fecha).toLocaleDateString()}
                          {p.editado ? " · (editado)" : ""}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-gray-800">{fmtPago(p)}</span>
                          <button
                            type="button"
                            onClick={() => abrirEditarPagoPendiente(idx, p)}
                            className="p-1 text-blue-600 hover:bg-blue-100 rounded transition cursor-pointer"
                            title="Editar pago/abono"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => eliminarPagoPendiente(idx)}
                            className="p-1 text-red-600 hover:bg-red-100 rounded transition cursor-pointer"
                            title="Eliminar pago/abono"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {editPagoIdx === idx && (
                        <div className="p-2.5 bg-white border border-blue-200 rounded-xl space-y-2">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {METODOS_PAGO.map((m) => (
                              <button
                                key={m}
                                type="button"
                                onClick={() => { setEditPagoMetodo(m); if (!necesitaReferencia(m)) setEditPagoRef(""); }}
                                className={cn(
                                  "py-1 px-2 text-[11px] font-bold rounded-lg border transition cursor-pointer",
                                  editPagoMetodo === m ? "bg-blue-600 text-white border-blue-600" : "bg-gray-50 text-gray-700 border-gray-200"
                                )}
                              >
                                {m}
                              </button>
                            ))}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="number"
                              step="0.01"
                              value={editPagoMonto}
                              onChange={(e) => setEditPagoMonto(e.target.value)}
                              placeholder={editPagoMetodo === "Divisas" ? "Monto ($)" : "Monto (BS)"}
                              className="flex-1 min-w-[110px] px-2.5 py-1.5 text-xs font-bold border border-gray-200 rounded-lg"
                            />
                            {necesitaReferencia(editPagoMetodo) && (
                              <input
                                type="text"
                                maxLength={4}
                                value={editPagoRef}
                                onChange={(e) => setEditPagoRef(e.target.value.replace(/\D/g, "").slice(0, 4))}
                                placeholder="Ref (4 díg.)"
                                className="w-24 px-2.5 py-1.5 text-xs font-bold border border-gray-200 rounded-lg"
                              />
                            )}
                            <button
                              type="button"
                              onClick={guardarEdicionPagoPendiente}
                              disabled={guardandoPendiente}
                              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg cursor-pointer"
                            >
                              Guardar
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditPagoIdx(null)}
                              className="px-2.5 py-1.5 text-xs font-bold text-gray-500 hover:bg-gray-100 rounded-lg cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {modoPendiente === "detalle" && (
              <div className="space-y-2 pt-2 border-t border-gray-100">
                <div className="grid grid-cols-2 gap-3">
                  <Button
                    onClick={() => setModoPendiente("abonar")}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 rounded-xl cursor-pointer"
                  >
                    Abonar
                  </Button>
                  <Button
                    onClick={() => setModoPendiente("finalizar")}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl cursor-pointer"
                  >
                    Pago finalizado
                  </Button>
                </div>
                <button
                  type="button"
                  onClick={() => eliminarVenta(ventaPendienteActual)}
                  className="w-full py-2 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar deuda completa
                </button>
              </div>
            )}

            {modoPendiente === "abonar" && (
              <div className="space-y-4 pt-3 border-t border-gray-100">
                <p className="text-xs font-bold text-gray-600 uppercase">Registrar abono</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {METODOS_PAGO.map((metodo) => (
                    <button
                      key={metodo}
                      type="button"
                      onClick={() => { setAbonoMetodo(metodo); setAbonoRef(""); }}
                      className={cn(
                        "py-2 px-3 text-xs font-bold rounded-xl border transition text-center cursor-pointer",
                        abonoMetodo === metodo ? "bg-amber-600 text-white border-amber-600 shadow-sm" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                      )}
                    >
                      {metodo}
                    </button>
                  ))}
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                    Monto del abono {abonoMetodo === "Divisas" ? "($)" : "(BS)"}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={abonoMonto}
                    onChange={(e) => setAbonoMonto(e.target.value)}
                    placeholder="0.00"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  {abonoMontoNum > 0 && (
                    <p className="text-[11px] text-gray-500 mt-1">
                      Equivale a ${abonoDolares.toFixed(2)} · Quedaría debiendo {fmtDolaresYBs(Math.max(0, ventaPendienteActual.montoPendiente - abonoDolares))}
                    </p>
                  )}
                </div>
                {necesitaReferencia(abonoMetodo) && (
                  <input
                    type="text"
                    maxLength={4}
                    value={abonoRef}
                    onChange={(e) => setAbonoRef(e.target.value.replace(/\D/g, ""))}
                    placeholder="Referencia: últimos 4 dígitos (Ej: 4829)"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                )}
                {errorAbono && abonoMontoNum > 0 && <p className="text-xs font-bold text-amber-700">{errorAbono}</p>}
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setModoPendiente("detalle")}
                    className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                  >
                    Volver
                  </button>
                  <Button
                    onClick={procesarAbono}
                    disabled={!!errorAbono || guardandoPendiente}
                    className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-6 py-2.5 rounded-xl cursor-pointer"
                  >
                    {guardandoPendiente ? "Guardando..." : "Confirmar abono"}
                  </Button>
                </div>
              </div>
            )}

            {modoPendiente === "finalizar" && (
              <div className="space-y-4 pt-3 border-t border-gray-100">
                <p className="text-xs font-bold text-gray-600 uppercase">
                  ¿Con qué pagó los ${ventaPendienteActual.montoPendiente.toFixed(2)} ({fmtBs(ventaPendienteActual.montoPendiente * tasaBcvSegura)} BS) restantes?
                </p>
                <SelectorPagos
                  form={pagoFinal}
                  auto={autoFinal}
                  objetivoDolares={debeDolares}
                  objetivoBs={debeBs}
                  pagadoDolares={pagadoFinalDolares}
                  tasa={tasaBcvSegura}
                />
                {errorFinal && (pagosFinalPreview.length > 0 || pagoFinal.metodos.length > 0) && !autoFinal && (
                  <p className="text-xs font-bold text-amber-700">{errorFinal}</p>
                )}
                {autoFinal && errorFinal && <p className="text-xs font-bold text-amber-700">{errorFinal}</p>}
                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => { setModoPendiente("detalle"); pagoFinal.reset(); }}
                    className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                  >
                    Volver
                  </button>
                  <Button
                    onClick={procesarPagoFinalizado}
                    disabled={!!errorFinal || guardandoPendiente}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl cursor-pointer"
                  >
                    {guardandoPendiente ? "Guardando..." : "Finalizar pago"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: GASTO (nuevo / editar) */}
      {modalGastoOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-rose-50 text-rose-700 rounded-xl">
                  <DollarSign className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900">{gastoEditId ? "Editar gasto" : "Nuevo gasto"}</h3>
                  <p className="text-xs text-gray-500">Qué gastaste, cuánto y con qué pagaste</p>
                </div>
              </div>
              <button
                onClick={cerrarModalGasto}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">¿Qué gastaste?</label>
              <input
                type="text"
                value={gastoConcepto}
                onChange={(e) => setGastoConcepto(e.target.value)}
                placeholder="Ej: Agua, artículos del baño, bolsas..."
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Fecha del gasto</label>
              <input
                type="date"
                value={gastoFecha}
                onChange={(e) => setGastoFecha(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-3">
              <SelectorPagos form={formGasto} auto={false} objetivoDolares={0} objetivoBs={0} mostrarResumen={false} titulo="Pagado con" />

              <div className="pt-3 border-t border-gray-200 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-600 uppercase">Comisión (BS) <span className="normal-case font-medium text-gray-400">(opcional)</span></label>
                    <p className="text-[11px] text-gray-400">Se suma al gasto y se descuenta de la caja</p>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={gastoComision}
                    onChange={(e) => setGastoComision(e.target.value)}
                    placeholder="0.00"
                    className="w-36 px-3 py-1.5 rounded-lg border border-gray-200 text-sm font-bold text-right bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
                {comisionGastoBs > 0 && metodosBsGasto.length > 1 && (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-bold text-gray-500">Descontar comisión de:</span>
                    <div className="flex flex-wrap gap-1.5">
                      {metodosBsGasto.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setGastoComisionMetodo(m)}
                          className={cn(
                            "px-2.5 py-1 text-[11px] font-bold rounded-lg border transition cursor-pointer",
                            metodoComisionActivo === m
                              ? "bg-rose-600 text-white border-rose-600"
                              : "bg-white text-gray-700 border-gray-200 hover:bg-gray-100"
                          )}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {(pagosGastoPrev.length > 0 || comisionGastoBs > 0) && (
                <p className="text-[11px] text-gray-600 pt-1">
                  Total gasto equivalente: <strong className="text-rose-700">${totalGastoConComisionDolares.toFixed(2)}</strong>
                  {comisionGastoBs > 0 ? ` (incluye ${fmtBs(comisionGastoBs)} BS / $${comisionGastoDolares.toFixed(2)} de comisión en ${metodoComisionActivo})` : " (los Bs se convierten con la tasa BCV actual)"}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Nota (opcional)</label>
              <input
                type="text"
                value={gastoNota}
                onChange={(e) => setGastoNota(e.target.value)}
                placeholder="Ej: compra en el abasto de la esquina"
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            {errorGasto && (gastoConcepto.trim() !== "" || pagosGastoPrev.length > 0) && (
              <p className="text-xs font-bold text-amber-700 text-right">{errorGasto}</p>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={cerrarModalGasto}
                className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <Button
                onClick={guardarGasto}
                disabled={!!errorGasto || guardandoGasto}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm cursor-pointer"
              >
                {guardandoGasto ? "Guardando..." : (gastoEditId ? "Guardar cambios" : "Guardar gasto")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: INTERCAMBIO INTERNO (nuevo / editar) */}
      {modalIntercambioOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-sky-50 text-sky-700 rounded-xl">
                  <RefreshCw className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900">{intercambioEditId ? "Editar intercambio" : "Nuevo intercambio interno"}</h3>
                  <p className="text-xs text-gray-500">Escribe los montos tal cual los recibiste y los diste, por cada método</p>
                </div>
              </div>
              <button
                onClick={cerrarModalIntercambio}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-3">
              <p className="text-sm font-black text-gray-800 uppercase">Recibí</p>
              <SelectorPagos form={formRec} auto={false} objetivoDolares={0} objetivoBs={0} mostrarResumen={false} titulo="Recibí con" />
            </div>

            <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-3">
              <p className="text-sm font-black text-gray-800 uppercase">Di</p>
              <SelectorPagos form={formEnt} auto={false} objetivoDolares={0} objetivoBs={0} mostrarResumen={false} titulo="Di con" />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Nota (opcional)</label>
              <input
                type="text"
                value={intercambioNota}
                onChange={(e) => setIntercambioNota(e.target.value)}
                placeholder="Ej: cliente que vendió dólares"
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            {errorIntercambio && (recibidosPrev.length > 0 || entregadosPrev.length > 0) && (
              <p className="text-xs font-bold text-amber-700 text-right">{errorIntercambio}</p>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={cerrarModalIntercambio}
                className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <Button
                onClick={guardarIntercambio}
                disabled={!!errorIntercambio || guardandoIntercambio}
                className="bg-sky-600 hover:bg-sky-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm cursor-pointer"
              >
                {guardandoIntercambio ? "Guardando..." : (intercambioEditId ? "Guardar cambios" : "Guardar intercambio")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRAR DEVOLUCIÓN O CAMBIO */}
      {modalDevolucionOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto space-y-6">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-50 text-amber-700 rounded-xl">
                  <RotateCcw className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900">Procesar Devolución / Cambio</h3>
                  <p className="text-xs text-gray-500">Selecciona la venta, los productos y la cantidad afectada</p>
                </div>
              </div>
              <button
                onClick={cerrarModalDevolucion}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">1. Buscar venta realizada</label>
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                  <input
                    type="text"
                    value={busquedaVentaDev}
                    onChange={(e) => setBusquedaVentaDev(e.target.value)}
                    placeholder="Buscar por ID, repuesto, cliente o concepto..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-amber-500 bg-gray-50/50"
                  />
                </div>

                {busquedaVentaDev.trim() !== "" && !ventaDev && (
                  <div className="mt-2 bg-white border border-gray-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-gray-100">
                    {sales.filter(s =>
                      s.items.length > 0 && (
                        s.id.toLowerCase().includes(busquedaVentaDev.toLowerCase()) ||
                        (s.concepto || "").toLowerCase().includes(busquedaVentaDev.toLowerCase()) ||
                        (s.cliente || "").toLowerCase().includes(busquedaVentaDev.toLowerCase()) ||
                        s.items.some((i: any) => i.nombre.toLowerCase().includes(busquedaVentaDev.toLowerCase()))
                      )
                    ).map(sale => (
                      <div key={sale.id} className="p-3 flex justify-between items-center hover:bg-gray-50">
                        <div>
                          <p className="font-bold text-gray-900 text-xs">Venta ID: {sale.id.slice(0, 10)} | Fecha: {new Date(sale.fecha).toLocaleString()}</p>
                          <p className="text-[11px] text-gray-500">{sale.items.map((i: any) => `${i.qty}x ${i.nombre}`).join(", ")}</p>
                        </div>
                        <Button
                          onClick={() => { setVentaDevId(sale.id); setBusquedaVentaDev(""); setDevSel({}); setCambioNuevos([]); formLiq.resetMontos(); }}
                          size="sm"
                          className="bg-amber-600 hover:bg-amber-700 text-white text-xs cursor-pointer"
                        >
                          Seleccionar
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {ventaDev && (
                <div className="p-4 bg-emerald-50/50 rounded-2xl border border-emerald-100 space-y-3">
                  <div className="flex justify-between items-center">
                    <div>
                      <span className="text-xs font-bold text-emerald-800">Venta: {ventaDev.id.slice(0, 10)}</span>
                      <p className="text-[11px] text-emerald-700 mt-0.5">Fecha de la venta: <strong>{new Date(ventaDev.fecha).toLocaleString()}</strong></p>
                      {ventaDev.pendiente && (
                        <p className="text-[11px] text-amber-700 font-bold mt-0.5">Esta venta tiene un pago pendiente de ${(ventaDev.montoPendiente || 0).toFixed(2)}</p>
                      )}
                    </div>
                    <button onClick={() => { setVentaDevId(null); setDevSel({}); setCambioNuevos([]); formLiq.resetMontos(); }} className="text-xs text-red-600 font-bold hover:underline cursor-pointer">Cambiar venta</button>
                  </div>
                  <p className="text-xs font-bold text-gray-600 uppercase">2. Selecciona los productos que se devuelven (puedes elegir varios):</p>
                  <div className="space-y-2">
                    {ventaDev.items.map((item: any, idx: number) => {
                      const sel = devSel[idx] ? Math.min(item.qty, devSel[idx]) : 0;
                      return (
                        <div
                          key={idx}
                          className={cn(
                            "p-3 rounded-xl border transition",
                            sel > 0 ? "bg-amber-50 border-amber-400" : "bg-white border-gray-200 hover:bg-gray-50"
                          )}
                        >
                          <div onClick={() => alternarItemDev(idx)} className="flex justify-between items-center gap-3 cursor-pointer">
                            <div className="flex items-center gap-3">
                              <input type="checkbox" readOnly checked={sel > 0} className="w-4 h-4 accent-amber-600 cursor-pointer" />
                              <div>
                                <p className="text-sm font-bold text-gray-800">{item.qty}x {item.nombre}</p>
                                {item.codigo && <p className="text-[11px] font-mono text-gray-500">Código: {item.codigo}</p>}
                              </div>
                            </div>
                            <span className="text-xs text-gray-600 text-right">${(item.pVenta * item.qty).toFixed(2)} · {fmtBs(item.pFinalBs * item.qty)} BS</span>
                          </div>
                          {sel > 0 && (
                            <div className="flex items-center justify-between gap-3 mt-3 pt-3 border-t border-amber-200">
                              <p className="text-xs font-bold text-gray-700">
                                Unidades a devolver
                                <span className="font-normal text-gray-500"> (${item.pVenta.toFixed(2)} c/u · {fmtBs(item.pFinalBs)} BS)</span>
                              </p>
                              <div className="flex items-center gap-2">
                                <button type="button" onClick={() => cambiarCantidadDevolver(idx, -1)} className="p-1.5 border border-gray-200 rounded-lg text-gray-600 bg-white hover:bg-gray-50 cursor-pointer">
                                  <Minus className="w-4 h-4" />
                                </button>
                                <span className="w-8 text-center text-sm font-black text-gray-900">{sel}</span>
                                <button
                                  type="button"
                                  onClick={() => cambiarCantidadDevolver(idx, 1)}
                                  disabled={sel >= item.qty}
                                  className="p-1.5 border border-gray-200 rounded-lg text-gray-600 bg-white hover:bg-gray-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <Plus className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {itemsDevSel.length > 0 && (
                <div className="space-y-4 pt-2 border-t border-gray-100">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1">3. Tipo de Operación</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => { setTipoDevolucion("devolucion"); formLiq.resetMontos(); }}
                        className={cn("py-2.5 px-3 text-xs font-bold rounded-xl border transition cursor-pointer text-center", tipoDevolucion === "devolucion" ? "bg-amber-600 text-white border-amber-600 shadow-sm" : "bg-white text-gray-700 border-gray-200")}
                      >
                        Devolución / Reembolso
                      </button>
                      <button
                        type="button"
                        onClick={() => { setTipoDevolucion("cambio"); formLiq.resetMontos(); }}
                        className={cn("py-2.5 px-3 text-xs font-bold rounded-xl border transition cursor-pointer text-center", tipoDevolucion === "cambio" ? "bg-amber-600 text-white border-amber-600 shadow-sm" : "bg-white text-gray-700 border-gray-200")}
                      >
                        Cambio por otros productos
                      </button>
                    </div>
                  </div>

                  {tipoDevolucion === "cambio" && (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Busca y agrega los productos nuevos de reemplazo</label>
                        <div className="relative">
                          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                          <input
                            type="text"
                            value={busquedaCambio}
                            onChange={(e) => setBusquedaCambio(e.target.value)}
                            placeholder="Escribe el nombre o código del repuesto..."
                            className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                          />
                        </div>
                        {busquedaCambio.trim() !== "" && (() => {
                          const q = busquedaCambio.trim().toLowerCase();
                          const resultados = [...products]
                            .filter((p) => (p.nombre || "").toLowerCase().includes(q) || (p.codigo || "").toLowerCase().includes(q))
                            .sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" }));
                          return (
                            <div className="mt-2 bg-white border border-gray-200 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-gray-100">
                              {resultados.length > 0 ? resultados.map((prod) => {
                                const calc = calcularPrecios(prod.pCompra);
                                const libre = stockDisponibleCambio(prod.id) - (nuevoPorId[prod.id] || 0);
                                return (
                                  <div key={prod.id} className="p-3 flex justify-between items-center gap-3 hover:bg-gray-50">
                                    <div>
                                      <p className="font-bold text-gray-900 text-sm">{prod.nombre}</p>
                                      <p className="text-xs font-mono font-bold text-gray-600">Código: {prod.codigo}</p>
                                      <p className="text-xs text-gray-500">Stock: {libre} | Venta: ${calc.pVenta.toFixed(2)} ({fmtBs(calc.pFinalBs)} BS)</p>
                                    </div>
                                    <Button
                                      onClick={() => { agregarProductoCambio(prod.id); setBusquedaCambio(""); }}
                                      size="sm"
                                      className="bg-amber-600 hover:bg-amber-700 text-white text-xs cursor-pointer"
                                      disabled={libre <= 0}
                                    >
                                      {libre > 0 ? "Agregar" : "Agotado"}
                                    </Button>
                                  </div>
                                );
                              }) : (
                                <p className="p-3 text-xs text-gray-500 text-center">No se encontraron productos.</p>
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      {lineasCambio.map((l) => {
                        const c = calcularPrecios(l.producto.pCompra);
                        return (
                          <div key={l.id} className="flex items-center justify-between gap-3 bg-gray-50 rounded-xl border border-gray-200 p-3">
                            <div>
                              <p className="text-xs font-bold text-gray-800">{l.producto.nombre}</p>
                              <p className="text-[11px] font-mono text-gray-500">Código: {l.producto.codigo}</p>
                              <p className="text-[11px] text-gray-500">${c.pVenta.toFixed(2)} c/u ({fmtBs(c.pFinalBs)} BS)</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <button type="button" onClick={() => cambiarCantidadCambio(l.id, -1)} className="p-1.5 border border-gray-200 rounded-lg text-gray-600 bg-white hover:bg-gray-50 cursor-pointer" title={l.qty === 1 ? "Quitar" : "Restar"}>
                                {l.qty === 1 ? <Trash2 className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
                              </button>
                              <span className="w-8 text-center text-sm font-black text-gray-900">{l.qty}</span>
                              <button
                                type="button"
                                onClick={() => cambiarCantidadCambio(l.id, 1)}
                                disabled={l.qty >= stockDisponibleCambio(l.id)}
                                className="p-1.5 border border-gray-200 rounded-lg text-gray-600 bg-white hover:bg-gray-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* RESUMEN: quién le debe a quién */}
                  {calcDev && (tipoDevolucion === "devolucion" || lineasCambio.length > 0) && (
                    <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-3">
                      <div className="space-y-1.5 text-xs">
                        <div className="flex justify-between gap-3">
                          <span className="font-bold text-gray-500 uppercase">Productos que devuelve</span>
                          <span className="font-bold text-gray-800">${calcDev.valorDevueltoDolares.toFixed(2)} · {fmtBs(calcDev.valorDevueltoDolares * tasaBcvSegura)} BS</span>
                        </div>
                        {tipoDevolucion === "cambio" && (
                          <div className="flex justify-between gap-3">
                            <span className="font-bold text-gray-500 uppercase">Productos nuevos</span>
                            <span className="font-bold text-gray-800">${calcDev.valorNuevoDolares.toFixed(2)} · {fmtBs(calcDev.valorNuevoDolares * tasaBcvSegura)} BS</span>
                          </div>
                        )}
                      </div>

                      {saldoDev < -TOLERANCIA && (
                        <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                          <p className="text-[11px] font-black text-red-700 uppercase">Debes dar dinero al cliente</p>
                          <p className="text-xl font-black text-red-700">${Math.abs(saldoDev).toFixed(2)}</p>
                          <p className="text-xs font-bold text-red-600">{fmtBs(Math.abs(saldoDev) * tasaBcvSegura)} BS (tasa BCV)</p>
                        </div>
                      )}
                      {saldoDev > TOLERANCIA && !esVentaPendienteDev && (
                        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                          <p className="text-[11px] font-black text-emerald-700 uppercase">El cliente debe pagarte la diferencia</p>
                          <p className="text-xl font-black text-emerald-700">${saldoDev.toFixed(2)}</p>
                          <p className="text-xs font-bold text-emerald-600">{fmtBs(saldoDev * tasaBcvSegura)} BS (tasa BCV)</p>
                        </div>
                      )}
                      {saldoDev > TOLERANCIA && esVentaPendienteDev && (() => {
                        const nuevoSaldoPend = redondear((ventaDev?.montoPendiente || 0) + saldoDev);
                        return (
                          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                            <p className="text-[11px] font-black text-amber-700 uppercase">Diferencia del cambio (+${saldoDev.toFixed(2)}) · Nuevo saldo pendiente</p>
                            <p className="text-xl font-black text-amber-700">${nuevoSaldoPend.toFixed(2)}</p>
                            <p className="text-xs font-bold text-amber-600">{fmtBs(nuevoSaldoPend * tasaBcvSegura)} BS (tasa BCV)</p>
                          </div>
                        );
                      })()}
                      {Math.abs(saldoDev) <= TOLERANCIA && (
                        <div className="p-3 rounded-xl bg-gray-100 border border-gray-200 text-xs font-bold text-gray-600">
                          {esVentaPendienteDev && (ventaDev?.montoPendiente || 0) > TOLERANCIA
                            ? "La venta queda sin deuda pendiente. No hay dinero que mover."
                            : "Sin diferencia: no hay dinero que entregar ni cobrar."}
                        </div>
                      )}

                      {liquidaAhora && (
                        <div className="space-y-3 pt-1">
                          <p className="text-xs font-bold text-gray-600 uppercase">
                            {saldoDev < 0 ? "¿Con qué le entregas el dinero?" : "¿Con qué paga la diferencia?"}
                          </p>
                          <SelectorPagos
                            form={formLiq}
                            auto={false}
                            objetivoDolares={liqObjetivoDolares}
                            objetivoBs={liqObjetivoBs}
                            pagadoDolares={liqDolares}
                            tasa={tasaBcvSegura}
                            sugerirMonto
                            titulo={saldoDev < 0 ? "Entregar con" : "Cobrar con"}
                            etiquetaTotal={saldoDev < 0 ? "Total a entregar" : "Total a cobrar"}
                            etiquetaPorPagar={saldoDev < 0 ? "Falta por entregar" : "Falta por cobrar"}
                          />
                          <p className="text-[11px] text-gray-500">
                            Sugerido: ${liqObjetivoDolares.toFixed(2)} · {fmtBs(liqObjetivoBs)} BS.
                            {formLiq.metodos.length === 1 ? " Si dejas el monto vacío se usa el sugerido." : ""}
                            {saldoDev < 0 ? " Si aplicas una comisión, escribe el monto final que entregas." : ""}
                          </p>
                          {pagosLiqPrev.length > 0 && (
                            <p className="text-[11px] font-bold text-gray-700">
                              {saldoDev < 0 ? "Entregarás" : "Cobrarás"}: ${liqDolares.toFixed(2)} · {fmtBs(liqBs)} BS equivalente
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                        Comisión de devolución (BS)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={comisionDevolucionBs}
                        onChange={(e) => {
                          setComisionDevolucionBs(e.target.value);
                          formLiq.resetMontos();
                        }}
                        disabled={!(saldoDev < -TOLERANCIA)}
                        placeholder="0.00"
                        className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 disabled:bg-gray-100 disabled:text-gray-400"
                      />
                      {saldoDev < -TOLERANCIA && (
                        <p className="text-[11px] text-amber-800 font-medium mt-1">
                          Reembolso bruto: {fmtBs(reembolsoBrutoBs)} BS · Comisión: {fmtBs(comisionDevBsNum)} BS · Restante a entregar: <strong>{fmtBs(restanteReembolsoBs)} BS</strong> (${restanteReembolsoDolares.toFixed(2)})
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Nota (opcional)</label>
                      <input
                        type="text"
                        value={comisionDevolucion}
                        onChange={(e) => setComisionDevolucion(e.target.value)}
                        placeholder="Ej: Pago móvil devuelto"
                        className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>
                </div>
              )}

              {errorDevolucion && itemsDevSel.length > 0 && (
                <p className="text-xs font-bold text-amber-700 text-right">{errorDevolucion}</p>
              )}

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                <button
                  type="button"
                  onClick={cerrarModalDevolucion}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <Button
                  onClick={procesarDevolucionOCambio}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm cursor-pointer"
                  disabled={!!errorDevolucion || guardandoDevolucionState}
                >
                  {guardandoDevolucionState ? "Procesando..." : "Confirmar Devolución"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDITAR VENTA */}
      {ventaEdit && calcEdit && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-blue-50 text-blue-700 rounded-xl">
                  <Edit className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900">Editar venta</h3>
                  <p className="text-xs text-gray-500">{new Date(ventaEdit.fecha).toLocaleString()} (ID: {ventaEdit.id.slice(0, 8)})</p>
                </div>
              </div>
              <button
                onClick={cerrarEditarVenta}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {ventaEdit.pendiente && (
              <p className="text-[11px] text-amber-700 font-bold">Esta venta tiene un pago pendiente de ${(ventaEdit.montoPendiente || 0).toFixed(2)} ({ventaEdit.cliente || "sin nombre"}).</p>
            )}

            {/* Productos de la venta */}
            <div className="space-y-2">
              <p className="text-xs font-bold text-gray-500 uppercase">Productos de la venta:</p>
              {editItems.length > 0 ? (
                <div className="space-y-2">
                  {editItems.map((item: any, idx: number) => (
                    <div key={idx} className="flex justify-between items-center gap-3 p-3 bg-gray-50 rounded-xl border border-gray-100">
                      <div>
                        <p className="font-bold text-gray-900 text-sm">{item.nombre}</p>
                        {item.codigo && <p className="text-[11px] font-mono font-bold text-gray-500">Código: {item.codigo}</p>}
                        <p className="text-xs text-gray-500">${item.pVenta} c/u ({fmtBs(item.pFinalBs)} BS)</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2 bg-white border border-gray-200 px-2 py-1 rounded-lg">
                          <button onClick={() => cambiarCantidadEdit(idx, -1)} disabled={item.qty <= 1} className="text-gray-500 font-bold px-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">-</button>
                          <span className="text-xs font-bold w-4 text-center">{item.qty}</span>
                          <button
                            onClick={() => cambiarCantidadEdit(idx, 1)}
                            disabled={(editQtyPorId[item.id] || 0) >= stockDisponibleEdit(item.id)}
                            className="text-gray-500 font-bold px-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            +
                          </button>
                        </div>
                        <span className="font-bold text-emerald-600 text-sm w-16 text-right">${(item.pVenta * item.qty).toFixed(2)}</span>
                        <button onClick={() => quitarItemEdit(idx)} className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition cursor-pointer" title="Quitar de la venta">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-red-600 font-bold py-3 text-center border border-dashed border-red-200 rounded-xl">
                  La venta no puede quedar sin productos. Agrega uno, o usa Devoluciones para devolverla completa.
                </p>
              )}
            </div>

            {/* Agregar / reemplazar productos */}
            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Agregar otro producto (para reemplazar uno, quita el anterior y agrega el nuevo)</label>
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                <input
                  type="text"
                  value={editBusqueda}
                  onChange={(e) => setEditBusqueda(e.target.value)}
                  placeholder="Escribe el nombre o código del repuesto..."
                  className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              {editBusqueda.trim() !== "" && (
                <div className="mt-2 bg-white border border-gray-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-gray-100">
                  {products
                    .filter((p) => p.nombre.toLowerCase().includes(editBusqueda.toLowerCase()) || p.codigo.toLowerCase().includes(editBusqueda.toLowerCase()))
                    .map((prod) => {
                      const calc = calcularPrecios(prod.pCompra);
                      const libre = stockDisponibleEdit(prod.id) - (editQtyPorId[prod.id] || 0);
                      return (
                        <div key={prod.id} className="p-3 flex justify-between items-center hover:bg-gray-50">
                          <div>
                            <p className="font-bold text-gray-900 text-sm">{prod.nombre}</p>
                            <p className="text-xs font-mono font-bold text-gray-600">Código: {prod.codigo}</p>
                            <p className="text-xs text-gray-500">Stock: {libre} | Venta: ${calc.pVenta} ({fmtBs(calc.pFinalBs)} BS)</p>
                          </div>
                          <Button
                            onClick={() => { agregarProductoEdit(prod); setEditBusqueda(""); }}
                            size="sm"
                            className="bg-blue-600 hover:bg-blue-700 text-white text-xs cursor-pointer"
                            disabled={libre <= 0}
                          >
                            {libre > 0 ? "Agregar" : "Agotado"}
                          </Button>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Total final editable */}
            <div className="p-4 bg-blue-50/50 rounded-2xl border border-blue-100 space-y-3">
              <div className="flex justify-between items-center gap-3 text-xs font-bold text-gray-600">
                <span>Total antes de editar:</span>
                <span>${ventaEdit.totalDolares.toFixed(2)} · {fmtBs(ventaEdit.totalBs)} BS</span>
              </div>
              <div className="flex justify-between items-center gap-3 text-xs font-bold text-gray-600">
                <span>Ya pagado por el cliente:</span>
                <span className="text-emerald-700">${calcEdit.pagadoPrevio.toFixed(2)} · {fmtBs(calcEdit.pagadoPrevio * tasaBcvSegura)} BS</span>
              </div>
              <div className="flex justify-between items-center gap-3 border-t border-blue-100 pt-3">
                <span className="text-sm font-bold text-gray-600">Nuevo total ($):</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editTotal ? editTotal.d : (editItems.length > 0 ? calcEdit.calcD.toFixed(2) : "")}
                  onChange={(e) => editarTotalEditDolares(e.target.value)}
                  disabled={editItems.length === 0}
                  placeholder={calcEdit.calcD.toFixed(2)}
                  className="w-40 px-3 py-1.5 rounded-lg border border-blue-200 text-xl font-black text-right text-blue-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                />
              </div>
              <div className="flex justify-between items-center gap-3">
                <span className="text-sm font-bold text-gray-600">Nuevo total (BS):</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={editTotal ? editTotal.bs : (editItems.length > 0 ? calcEdit.calcBs.toFixed(2) : "")}
                  onChange={(e) => editarTotalEditBs(e.target.value)}
                  disabled={editItems.length === 0}
                  placeholder={calcEdit.calcBs.toFixed(2)}
                  className="w-40 px-3 py-1.5 rounded-lg border border-blue-200 text-xl font-black text-right text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                />
              </div>
              {calcEdit.hayTotalEdit && (
                <div className="flex justify-between items-center gap-3 text-[11px] font-bold text-gray-600 bg-white rounded-lg border border-blue-100 px-3 py-2">
                  <span>Total calculado con los productos: ${calcEdit.calcD.toFixed(2)} · {fmtBs(calcEdit.calcBs)} BS</span>
                  <button type="button" onClick={() => setEditTotal(null)} className="text-red-600 hover:underline whitespace-nowrap cursor-pointer">
                    Restablecer
                  </button>
                </div>
              )}

              {/* Diferencia contra lo ya pagado */}
              {editItems.length > 0 && (
                <>
                  {saldoEd < -TOLERANCIA && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200">
                      <p className="text-[11px] font-black text-red-700 uppercase">Debes dar dinero al cliente</p>
                      <p className="text-xl font-black text-red-700">${Math.abs(saldoEd).toFixed(2)}</p>
                      <p className="text-xs font-bold text-red-600">{fmtBs(Math.abs(saldoEd) * tasaBcvSegura)} BS (tasa BCV)</p>
                    </div>
                  )}
                  {saldoEd > TOLERANCIA && !esPendienteEd && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                      <p className="text-[11px] font-black text-emerald-700 uppercase">El cliente debe pagarte la diferencia</p>
                      <p className="text-xl font-black text-emerald-700">${saldoEd.toFixed(2)}</p>
                      <p className="text-xs font-bold text-emerald-600">{fmtBs(saldoEd * tasaBcvSegura)} BS (tasa BCV)</p>
                    </div>
                  )}
                  {saldoEd > TOLERANCIA && esPendienteEd && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                      <p className="text-[11px] font-black text-amber-700 uppercase">La venta quedará con este saldo pendiente</p>
                      <p className="text-xl font-black text-amber-700">${saldoEd.toFixed(2)}</p>
                      <p className="text-xs font-bold text-amber-600">{fmtBs(saldoEd * tasaBcvSegura)} BS (tasa BCV)</p>
                    </div>
                  )}
                  {Math.abs(saldoEd) <= TOLERANCIA && (
                    <div className="p-3 rounded-xl bg-gray-100 border border-gray-200 text-xs font-bold text-gray-600">
                      {esPendienteEd && (ventaEdit.montoPendiente || 0) > TOLERANCIA
                        ? "La venta queda sin deuda pendiente. No hay dinero que mover."
                        : "Sin diferencia: no hay dinero que entregar ni cobrar."}
                    </div>
                  )}
                </>
              )}

              {liqAhoraEd && (
                <div className="space-y-3 pt-1">
                  <p className="text-xs font-bold text-gray-600 uppercase">
                    {saldoEd < 0 ? "¿Con qué le entregas el dinero?" : "¿Con qué paga la diferencia?"}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {METODOS_PAGO.map((metodo) => (
                      <button
                        key={metodo}
                        type="button"
                        onClick={() => { setEditMetodoLiq(metodo); setEditMontoLiq(""); setEditRefLiq(""); }}
                        className={cn(
                          "py-2 px-3 text-xs font-bold rounded-xl border transition text-center cursor-pointer",
                          editMetodoLiq === metodo ? "bg-blue-600 text-white border-blue-600 shadow-sm" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                        )}
                      >
                        {metodo}
                      </button>
                    ))}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                      Monto a {saldoEd < 0 ? "entregar" : "cobrar"} {editMetodoLiq === "Divisas" ? "($)" : "(BS)"}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={editMontoLiq}
                      onChange={(e) => setEditMontoLiq(e.target.value)}
                      placeholder={liqAutoEd.toFixed(2)}
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <p className="text-[11px] text-gray-500 mt-1">
                      Sugerido: {editMetodoLiq === "Divisas" ? `$${liqAutoEd.toFixed(2)}` : `${fmtBs(liqAutoEd)} BS`}.
                    </p>
                  </div>
                  {necesitaReferencia(editMetodoLiq) && (
                    <input
                      type="text"
                      maxLength={4}
                      value={editRefLiq}
                      onChange={(e) => setEditRefLiq(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      placeholder="Referencia: últimos 4 dígitos (Ej: 4829)"
                      className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  )}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                Concepto <span className="normal-case font-medium text-gray-400">(opcional: información extra de la venta)</span>
              </label>
              <textarea
                value={editConcepto}
                onChange={(e) => setEditConcepto(e.target.value)}
                rows={2}
                placeholder="Ej: Para la moto Bera azul, garantía de 15 días..."
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
              />
            </div>

            {errorEdicion && (
              <p className="text-xs font-bold text-amber-700 text-right">{errorEdicion}</p>
            )}

            <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
              <button
                type="button"
                onClick={cerrarEditarVenta}
                className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
              >
                Cancelar
              </button>
              <Button
                onClick={guardarEdicionVenta}
                disabled={!!errorEdicion || guardandoEdicion}
                className="bg-blue-600 hover:bg-blue-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm cursor-pointer"
              >
                {guardandoEdicion ? "Guardando..." : "Guardar cambios"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Stock Bajo */}
      {modalStockBajoOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-amber-50 text-amber-600 rounded-xl">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-gray-900">Productos con Stock Bajo</h3>
                  <p className="text-xs text-gray-500">Unidades disponibles menores o iguales a 5</p>
                </div>
              </div>
              <button 
                onClick={() => setModalStockBajoOpen(false)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              {productosStockBajo.length > 0 ? (
                productosStockBajo.map((prod: any) => (
                  <div key={prod.id} className="flex justify-between items-center p-4 bg-gray-50 rounded-2xl border border-gray-200">
                    <div>
                      <p className="font-mono text-xs font-bold text-gray-500">{prod.codigo}</p>
                      <p className="font-bold text-gray-900 text-sm mt-0.5">{prod.nombre}</p>
                    </div>
                    <span className="px-3 py-1.5 bg-amber-100 text-amber-800 rounded-xl text-xs font-black">
                      {prod.cantidad} un.
                    </span>
                  </div>
                ))
              ) : (
                <div className="py-12 text-center text-gray-500 border border-dashed border-gray-200 rounded-2xl">
                  ¡Excelente! No hay productos con stock bajo en este momento.
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end">
              <Button 
                onClick={() => setModalStockBajoOpen(false)}
                className="bg-gray-900 hover:bg-gray-800 text-white font-bold px-6 py-2.5 rounded-xl cursor-pointer"
              >
                Cerrar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Nueva Venta */}
      {modalVentaOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-gray-100 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-black text-gray-900">Registrar Nueva Venta</h3>
              <button
                onClick={cerrarModalVenta}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-6">
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Buscar producto en inventario</label>
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-3.5" />
                  <input 
                    type="text" 
                    value={busquedaProducto}
                    onChange={(e) => setBusquedaProducto(e.target.value)}
                    placeholder="Escribe el nombre o código del repuesto..."
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {busquedaProducto.trim() !== "" && (
                  <div className="mt-2 bg-white border border-gray-200 rounded-xl shadow-lg max-h-48 overflow-y-auto divide-y divide-gray-100">
                    {products.filter(p => p.nombre.toLowerCase().includes(busquedaProducto.toLowerCase()) || p.codigo.toLowerCase().includes(busquedaProducto.toLowerCase())).map(prod => {
                      const calc = calcularPrecios(prod.pCompra);
                      return (
                        <div key={prod.id} className="p-3 flex justify-between items-center hover:bg-gray-50">
                          <div>
                            <p className="font-bold text-gray-900 text-sm">{prod.nombre}</p>
                            <p className="text-xs font-mono font-bold text-gray-600">Código: {prod.codigo}</p>
                            <p className="text-xs text-gray-500">Stock: {prod.cantidad} | Venta: ${calc.pVenta} ({fmtBs(calc.pFinalBs)} BS)</p>
                          </div>
                          <Button 
                            onClick={() => { agregarAlCarrito(prod); setBusquedaProducto(""); }}
                            size="sm"
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs cursor-pointer"
                            disabled={prod.cantidad <= 0}
                          >
                            {prod.cantidad > 0 ? "Agregar" : "Agotado"}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-bold text-gray-500 uppercase">Productos en la venta:</p>
                {carrito.length > 0 ? (
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {carrito.map(item => (
                      <div key={item.id} className="flex justify-between items-center p-3 bg-gray-50 rounded-xl border border-gray-100">
                        <div>
                          <p className="font-bold text-gray-900 text-sm">{item.nombre}</p>
                          <p className="text-[11px] font-mono font-bold text-gray-500">Código: {item.codigo}</p>
                          <p className="text-xs text-gray-500">${item.pVenta} c/u ({fmtBs(item.pFinalBs)} BS)</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="flex items-center gap-2 bg-white border border-gray-200 px-2 py-1 rounded-lg">
                            <button onClick={() => cambiarCantidadCarrito(item.id, -1)} className="text-gray-500 font-bold px-1 cursor-pointer">-</button>
                            <span className="text-xs font-bold w-4 text-center">{item.qty}</span>
                            <button onClick={() => cambiarCantidadCarrito(item.id, 1)} className="text-gray-500 font-bold px-1 cursor-pointer">+</button>
                          </div>
                          <span className="font-bold text-emerald-600 text-sm w-16 text-right">${(item.pVenta * item.qty).toFixed(2)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-gray-400 py-4 text-center border border-dashed border-gray-200 rounded-xl">Ningún producto seleccionado todavía.</p>
                )}
              </div>

              <div className="p-4 bg-emerald-50/50 rounded-2xl border border-emerald-100 space-y-4">
                <div className="flex justify-between items-center gap-3">
                  <span className="text-sm font-bold text-gray-600">Total Venta ($):</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={totalEditado ? totalEditado.d : (carrito.length > 0 ? totalCarritoDolares.toFixed(2) : "")}
                    onChange={(e) => editarTotalDolares(e.target.value)}
                    disabled={carrito.length === 0}
                    placeholder={totalCarritoDolares.toFixed(2)}
                    className="w-40 px-3 py-1.5 rounded-lg border border-emerald-200 text-xl font-black text-right text-emerald-700 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
                  />
                </div>
                <div className="flex justify-between items-center gap-3 border-t border-emerald-100/60 pt-2">
                  <span className="text-sm font-bold text-gray-600">Total Venta (BS):</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={totalEditado ? totalEditado.bs : (carrito.length > 0 ? totalCarritoBs.toFixed(2) : "")}
                    onChange={(e) => editarTotalBs(e.target.value)}
                    disabled={carrito.length === 0}
                    placeholder={totalCarritoBs.toFixed(2)}
                    className="w-40 px-3 py-1.5 rounded-lg border border-emerald-200 text-xl font-black text-right text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 disabled:opacity-50"
                  />
                </div>
                {hayTotalEditado && (
                  <div className="flex justify-between items-center gap-3 text-[11px] font-bold text-gray-600 bg-white rounded-lg border border-emerald-100 px-3 py-2">
                    <span>
                      Precio original: ${totalCarritoDolares.toFixed(2)} · {fmtBs(totalCarritoBs)} BS
                      {" · "}
                      <span className={rebajaDolares >= 0 ? "text-emerald-700" : "text-amber-700"}>
                        {rebajaDolares >= 0 ? "Rebaja" : "Aumento"}: ${Math.abs(rebajaDolares).toFixed(2)} · {fmtBs(Math.abs(rebajaBs))} BS
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setTotalEditado(null)}
                      className="text-red-600 hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Restablecer
                    </button>
                  </div>
                )}

                {/* Opciones especiales */}
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-100/60">
                  <button
                    type="button"
                    disabled={!vueltoDisponible}
                    onClick={() => { setDarVuelto(!darVuelto); setMontoRecibido(""); }}
                    title={!vueltoDisponible ? "Selecciona el método Divisas o Efectivo (y que no sea pago pendiente) para dar vuelto" : ""}
                    className={cn(
                      "py-2 px-3 text-xs font-bold rounded-xl border transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                      vueltoActivo ? "bg-blue-600 text-white border-blue-600 shadow-sm" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                    )}
                  >
                    <Coins className="w-4 h-4" /> Dar vuelto
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEsPagoPendiente(!esPagoPendiente); setDarVuelto(false); }}
                    className={cn(
                      "py-2 px-3 text-xs font-bold rounded-xl border transition flex items-center justify-center gap-2 cursor-pointer",
                      esPagoPendiente ? "bg-amber-600 text-white border-amber-600 shadow-sm" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                    )}
                  >
                    <AlertTriangle className="w-4 h-4" /> Pago pendiente
                  </button>
                </div>

                {esPagoPendiente && (
                  <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                    <label className="block text-xs font-bold text-amber-800 uppercase">Nombre del cliente</label>
                    <input
                      type="text"
                      value={clienteNombre}
                      onChange={(e) => setClienteNombre(e.target.value)}
                      placeholder="Ej: Juan Pérez"
                      className="w-full px-4 py-2.5 rounded-xl border border-amber-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <p className="text-[11px] text-amber-800">
                      Anota abajo lo que el cliente paga ahora (puede ser 0). El resto quedará pendiente.
                    </p>
                    <div className="flex justify-between gap-3 text-xs font-bold text-amber-900">
                      <span>Paga ahora: ${pagadoVentaDolares.toFixed(2)} ({fmtBs(pagadoVentaDolares * tasaBcv)} BS)</span>
                      <span className="text-right">Quedará pendiente: ${pendienteVentaDolares.toFixed(2)} ({fmtBs(pendienteVentaDolares * tasaBcv)} BS)</span>
                    </div>
                  </div>
                )}

                <SelectorPagos
                  form={pagoVenta}
                  auto={autoCompleto}
                  objetivoDolares={totalVentaDolares}
                  objetivoBs={totalVentaBs}
                  pagadoDolares={pagadoVentaDolares}
                  tasa={tasaBcvSegura}
                  ocultarMetodo={vueltoActivo ? metodoVueltoSel : null}
                  permitirSegundoPagoMovil={true}
                />

                {vueltoActivo && (
                  <div className="p-3 bg-blue-50 rounded-xl border border-blue-200 space-y-3">
                    {metodosVuelto.length > 1 && (
                      <div className="space-y-1">
                        <label className="block text-xs font-bold text-blue-800 uppercase">Dar el vuelto sobre:</label>
                        <div className="grid grid-cols-2 gap-2">
                          {metodosVuelto.map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => { setMetodoVuelto(m); setMontoRecibido(""); }}
                              className={cn(
                                "py-1.5 px-3 text-xs font-bold rounded-lg border transition cursor-pointer",
                                metodoVueltoSel === m ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-blue-200 hover:bg-blue-50"
                              )}
                            >
                              {m === "Divisas" ? "Divisas ($)" : "Efectivo (BS)"}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className="flex justify-between items-center text-xs font-bold text-blue-900">
                      <span>A cubrir con {metodoVueltoSel === "Divisas" ? "divisa" : "efectivo"}:</span>
                      <span>
                        {metodoVueltoSel === "Divisas"
                          ? `$${restanteDolares.toFixed(2)}`
                          : `${fmtBs(restanteBsVuelto)} BS`}
                      </span>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-blue-800 uppercase mb-1">
                        {metodoVueltoSel === "Divisas" ? "Monto recibido en divisa ($)" : "Monto recibido en efectivo (BS)"}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={montoRecibido}
                        onChange={(e) => setMontoRecibido(e.target.value)}
                        placeholder={metodoVueltoSel === "Divisas" ? "Ej: 100" : "Ej: 5000"}
                        className="w-full px-4 py-2.5 rounded-xl border border-blue-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-bold text-blue-800 uppercase">Cómo das el vuelto:</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setVueltoMixto(false)}
                          className={cn(
                            "py-1.5 px-3 text-xs font-bold rounded-lg border transition cursor-pointer",
                            !vueltoMixto ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-blue-200 hover:bg-blue-50"
                          )}
                        >
                          Una sola moneda
                        </button>
                        <button
                          type="button"
                          onClick={() => { setVueltoMixto(true); setVueltoMixtoD(""); setVueltoMixtoBs(""); }}
                          className={cn(
                            "py-1.5 px-3 text-xs font-bold rounded-lg border transition cursor-pointer",
                            vueltoMixto ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-blue-200 hover:bg-blue-50"
                          )}
                        >
                          Vuelto mixto ($ + BS)
                        </button>
                      </div>
                    </div>

                    {vueltoMixto && recibidoNum > 0 && recibidoDolares >= restanteDolares - TOLERANCIA && (
                      <div className="bg-white rounded-xl border border-blue-100 p-3 space-y-3">
                        <div className="flex justify-between items-center gap-3">
                          <span className="text-xs font-bold text-gray-600">Vuelto total a dar:</span>
                          <span className="text-right">
                            <span className="block text-lg font-black text-blue-700">${vueltoRequeridoDolares.toFixed(2)}</span>
                            <span className="block text-[11px] font-bold text-gray-500">{fmtBs(vueltoRequeridoDolares * tasaBcvSegura)} BS (tasa BCV)</span>
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-blue-800 uppercase mb-1">Vuelto en divisa ($)</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={vueltoMixtoD}
                              onChange={(e) => setVueltoMixtoD(e.target.value)}
                              placeholder="Ej: 5"
                              className="w-full px-3 py-2 rounded-lg border border-blue-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-blue-800 uppercase mb-1">Vuelto en efectivo (BS)</label>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={vueltoMixtoBs}
                              onChange={(e) => setVueltoMixtoBs(e.target.value)}
                              placeholder="Ej: 850"
                              className="w-full px-3 py-2 rounded-lg border border-blue-200 text-sm font-bold bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                            />
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => setVueltoMixtoBs(Math.max(0, (vueltoRequeridoDolares - mixDivisaNum) * tasaBcvSegura).toFixed(2))}
                            className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer"
                          >
                            Completar el resto en BS
                          </button>
                          <button
                            type="button"
                            onClick={() => setVueltoMixtoD(Math.max(0, vueltoRequeridoDolares - mixBsNum / tasaBcvSegura).toFixed(2))}
                            className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 cursor-pointer"
                          >
                            Completar el resto en $
                          </button>
                        </div>
                        <div
                          className={cn(
                            "rounded-lg px-3 py-2 text-xs font-bold",
                            Math.abs(vueltoMixtoRestanteDolares) <= TOLERANCIA ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-800"
                          )}
                        >
                          {Math.abs(vueltoMixtoRestanteDolares) <= TOLERANCIA
                            ? "Vuelto completo ✓"
                            : vueltoMixtoRestanteDolares > 0
                              ? `Falta dar: ${fmtDolaresYBs(vueltoMixtoRestanteDolares)} (puedes confirmar igual)`
                              : `Te estás pasando por: ${fmtDolaresYBs(-vueltoMixtoRestanteDolares)} (puedes confirmar igual)`}
                        </div>
                        <p className="text-[11px] text-gray-500">
                          Los BS se convierten a $ con la tasa BCV ({fmtBs(tasaBcv)}). El vuelto en BS sale de la caja de efectivo.
                        </p>
                      </div>
                    )}

                    {!vueltoMixto && recibidoNum > 0 && recibidoDolares >= restanteDolares - TOLERANCIA && (
                      <div className="bg-white rounded-xl border border-blue-100 p-3 space-y-1.5">
                        {metodoVueltoSel === "Divisas" ? (
                          <>
                            <div className="flex justify-between items-center">
                              <span className="text-xs font-bold text-gray-600">Vuelto a dar ($):</span>
                              <span className="text-lg font-black text-blue-700">${vueltoDolares.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-gray-600">En BS (tasa BCV {fmtBs(tasaBcv)}):</span>
                              <span className="font-black text-gray-900">{fmtBs(vueltoBsBcv)} BS</span>
                            </div>
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-gray-600">En BS (tasa DIVISA {fmtBs(tasaDivisa)}):</span>
                              <span className="font-black text-gray-900">{fmtBs(vueltoBsDivisa)} BS</span>
                            </div>
                            {tasaDivisa <= 0 && (
                              <p className="text-[11px] text-amber-700 font-bold">Configura la Tasa DIVISA en el encabezado para ver este monto.</p>
                            )}
                          </>
                        ) : (
                          <>
                            <div className="flex justify-between items-center">
                              <span className="text-xs font-bold text-gray-600">Vuelto a dar (BS):</span>
                              <span className="text-lg font-black text-blue-700">{fmtBs(vueltoMetodo)} BS</span>
                            </div>
                            <div className="flex justify-between items-center text-xs">
                              <span className="text-gray-600">Equivale a $ (tasa BCV {fmtBs(tasaBcv)}):</span>
                              <span className="font-black text-gray-900">${vueltoDolares.toFixed(2)}</span>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">
                  Concepto <span className="normal-case font-medium text-gray-400">(opcional: información extra de la venta)</span>
                </label>
                <textarea
                  value={conceptoVenta}
                  onChange={(e) => setConceptoVenta(e.target.value)}
                  rows={2}
                  placeholder="Ej: Para la moto Bera azul, garantía de 15 días, cliente pasa el viernes..."
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-medium bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-y"
                />
              </div>

              {errorVenta && carrito.length > 0 && (
                <p className="text-xs font-bold text-amber-700 text-right">{errorVenta}</p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={cerrarModalVenta}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <Button
                  onClick={confirmarVenta}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl shadow-sm cursor-pointer"
                  disabled={!!errorVenta || guardandoVenta}
                >
                  {guardandoVenta ? "Guardando..." : "Confirmar y Guardar Venta"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Nuevo/Editar Producto */}
      {modalProductoOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-gray-100">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-black text-gray-900">
                {editandoId ? "Editar Producto" : "Nuevo Producto en Inventario"}
              </h3>
              <button 
                type="button"
                onClick={() => setModalProductoOpen(false)}
                className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={guardarProducto} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Código</label>
                <input 
                  type="text" 
                  value={formCodigo}
                  onChange={(e) => setFormCodigo(e.target.value)}
                  placeholder="Ej: MP-003"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Nombre del Producto</label>
                <input 
                  type="text" 
                  value={formNombre}
                  onChange={(e) => setFormNombre(e.target.value)}
                  placeholder="Ej: Pastillas de freno trasera"
                  className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Cantidad</label>
                  <input 
                    type="number" 
                    value={formCantidad}
                    onChange={(e) => setFormCantidad(e.target.value)}
                    placeholder="10"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-500 uppercase mb-1">Precio Compra ($)</label>
                  <input 
                    type="number" 
                    step="0.01"
                    value={formPCompra}
                    onChange={(e) => setFormPCompra(e.target.value)}
                    placeholder="5.00"
                    className="w-full px-4 py-2.5 rounded-xl border border-gray-200 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
              </div>

              {formPCompra && !isNaN(parseFloat(formPCompra)) && (
                <div className="p-4 bg-gray-50 rounded-2xl border border-gray-200 space-y-2 mt-4">
                  <p className="text-xs font-bold text-gray-500 uppercase">Cálculos automáticos en vivo:</p>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Precio Venta ($):</span>
                    <span className="font-bold text-emerald-600">${calcularPrecios(parseFloat(formPCompra)).pVenta.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span className="text-gray-600">Precio Final (BS):</span>
                    <span className="font-black text-gray-900">{fmtBs(calcularPrecios(parseFloat(formPCompra)).pFinalBs)} BS</span>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setModalProductoOpen(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-100 transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoProductoState}
                  className="px-6 py-2.5 rounded-xl text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white transition shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {guardandoProductoState ? "Guardando..." : (editandoId ? "Actualizar Producto" : "Guardar Producto")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
