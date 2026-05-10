import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import axios from "axios";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import croppImg from "@/assets/stores/CROPP.jpg";
import mohitoImg from "@/assets/stores/MOHITO.jpg";
import sinsayImg from "@/assets/stores/SINSAY.jpg";
import reservedImg from "@/assets/stores/RESERVED.jpg";
import houseImg from "@/assets/stores/HOUSE.jpg";
import {
  ScanLine,
  Smartphone,
  CreditCard,
  Printer,
  Wrench,
  QrCode,
  Archive,
} from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

/** Единая высота и выравнивание кнопок в шапках страниц */
const hdrBtn = "h-10 min-h-10 px-4 text-sm";

const savedToken = localStorage.getItem("token");
if (savedToken) {
  axios.defaults.headers.common.Authorization = `Bearer ${savedToken}`;
}

const STATUS_OPTIONS = [
  { value: "new", label: "Новая" },
  { value: "in_progress", label: "В работе" },
  { value: "resolved", label: "Решена" },
  { value: "closed", label: "Закрыта" },
];

function getStatusLabel(status) {
  const match = STATUS_OPTIONS.find((item) => item.value === status);
  return match ? match.label : status || "—";
}

function getStatusBadgeClass(status) {
  switch (status) {
    case "new":
      return "bg-blue-100 text-blue-800 border-blue-200";
    case "in_progress":
      return "bg-amber-100 text-amber-800 border-amber-200";
    case "resolved":
      return "bg-emerald-100 text-emerald-800 border-emerald-200";
    case "closed":
      return "bg-slate-200 text-slate-700 border-slate-300";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function getPriorityLabel(priority) {
  switch (priority) {
    case "high":
      return "Высокий";
    case "medium":
      return "Средний";
    case "low":
      return "Низкий";
    default:
      return priority || "—";
  }
}

function getPriorityBadgeClass(priority) {
  switch (priority) {
    case "high":
      return "bg-rose-100 text-rose-800 border-rose-200";
    case "medium":
      return "bg-orange-100 text-orange-800 border-orange-200";
    case "low":
      return "bg-sky-100 text-sky-800 border-sky-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

function formatDateTime(value) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function isSlaBreached(request) {
  if (!request || request.status !== "new" || !request.created_at) return false;
  const createdAt = new Date(request.created_at);
  if (Number.isNaN(createdAt.getTime())) return false;
  const ageMs = Date.now() - createdAt.getTime();
  return ageMs > 2 * 60 * 60 * 1000;
}

function RequireAuth({ children }) {
  const token = localStorage.getItem("token");
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

const StoreNotificationsContext = createContext(null);

/** Уведомления магазина и поддержки: одна загрузка на кабинет и бейджи. */
function StoreNotificationsProvider({ children }) {
  const [items, setItems] = useState([]);
  const location = useLocation();

  const reload = useCallback(async () => {
    const role = localStorage.getItem("role");
    if (role !== "store" && role !== "support") {
      setItems([]);
      return;
    }
    try {
      const res = await axios.get(`${API_URL}/notifications`);
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch (e) {
      console.error(e);
      setItems([]);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload, location.pathname]);

  useEffect(() => {
    const role = localStorage.getItem("role");
    if (role !== "store" && role !== "support") return undefined;
    const t = setInterval(reload, 45000);
    return () => clearInterval(t);
  }, [reload, location.pathname]);

  const unreadCount = items.filter((n) => !n.is_read).length;
  const value = useMemo(
    () => ({ items, unreadCount, reload }),
    [items, unreadCount, reload]
  );

  return (
    <StoreNotificationsContext.Provider value={value}>
      {children}
    </StoreNotificationsContext.Provider>
  );
}

function useStoreNotifications() {
  const ctx = useContext(StoreNotificationsContext);
  if (!ctx) {
    throw new Error("useStoreNotifications: нет StoreNotificationsProvider");
  }
  return ctx;
}

/** Кнопка в кабинет с бейджем непрочитанных уведомлений (магазин / поддержка). */
function CabinetLinkWithUnreadBadge({
  variant = "outline",
  size = "lg",
  className,
}) {
  const { unreadCount } = useStoreNotifications();
  const role = localStorage.getItem("role") || "store";

  if (role === "support") {
    const labelSupport =
      unreadCount > 0
        ? `Панель поддержки, непросмотренных событий: ${unreadCount}`
        : "Панель поддержки";
    return (
      <span className="relative inline-flex">
        <Button asChild variant={variant} size={size} className={className}>
          <Link to="/cabinet" aria-label={labelSupport}>
            Поддержка
          </Link>
        </Button>
        {unreadCount > 0 ? (
          <span
            className="pointer-events-none absolute -right-1 -top-1 flex min-h-[1.25rem] min-w-[1.25rem] items-center justify-center rounded-full border-2 border-black bg-white px-1 tabular-nums text-[10px] font-bold leading-none text-black shadow-sm"
            aria-hidden
          >
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
      </span>
    );
  }

  if (role !== "store") {
    return (
      <Button asChild variant={variant} size={size} className={className}>
        <Link to="/cabinet">Личный кабинет</Link>
      </Button>
    );
  }

  return (
    <span className="relative inline-flex">
      <Button asChild variant={variant} size={size} className={className}>
        <Link
          to="/cabinet"
          aria-label={
            unreadCount > 0
              ? `Личный кабинет, непрочитанных ответов поддержки: ${unreadCount}`
              : "Личный кабинет"
          }
        >
          Личный кабинет
        </Link>
      </Button>
      {unreadCount > 0 ? (
        <span
          className="pointer-events-none absolute -right-1 -top-1 flex min-h-[1.25rem] min-w-[1.25rem] items-center justify-center rounded-full border-2 border-black bg-white px-1 tabular-nums text-[10px] font-bold leading-none text-black shadow-sm"
          aria-hidden
        >
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      ) : null}
    </span>
  );
}

function LoginPage() {
  const [storeName, setStoreName] = useState("LPP Karaganda");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const [stores, setStores] = useState([]);
  const [storesLoading, setStoresLoading] = useState(false);

  const handleLogin = async (event) => {
    event.preventDefault();
    try {
      setLoading(true);

      const res = await axios.post(`${API_URL}/auth/login`, {
        storeName,
        password,
      });
      const user = res.data.user || {
        role: "store",
        name: res.data.store?.name || storeName,
        storeId: res.data.store?.id || null,
      };
      
      localStorage.setItem("token", res.data.token);
      localStorage.setItem("role", user.role);
      localStorage.setItem("userName", user.name);
      localStorage.setItem("storeId", user.storeId ? String(user.storeId) : "");
      axios.defaults.headers.common.Authorization = `Bearer ${res.data.token}`;
      
      navigate(user.role === "support" ? "/cabinet" : "/categories", { replace: true });
    } catch (error) {
      alert("Неверный магазин или пароль");
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const loadStores = async () => {
      try {
        setStoresLoading(true);
        const res = await axios.get(`${API_URL}/stores`);
        setStores(res.data);
  
        if (res.data.length > 0) {
          setStoreName(res.data[0].name);
        }
      } catch (error) {
        console.error("Не удалось загрузить список магазинов", error);
      } finally {
        setStoresLoading(false);
      }
    };
  
    loadStores();
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-xl rounded-lg border bg-white p-6 shadow-sm">
        <h1 className="mb-2 text-2xl font-semibold">Авторизация</h1>
        <p className="mb-4 text-sm text-slate-500">Вход по магазину и паролю</p>

        <form onSubmit={handleLogin} className="grid gap-3">
          <div className="grid gap-1">
            <label className="text-sm font-medium">Магазин</label>
            <input
              list="stores-list"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="h-10 rounded-md border px-3"
              placeholder="Выберите магазин или введите support"
              required
            />
            <datalist id="stores-list">
              {stores.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
              <option value="support" />
            </datalist>
          </div>

          <div className="grid gap-1">
            <label className="text-sm font-medium">Пароль</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-10 rounded-md border px-3"
              placeholder="Введите пароль"
              required
            />
          </div>

          <Button type="submit" disabled={loading}>
            {loading ? "Вход..." : storesLoading ? "Загрузка магазинов..." : "Войти"}
          </Button>
        </form>
      </div>
    </main>
  );
}

function CategoriesPage() {
  const navigate = useNavigate();
  const role = localStorage.getItem("role") || "store";
  if (role === "support") {
    return <Navigate to="/cabinet" replace />;
  }
  const stores = [
    { name: "CROPP", image: croppImg },
    { name: "MOHITO", image: mohitoImg },
    { name: "SINSAY", image: sinsayImg },
    { name: "RESERVED", image: reservedImg },
    { name: "HOUSE", image: houseImg },
  ];

  const [isFading, setIsFading] = useState(false);

  const [activeStore, setActiveStore] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => {
      setIsFading(true);
      setTimeout(() => {
        setActiveStore((prev) => (prev + 1) % stores.length);
        setIsFading(false);
      }, 320);
    }, 5000);

    return () => clearInterval(timer);
  }, [stores.length]);
  const categories = [
    { label: "Сканер", icon: ScanLine },
    { label: "Датчер", icon: QrCode },
    { label: "Касса/POS", icon: CreditCard },
    { label: "Смартфоны", icon: Smartphone },
    { label: "Принтеры ценников", icon: Printer },
    { label: "Другое", icon: Wrench },
  ];

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("userName");
    localStorage.removeItem("storeId");
    delete axios.defaults.headers.common.Authorization;
    navigate("/login", { replace: true });
  };

  return (
    <main className="min-h-screen bg-slate-100 p-4 md:p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <section
          className={`relative overflow-hidden rounded-2xl border shadow-sm transition-opacity duration-500 ${
            isFading ? "opacity-20" : "opacity-100"
          }`}
          style={{
            backgroundImage: `url(${stores[activeStore].image})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            minHeight: "300px",
          }}
        >
          <div className="absolute inset-0 bg-black/45" />
          <div className="relative z-10 flex min-h-[300px] flex-col justify-between p-5 md:p-8 text-white">
            <div className="flex w-full items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-widest text-white/80">
                  IT Service Desk 
                </p>
                <h1 className="mt-1 text-xl font-semibold md:text-2xl">
                  {stores[activeStore].name}
                </h1>
              </div>

              <div className="flex flex-col items-end gap-2 text-right">
                <CabinetLinkWithUnreadBadge
                  variant="outline"
                  size="lg"
                  className={cn(
                    hdrBtn,
                    "justify-center whitespace-nowrap border-white/70 bg-white/95 text-slate-900 shadow-sm hover:bg-white"
                  )}
                />
                <Button
                  type="button"
                  onClick={handleLogout}
                  variant="destructive"
                  size="lg"
                  className={cn(hdrBtn, "justify-center whitespace-nowrap")}
                >
                  Выход
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="rounded bg-black/40 px-3 py-1 text-sm">Hardware Shops</span>
              <span className="rounded bg-black/40 px-3 py-1 text-sm">Software Shops</span>
              <span className="rounded bg-black/40 px-3 py-1 text-sm">Privileges Shops</span>
            </div>
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-semibold text-slate-800">Выберите категорию заявки</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {categories.map((item) => {
            const Icon = item.icon;
            return (
            <Link
            key={item.label}
            to={`/requests/new?category=${encodeURIComponent(item.label)}`}
            className="flex min-h-[120px] flex-col items-center justify-center gap-2 rounded-xl border bg-white p-4 text-center text-sm font-medium shadow-sm transition hover:-translate-y-0.5 hover:bg-slate-50"
            >
              <Icon className="h-6 w-6 text-slate-600" />
              <span>{item.label}</span>
    </Link>
  );
})}
          </div>
        </section>
      </div>
    </main>
  );
}

function NewRequestPage() {
  const navigate = useNavigate();
  const role = localStorage.getItem("role") || "store";
  if (role === "support") {
    return <Navigate to="/cabinet" replace />;
  }
  const [searchParams] = useSearchParams();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState("medium");
  const [submitting, setSubmitting] = useState(false);
  const [attachments, setAttachments] = useState([]);

  const category = searchParams.get("category") || "Другое";

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("userName");
    localStorage.removeItem("storeId");
    delete axios.defaults.headers.common.Authorization;
    navigate("/login", { replace: true });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    try {
      setSubmitting(true);
      const storeId = Number(localStorage.getItem("storeId") || "1");

      const res = await axios.post(`${API_URL}/requests`, {
        storeId,
        title: title.trim(),
        description: description.trim(),
        category,
        priority,
      });

      const newId = res.data.id;
      if (attachments.length > 0) {
        const formData = new FormData();
        attachments.forEach((file) => formData.append("files", file));
        await axios.post(`${API_URL}/requests/${newId}/attachments`, formData);
      }

      navigate(`/request-sent/${newId}`, { replace: true });
    } catch (error) {
      const msg =
        error?.response?.data?.message ||
        error?.response?.data?.error ||
        error?.message ||
        "";
      alert(msg ? `Не удалось создать заявку: ${msg}` : "Не удалось создать заявку");
      console.error(error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-xl rounded-lg border bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="lg" className={hdrBtn}>
            <Link to="/categories">Главная</Link>
          </Button>
          <CabinetLinkWithUnreadBadge variant="outline" size="lg" className={hdrBtn} />
          <Button type="button" variant="destructive" size="lg" className={hdrBtn} onClick={handleLogout}>
            Выйти
          </Button>
        </div>
        <h1 className="mb-2 text-2xl font-semibold">Создание заявки</h1>
        <p className="mb-4 text-sm text-slate-500">Категория: {category}</p>

        <form onSubmit={handleSubmit} className="grid gap-3">
          <div className="grid gap-1">
            <label className="text-sm font-medium">Тема</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-10 rounded-md border px-3"
              placeholder="Например: Не работает устройство"
              required
            />
          </div>

          <div className="grid gap-1">
            <label className="text-sm font-medium">Описание</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="min-h-24 rounded-md border px-3 py-2"
              placeholder="Опиши проблему подробнее"
              required
            />
          </div>

          <div className="grid gap-1">
            <label className="text-sm font-medium">Приоритет</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="h-10 rounded-md border px-3"
            >
              <option value="high">Высокий</option>
              <option value="medium">Средний</option>
              <option value="low">Низкий</option>
            </select>
          </div>

          <div className="grid gap-2">
            <span className="text-sm font-medium">Вложения</span>
            <input
              id="new-request-files"
              type="file"
              multiple
              accept="image/*,.pdf,application/pdf"
              className="sr-only"
              onChange={(e) => setAttachments(Array.from(e.target.files || []))}
            />
            <label
              htmlFor="new-request-files"
              className="group flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/90 px-4 py-5 text-center text-sm text-slate-600 shadow-sm transition-all hover:border-blue-400 hover:bg-blue-50/90 hover:text-slate-900 hover:shadow-md hover:ring-2 hover:ring-blue-100 active:scale-[0.99]"
            >
              <span className="font-medium text-slate-800 group-hover:text-blue-900">
                Добавить файлы
              </span>
              <span className="text-xs text-slate-500 group-hover:text-slate-600">
                Фото или PDF · до 5 файлов
              </span>
            </label>
            {attachments.length > 0 && (
              <ul className="space-y-0.5 text-xs text-slate-600">
                {attachments.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="truncate">
                    {f.name}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <Button type="submit" disabled={submitting}>
            {submitting ? "Отправка..." : "Отправить заявку"}
          </Button>
        </form>
      </div>
    </main>
  );
}

function RequestSentPage() {
  const navigate = useNavigate();
  const role = localStorage.getItem("role") || "store";
  if (role === "support") {
    return <Navigate to="/cabinet" replace />;
  }

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("userName");
    localStorage.removeItem("storeId");
    delete axios.defaults.headers.common.Authorization;
    navigate("/login", { replace: true });
  };

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-xl rounded-lg border bg-white p-6 shadow-sm">
        <h1 className="mb-2 text-2xl font-semibold">Заявка отправлена</h1>
        <p className="mb-4 text-sm text-slate-600">
          Статус обращения можно отследить в личном кабинете.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="lg" className={hdrBtn}>
            <Link to="/categories">На главную</Link>
          </Button>
          <CabinetLinkWithUnreadBadge variant="outline" size="lg" className={hdrBtn} />
          <Button asChild variant="outline" size="lg" className={hdrBtn}>
            <Link to="/requests/new">Создать ещё заявку</Link>
          </Button>
          <Button type="button" variant="destructive" size="lg" className={hdrBtn} onClick={handleLogout}>
            Выйти
          </Button>
        </div>
      </div>
    </main>
  );
}

function CabinetPage() {
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [requestDetails, setRequestDetails] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const role = localStorage.getItem("role") || "store";
  const [newComment, setNewComment] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [statusDraft, setStatusDraft] = useState("new");
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [sendingFeedback, setSendingFeedback] = useState(false);
  const [closingRequest, setClosingRequest] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterStore, setFilterStore] = useState("all");
  const [filterPriority, setFilterPriority] = useState("all");
  const [cabinetSection, setCabinetSection] = useState("active");
  const {
    items: notificationItems,
    unreadCount: cabinetUnreadCount,
    reload: reloadNotifications,
  } = useStoreNotifications();

  const unreadHighlightRequestIds = useMemo(() => {
    if (role !== "store" && role !== "support") return null;
    const s = new Set();
    for (const n of notificationItems) {
      if (!n.is_read) s.add(Number(n.request_id));
    }
    return s;
  }, [notificationItems, role]);

  const handleLogout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    localStorage.removeItem("userName");
    localStorage.removeItem("storeId");
    delete axios.defaults.headers.common.Authorization;
    navigate("/login", { replace: true });
  };

  const loadRequests = async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API_URL}/requests`);
      setRequests(res.data);
    } catch (error) {
      alert("Не удалось загрузить заявки");
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

  const openAttachment = async (requestId, att) => {
    try {
      const res = await axios.get(`${API_URL}/requests/${requestId}/attachments/${att.id}`, {
        responseType: "blob",
      });
      const url = URL.createObjectURL(res.data);
      window.open(url, "_blank", "noopener,noreferrer");
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (error) {
      alert("Не удалось открыть вложение");
      console.error(error);
    }
  };

  const openRequestDialog = async (request) => {
    try {
      setSelectedRequest(request);
      setDetailsLoading(true);
      setRequestDetails(null);
      if (role === "store" || role === "support") {
        try {
          await axios.patch(`${API_URL}/notifications/for-request/${request.id}/read`);
        } catch {
          /* ignore missing table etc. */
        }
        reloadNotifications();
      }

      const res = await axios.get(`${API_URL}/requests/${request.id}`);
      setRequestDetails(res.data);
      setStatusDraft(res.data.request?.status || "new");
    } catch (error) {
      alert("Не удалось загрузить детали заявки");
      console.error(error);
    } finally {
      setDetailsLoading(false);
    }
  };

  const deleteRequest = async () => {
    if (!selectedRequest) return;
  
    const ok = window.confirm("Удалить эту заявку?");
    if (!ok) return;
  
    try {
      await axios.delete(`${API_URL}/requests/${selectedRequest.id}`);
      setSelectedRequest(null);
      setRequestDetails(null);
      await loadRequests();
    } catch (error) {
      alert("Не удалось удалить заявку");
      console.error(error);
    }
  };

  const sendComment = async () => {
    if (!selectedRequest || !newComment.trim()) return;
  
    try {
      setSendingComment(true);
  
      await axios.post(`${API_URL}/requests/${selectedRequest.id}/comments`, {
        text: newComment.trim(),
        authorType: "support",
      });
  
      setNewComment("");
  
      const res = await axios.get(`${API_URL}/requests/${selectedRequest.id}`);
      setRequestDetails(res.data);
    } catch (error) {
      alert("Не удалось отправить ответ");
      console.error(error);
    } finally {
      setSendingComment(false);
    }
  };

  const updateRequestStatus = async () => {
    if (!selectedRequest || !statusDraft) return;
    try {
      setUpdatingStatus(true);
      await axios.patch(`${API_URL}/requests/${selectedRequest.id}/status`, {
        status: statusDraft,
      });
      await loadRequests();
      const res = await axios.get(`${API_URL}/requests/${selectedRequest.id}`);
      setRequestDetails(res.data);
      setStatusDraft(res.data.request?.status || "new");
      if (res.data.request?.status === "closed") {
        setCabinetSection("archive");
      }
    } catch (error) {
      alert("Не удалось обновить статус");
      console.error(error);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const sendStoreFeedback = async (helped) => {
    if (!selectedRequest) return;
    try {
      setSendingFeedback(true);
      await axios.patch(`${API_URL}/requests/${selectedRequest.id}/feedback`, {
        helped,
      });
      await loadRequests();
      const res = await axios.get(`${API_URL}/requests/${selectedRequest.id}`);
      setRequestDetails(res.data);
    } catch (error) {
      alert("Не удалось отправить ответ по заявке");
      console.error(error);
    } finally {
      setSendingFeedback(false);
    }
  };

  const closeRequestByStore = async () => {
    if (!selectedRequest) return;
    const ok = window.confirm("Закрыть эту заявку?");
    if (!ok) return;
    try {
      setClosingRequest(true);
      await axios.patch(`${API_URL}/requests/${selectedRequest.id}/close`);
      await loadRequests();
      const res = await axios.get(`${API_URL}/requests/${selectedRequest.id}`);
      setRequestDetails(res.data);
      setCabinetSection("archive");
    } catch (error) {
      alert("Не удалось закрыть заявку");
      console.error(error);
    } finally {
      setClosingRequest(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  useEffect(() => {
    if (role === "support" || loading || requests.length === 0) return;
    const raw = sessionStorage.getItem("focusRequestId");
    if (!raw) return;
    const id = Number(raw);
    sessionStorage.removeItem("focusRequestId");
    const r = requests.find((x) => Number(x.id) === id);
    if (r) {
      if (r.status === "closed") setCabinetSection("archive");
      openRequestDialog(r);
    }
  }, [requests, loading, role]);

  const storeOptions = Array.from(
    new Set(requests.map((r) => r.store_name).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  const activeCount = requests.filter((r) => r.status !== "closed").length;
  const archiveCount = requests.filter((r) => r.status === "closed").length;

  const sectionRequests = requests.filter((r) =>
    cabinetSection === "archive" ? r.status === "closed" : r.status !== "closed"
  );

  const filteredRequests = sectionRequests.filter((r) => {
    const query = searchQuery.trim().toLowerCase();
    const matchesQuery =
      query.length === 0 ||
      (r.title || "").toLowerCase().includes(query) ||
      (r.category || "").toLowerCase().includes(query);
    const matchesStatus = filterStatus === "all" || r.status === filterStatus;
    const matchesStore = filterStore === "all" || r.store_name === filterStore;
    const matchesPriority = filterPriority === "all" || r.priority === filterPriority;
    return matchesQuery && matchesStatus && matchesStore && matchesPriority;
  });

  const hasFiltersApplied =
    searchQuery.trim().length > 0 ||
    filterStatus !== "all" ||
    filterStore !== "all" ||
    filterPriority !== "all";

  const dashboardStats = {
    total: requests.length,
    newCount: requests.filter((r) => r.status === "new").length,
    inProgressCount: requests.filter((r) => r.status === "in_progress").length,
    closedTodayCount: requests.filter((r) => {
      if (r.status !== "closed") return false;
      const d = new Date(r.updated_at || r.created_at);
      const now = new Date();
      return (
        d.getDate() === now.getDate() &&
        d.getMonth() === now.getMonth() &&
        d.getFullYear() === now.getFullYear()
      );
    }).length,
    overdueCount: requests.filter((r) => isSlaBreached(r)).length,
  };

  const exportSupportCsv = () => {
    if (role !== "support") return;
    const header = [
      "Магазин",
      "Тема",
      "Категория",
      "Приоритет",
      "Статус",
      "Создана",
    ];
    const rows = filteredRequests.map((r) => [
      r.store_name || "",
      r.title || "",
      r.category || "",
      getPriorityLabel(r.priority),
      getStatusLabel(r.status),
      formatDateTime(r.created_at),
    ]);

    const csv = [header, ...rows]
      .map((row) =>
        row
          .map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`)
          .join(",")
      )
      .join("\n");

    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `support-requests-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl rounded-lg border bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold">
            {role === "support" ? "Панель поддержки" : "Личный кабинет"}
            {role === "support" && cabinetUnreadCount > 0 ? (
              <span
                className="inline-flex min-h-[1.5rem] min-w-[1.5rem] items-center justify-center rounded-full border border-sky-300 bg-sky-100 px-2 text-xs font-bold tabular-nums text-sky-900"
                title="Непрочитанные события от магазинов"
              >
                {cabinetUnreadCount > 99 ? "99+" : cabinetUnreadCount}
              </span>
            ) : null}
          </h1>
          <div className="flex flex-wrap items-center justify-end gap-2">
            {role !== "support" && (
              <Button asChild variant="outline" size="lg" className={hdrBtn}>
                <Link to="/categories">Главная</Link>
              </Button>
            )}
            {role === "support" && (
              <Button variant="outline" size="lg" className={hdrBtn} onClick={exportSupportCsv}>
                Экспорт CSV
              </Button>
            )}
            <Button variant="destructive" size="lg" className={hdrBtn} onClick={handleLogout}>
              Выйти
            </Button>
            <Button size="lg" className={hdrBtn} onClick={loadRequests} disabled={loading}>
              {loading ? "Загрузка..." : "Обновить"}
            </Button>
          </div>
        </div>

        <div className="mb-5 flex justify-center sm:justify-start">
          <div
            role="tablist"
            aria-label="Список заявок по разделу"
            className="inline-flex rounded-xl border border-slate-200/90 bg-gradient-to-b from-slate-100 to-slate-100/70 p-1 shadow-inner"
          >
            <button
              type="button"
              role="tab"
              aria-selected={cabinetSection === "active"}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all",
                cabinetSection === "active"
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/70"
                  : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
              )}
              onClick={() => setCabinetSection("active")}
            >
              Активные
              <span
                className={cn(
                  "min-w-[1.625rem] rounded-full px-2 py-0.5 text-center text-xs tabular-nums",
                  cabinetSection === "active" ? "bg-slate-100 text-slate-700" : "bg-slate-200/70 text-slate-600"
                )}
              >
                {activeCount}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={cabinetSection === "archive"}
              className={cn(
                "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all",
                cabinetSection === "archive"
                  ? "bg-white text-slate-900 shadow-sm ring-1 ring-slate-200/70"
                  : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
              )}
              onClick={() => setCabinetSection("archive")}
            >
              <Archive className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
              Архив
              <span
                className={cn(
                  "min-w-[1.625rem] rounded-full px-2 py-0.5 text-center text-xs tabular-nums",
                  cabinetSection === "archive" ? "bg-slate-100 text-slate-700" : "bg-slate-200/70 text-slate-600"
                )}
              >
                {archiveCount}
              </span>
            </button>
          </div>
        </div>

        {role === "support" && (
          <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-md border bg-slate-50 p-3">
              <p className="text-xs text-slate-500">Всего заявок</p>
              <p className="text-xl font-semibold">{dashboardStats.total}</p>
            </div>
            <div className="rounded-md border bg-blue-50 p-3">
              <p className="text-xs text-slate-500">Новые</p>
              <p className="text-xl font-semibold text-blue-700">{dashboardStats.newCount}</p>
            </div>
            <div className="rounded-md border bg-amber-50 p-3">
              <p className="text-xs text-slate-500">В работе</p>
              <p className="text-xl font-semibold text-amber-700">{dashboardStats.inProgressCount}</p>
            </div>
            <div className="rounded-md border bg-emerald-50 p-3">
              <p className="text-xs text-slate-500">Закрыты сегодня</p>
              <p className="text-xl font-semibold text-emerald-700">
                {dashboardStats.closedTodayCount}
              </p>
            </div>
            <div className="rounded-md border bg-rose-50 p-3">
              <p className="text-xs text-slate-500">SLA просрочка</p>
              <p className="text-xl font-semibold text-rose-700">{dashboardStats.overdueCount}</p>
            </div>
          </div>
        )}

        {role === "support" && (
          <div className="mb-4 grid gap-2 md:grid-cols-4">
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-10 rounded-md border px-3 text-sm"
              placeholder="Поиск: тема, категория"
            />
            <select
              value={filterStore}
              onChange={(e) => setFilterStore(e.target.value)}
              className="h-10 rounded-md border px-3 text-sm"
            >
              <option value="all">Все магазины</option>
              {storeOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-10 rounded-md border px-3 text-sm"
            >
              <option value="all">Все статусы</option>
              {STATUS_OPTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            <select
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value)}
              className="h-10 rounded-md border px-3 text-sm"
            >
              <option value="all">Все приоритеты</option>
              <option value="high">Высокий</option>
              <option value="medium">Средний</option>
              <option value="low">Низкий</option>
            </select>
          </div>
        )}

        {filteredRequests.length === 0 && !loading ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50/60 px-4 py-10 text-center">
            <p className="mx-auto max-w-md text-sm text-slate-600">
              {cabinetSection === "archive"
                ? hasFiltersApplied
                  ? "Нет закрытых заявок по выбранным фильтрам."
                  : "В архиве пока нет закрытых заявок."
                : hasFiltersApplied
                  ? "Нет активных заявок по выбранным фильтрам."
                  : "Активных заявок пока нет."}
            </p>
          </div>
        ) : (
          <div className="grid gap-2">
            {filteredRequests.map((r) => {
              const hasUnreadHighlight =
                unreadHighlightRequestIds?.has(Number(r.id)) ?? false;
              const unreadAria =
                role === "support"
                  ? "новая активность магазина"
                  : "новый ответ поддержки";
              return (
                <div
                  key={r.id}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openRequestDialog(r);
                    }
                  }}
                  className={cn(
                    "cursor-pointer rounded-lg border p-3 transition-colors",
                    hasUnreadHighlight
                      ? "border-sky-200/90 bg-sky-50 hover:bg-sky-100/80"
                      : "border-slate-200 bg-white hover:bg-slate-50"
                  )}
                  aria-label={
                    hasUnreadHighlight
                      ? `${r.title || r.category || "Заявка"}: ${unreadAria}`
                      : undefined
                  }
                  onClick={() => openRequestDialog(r)}
                >
                  <div className="min-w-0">
                    <p className="font-medium">{r.title || r.category || "Без названия"}</p>
                    {r.title && r.category && (
                      <p className="text-sm text-slate-600">{r.category}</p>
                    )}
                    {role === "support" && (
                      <p className="text-sm text-slate-700">Магазин: {r.store_name || "—"}</p>
                    )}
                    <p className="mt-1 text-xs text-slate-500">Создана: {formatDateTime(r.created_at)}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-sm text-slate-600">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${getPriorityBadgeClass(
                          r.priority
                        )}`}
                      >
                        {getPriorityLabel(r.priority)}
                      </span>
                      <span>•</span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${getStatusBadgeClass(
                          r.status
                        )}`}
                      >
                        {getStatusLabel(r.status)}
                      </span>
                      {role === "support" && isSlaBreached(r) && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center rounded-full border border-rose-200 bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-700">
                            SLA просрочка
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <Dialog open={!!selectedRequest} onOpenChange={() => setSelectedRequest(null)}>
          <DialogContent className="sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle className="text-left leading-snug">
                {selectedRequest?.title ||
                  selectedRequest?.category ||
                  "Обращение"}
              </DialogTitle>
            </DialogHeader>

            {detailsLoading ? (
              <p className="text-sm text-slate-500">Загрузка деталей...</p>
            ) : requestDetails ? (
              <div className="space-y-4 text-sm">
                <div className="space-y-1">
                  <p>
                    <span className="font-medium">Тема:</span> {requestDetails.request.title}
                  </p>
                  <p>
                    <span className="font-medium">Описание:</span>{" "}
                    {requestDetails.request.description}
                  </p>
                  <p>
                    <span className="font-medium">Категория:</span>{" "}
                    {requestDetails.request.category}
                  </p>
                  <p>
                    <span className="font-medium">Приоритет:</span>{" "}
                    {requestDetails.request.priority}
                  </p>
                  <p className="flex items-center gap-2">
                    <span className="font-medium">Статус:</span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${getStatusBadgeClass(
                        requestDetails.request.status
                      )}`}
                    >
                      {getStatusLabel(requestDetails.request.status)}
                    </span>
                  </p>
                  <p>
                    <span className="font-medium">Создана:</span>{" "}
                    {formatDateTime(requestDetails.request.created_at)}
                  </p>
                  <p>
                    <span className="font-medium">Обновлена:</span>{" "}
                    {formatDateTime(requestDetails.request.updated_at)}
                  </p>
                </div>

                {(requestDetails.attachments || []).length > 0 && (
                  <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3">
                    <p className="font-medium">Вложения</p>
                    <ul className="space-y-1">
                      {(requestDetails.attachments || []).map((att) => (
                        <li key={att.id} className="text-sm">
                          <button
                            type="button"
                            className="text-blue-700 underline hover:text-blue-900"
                            onClick={() => openAttachment(requestDetails.request.id, att)}
                          >
                            {att.original_filename}
                          </button>
                          {att.byte_size ? (
                            <span className="ml-2 text-xs text-slate-500">
                              ({Math.round(att.byte_size / 1024)} КБ)
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {role === "support" && (
                  <div className="rounded-md border p-3">
                    <p className="mb-2 font-medium">Изменить статус:</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={statusDraft}
                        onChange={(e) => setStatusDraft(e.target.value)}
                        className="h-10 rounded-md border px-3 text-sm"
                      >
                        {STATUS_OPTIONS.map((item) => (
                          <option key={item.value} value={item.value}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        onClick={updateRequestStatus}
                        disabled={updatingStatus || statusDraft === requestDetails.request.status}
                      >
                        {updatingStatus ? "Сохранение..." : "Обновить статус"}
                      </Button>
                    </div>
                  </div>
                )}

                <div>
                  <p className="mb-2 font-medium">История статусов:</p>
                  {requestDetails.statusHistory.length === 0 ? (
                    <p className="mb-4 text-slate-500">Изменений статуса пока нет</p>
                  ) : (
                    <div className="mb-4 space-y-2">
                      {requestDetails.statusHistory.map((h) => (
                        <div key={h.id} className="rounded-md border p-2">
                          <p className="text-xs text-slate-500">
                            {formatDateTime(h.changed_at)} • {h.changed_by}
                          </p>
                          <p className="text-sm">
                            {getStatusLabel(h.old_status)} → {getStatusLabel(h.new_status)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="mb-2 font-medium">Ответы / комментарии:</p>
                  {requestDetails.comments.length === 0 ? (
                    <p className="text-slate-500">Пока нет ответов</p>
                  ) : (
                    <div className="space-y-2">
                      {requestDetails.comments.map((c) => (
                        <div key={c.id} className="rounded-md border p-2">
                          <p className="text-xs text-slate-500">
                            {c.author_type === "support" ? "Поддержка" : "Магазин"} •{" "}
                            {formatDateTime(c.created_at)}
                          </p>
                          <p>{c.text}</p>
                        </div>
                      ))}
                    </div>
                  )}
                  {role === "store" && (
                    <div className="mt-4 space-y-3 rounded-md border p-3">
                      <p className="font-medium">Подтверждение результата обращения:</p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          onClick={() => sendStoreFeedback(true)}
                          disabled={
                            sendingFeedback ||
                            !requestDetails.comments.some((c) => c.author_type === "support")
                          }
                        >
                          {sendingFeedback ? "Отправка..." : "Решение подтверждено"}
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => sendStoreFeedback(false)}
                          disabled={
                            sendingFeedback ||
                            !requestDetails.comments.some((c) => c.author_type === "support")
                          }
                        >
                          {sendingFeedback ? "Отправка..." : "Требуется доработка"}
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={closeRequestByStore}
                          disabled={closingRequest || requestDetails.request.status === "closed"}
                        >
                          {closingRequest ? "Закрытие..." : "Закрыть заявку"}
                        </Button>
                      </div>
                      {!requestDetails.comments.some((c) => c.author_type === "support") && (
                        <p className="text-xs text-slate-500">
                          Действия подтверждения станут активны после ответа поддержки.
                        </p>
                      )}
                    </div>
                  )}
                  {role === "support" && (
                    <div className="mt-4 space-y-3">
                      <div className="space-y-2">
                        <p className="font-medium">Ответить на заявку:</p>
                        <textarea
                        value={newComment}
                        onChange={(e) => setNewComment(e.target.value)}
                        className="min-h-20 w-full rounded-md border px-3 py-2 text-sm"
                        placeholder="Введите ответ для магазина..."
                        />
                        <div className="flex justify-end">
                          <Button onClick={sendComment} disabled={sendingComment || !newComment.trim()}>
                            {sendingComment ? "Отправка..." : "Отправить ответ"}
                            </Button>
                            </div>
                            </div>
                            <div className="flex justify-end">
                              <Button variant="destructive" onClick={deleteRequest}>
                                Удалить заявку
                                </Button>
                                </div>
                                </div>
                              )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-500">Нет данных</p>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <StoreNotificationsProvider>
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/categories"
        element={
          <RequireAuth>
            <CategoriesPage />
          </RequireAuth>
        }
      />
      <Route
        path="/requests/new"
        element={
          <RequireAuth>
            <NewRequestPage />
          </RequireAuth>
        }
      />
      <Route
        path="/request-sent/:id"
        element={
          <RequireAuth>
            <RequestSentPage />
          </RequireAuth>
        }
      />
      <Route
        path="/cabinet"
        element={
          <RequireAuth>
            <CabinetPage />
          </RequireAuth>
        }
      />
    </Routes>
    </StoreNotificationsProvider>
  );
}