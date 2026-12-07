import { openStore, isLive, cleanAmount } from "./store.js";

/* ------------------------------------------------------------ constants */

const CATS = [
  { id: "food", name: "مطاعم وكافيهات" },
  { id: "delivery", name: "توصيل" },
  { id: "grocery", name: "مقاضي البيت" },
  { id: "fuel", name: "بنزين ومشاوير" },
  { id: "shopping", name: "تسوّق" },
  { id: "bills", name: "فواتير" },
  { id: "kids", name: "الأطفال" },
  { id: "other", name: "أشياء ثانية" },
];
// Built-in categories use their own icon and colour token.
const BASE = CATS.map((c) => ({ ...c, icon: c.id, color: `var(--cat-${c.id})` }));
const BASE_OTHER = BASE.find((c) => c.id === "other");

// Pictures a family can pick for a category they add (symbols c-* in index.html).
const ICONS = ["flower", "family", "charity", "gifts", "health", "coffee", "food", "delivery", "grocery", "fuel", "car", "travel",
  "shopping", "salon", "phone", "bills", "rent", "kids", "baby", "book", "pet", "gym", "fun", "game", "tools", "cash", "other"];
const HUES = [350, 25, 145, 210, 290, 55, 175, 250, 320, 95, 0, 230];
// One-tap ideas in the "new category" form.
const IDEAS = [
  ["ورد", "flower"], ["فلوس للأهل", "family"], ["صدقة", "charity"], ["صيدلية وعلاج", "health"], ["قهوة", "coffee"],
  ["هدايا", "gifts"], ["صالون وحلاقة", "salon"], ["سفر", "travel"], ["جوالات واشتراكات", "phone"], ["إيجار", "rent"],
  ["صيانة", "tools"], ["عاملة منزلية", "family"],
];

// Categories the family added live on the budget document as { id, name, icon, hue, archived }.
let catCache = { for: undefined, map: null, custom: [] };
function customCats() {
  if (catCache.for !== S.budget) {
    const custom = (Array.isArray(S.budget?.cats) ? S.budget.cats : [])
      .filter((c) => c && typeof c.id === "string" && typeof c.name === "string")
      .map((c) => {
        const hue = Number.isFinite(Number(c.hue)) ? Number(c.hue) : 160;
        return { id: c.id, name: c.name.slice(0, 24), icon: ICONS.includes(c.icon) ? c.icon : "other", hue,
          color: `oklch(80% 0.075 ${hue})`, archived: c.archived === true, custom: true };
      });
    catCache = { for: S.budget, custom, map: new Map([...BASE, ...custom].map((c) => [c.id, c])) };
  }
  return catCache.custom;
}
const catOf = (id) => { customCats(); return catCache.map.get(id) || BASE_OTHER; };
// What the add form offers: built-ins, then the family's own, "other" last.
const pickerCats = () => [...BASE.filter((c) => c !== BASE_OTHER), ...customCats().filter((c) => !c.archived), BASE_OTHER];
const nextHue = () => HUES[customCats().length % HUES.length];
const sameName = (a, b) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const dayFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { weekday: "long", day: "numeric", month: "long" });
const monthFmt = new Intl.DateTimeFormat("ar-SA-u-ca-gregory-nu-latn", { month: "long" });

/* -------------------------------------------------------------- helpers */

const $ = (sel, root = document) => root.querySelector(sel);

// Builds DOM nodes. Strings become text nodes, so user data is never parsed as markup.
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "style") node.setAttribute("style", v);
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(node.dataset, v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    node.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return node;
}
function icon(id, cls) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("aria-hidden", "true");
  if (cls) svg.setAttribute("class", cls);
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", "#" + id);
  svg.append(use);
  return svg;
}
function catIcon(id) { return catBadge(catOf(id)); }
function catBadge(c) {
  return el("span", { class: "cat__icon", style: `background: color-mix(in oklab, ${c.color} 55%, var(--color-paper-2))` }, icon("c-" + c.icon));
}
// A steady colour per person, so the same name always looks the same.
function hueOf(uid) { let h = 0; for (const ch of String(uid || "")) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }
function whoTag(uid, name) {
  const h = hueOf(uid);
  return el("span", { class: "who" },
    el("span", { class: "who__dot", "aria-hidden": "true", style: `background: oklch(88% 0.06 ${h}); color: oklch(32% 0.07 ${h})` }, initial(name)),
    el("span", { class: "visually-hidden" }, "سجّله "),
    uid === me() ? `${name} (أنت)` : name);
}
function money(n, opts = {}) {
  const f = opts.whole ? nf0 : nf;
  return el("span", { class: "money" }, el("span", { class: "num" }, f.format(n)), el("span", { class: "cur" }, "ر.س"));
}
const moneyText = (n) => `${nf0.format(n)} ر.س`;
const pct = (n) => `${Math.round(n)}٪`;
const initial = (name) => (name || "؟").trim().charAt(0);

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
function monthInfo(offset = 0) {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const y = first.getFullYear(), m = first.getMonth();
  return { y, m, key: `${y}-${pad(m + 1)}`, days: daysIn(y, m), name: monthFmt.format(first) };
}
const sum = (list) => list.reduce((s, t) => s + (Number(t.amount) || 0), 0);

/* ---------------------------------------------------------------- state */

const S = {
  store: null,
  profile: null,
  budgetId: null,
  budget: null,
  members: [],
  tx: [],
  loaded: { budget: false, members: false, tx: false },
  error: null,
  unsub: [],
  pendingDelete: new Map(), // id -> timer
  listFilter: { month: 0, cat: null, who: "", forWho: "" },
};
const main = $("#main");
const me = () => S.store?.uid;
const memberName = (uid, fallback) => S.members.find((m) => m.id === uid)?.name || fallback || "واحد من العائلة";
const visibleTx = () => S.tx.filter((t) => !S.pendingDelete.has(t.id));
const txIn = (key) => visibleTx().filter((t) => t.date.startsWith(key));

/* --------------------------------------------------------------- toasts */

let toastTimer;
function toast(text, action, ms = 4000) {
  const box = $("#toast");
  clearTimeout(toastTimer);
  box.replaceChildren(el("span", {}, text));
  if (action) box.append(el("button", { type: "button", onclick: () => { hideToast(); action.fn(); } }, action.label));
  box.hidden = false;
  toastTimer = setTimeout(hideToast, ms);
}
function hideToast() { $("#toast").hidden = true; }

/* ------------------------------------------------------------- routing */

const route = () => (["home", "list", "family"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "home");
window.addEventListener("hashchange", () => { render(); main.focus({ preventScroll: true }); window.scrollTo(0, 0); });

function setNav() {
  const r = route();
  document.querySelectorAll(".tab[data-route]").forEach((a) => {
    if (a.dataset.route === r) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
}

/* ---------------------------------------------------------------- boot */

async function boot() {
  $("#demoBar").hidden = isLive;
  const params = new URLSearchParams(location.search);
  if (params.get("join") && params.get("k")) {
    try { sessionStorage.setItem("weinrahat.join", JSON.stringify({ bid: params.get("join"), code: params.get("k") })); } catch {}
    history.replaceState(null, "", location.pathname + location.hash);
  }
  try {
    S.store = await openStore();
    S.profile = await S.store.getProfile();
  } catch (e) {
    console.error(e);
    main.replaceChildren(el("section", { class: "boot" },
      el("p", {}, "ما قدرنا نفتح الميزانية. تأكد من الإنترنت وجرّب مرة ثانية."),
      el("button", { class: "btn btn--primary", type: "button", onclick: () => location.reload() }, "جرّب مرة ثانية")));
    return;
  }
  $("#topbar").hidden = false;

  let pending = null;
  try { pending = JSON.parse(sessionStorage.getItem("weinrahat.join")); } catch {}
  if (pending && pending.bid !== S.profile?.budgetId) return renderJoin(pending);
  if (S.profile?.budgetId) return openBudget(S.profile.budgetId);
  renderWelcome();
}

function openBudget(bid) {
  S.unsub.forEach((u) => u && u());
  S.budgetId = bid;
  S.loaded = { budget: false, members: false, tx: false };
  S.error = null;
  const onErr = (e) => {
    console.error(e);
    if (e?.code === "permission-denied") {
      S.unsub.forEach((u) => u && u());
      S.budgetId = null;
      S.store.saveProfile({ budgetId: null }).catch(() => {});
      return renderWelcome("ما عاد عندك وصول لهذي الميزانية. اطلب رابط دعوة جديد، أو سوّ ميزانية جديدة.");
    }
    S.error = "انقطع الاتصال، والأرقام اللي تشوفها ممكن تكون قديمة.";
    render();
  };
  const from = `${monthInfo(-1).key}-01`;
  S.unsub = [
    S.store.watchBudget(bid, (b) => {
      if (!b) return onErr({ code: "permission-denied" });
      S.budget = b; S.loaded.budget = true; S.error = null;
      $("#budgetName").textContent = b.name;
      render();
    }, onErr),
    S.store.watchMembers(bid, (m) => { S.members = m; S.loaded.members = true; render(); }, onErr),
    S.store.watchTx(bid, from, (t) => { S.tx = t; S.loaded.tx = true; S.error = null; render(); }, onErr),
  ];
  $(".tabs").hidden = false;
  render();
}

/* ------------------------------------------------------------- welcome */

function renderWelcome(message) {
  $(".tabs").hidden = true;
  $("#budgetName").textContent = "";
  const nameIn = el("input", { class: "input", id: "w-name", name: "name", autocomplete: "given-name", maxlength: "40", required: true, value: S.profile?.name || "" });
  const limitIn = el("input", { class: "input num", id: "w-limit", name: "limit", inputmode: "numeric", placeholder: "0", required: true, "aria-describedby": "w-limit-hint" });
  const errName = el("p", { class: "err", id: "w-name-err", hidden: true });
  const errLimit = el("p", { class: "err", id: "w-limit-err", hidden: true });
  const submit = el("button", { class: "btn btn--primary btn--block", type: "submit" }, "سوّ الميزانية");

  const form = el("form", { class: "card form", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const name = nameIn.value.trim();
    const limit = cleanAmount(limitIn.value.replace(/[,٬\s]/g, "").replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)));
    errName.hidden = !!name; nameIn.setAttribute("aria-invalid", String(!name));
    errName.textContent = "اكتب اسمك عشان العائلة تعرف مين سجّل.";
    errLimit.hidden = !!limit; limitIn.setAttribute("aria-invalid", String(!limit));
    errLimit.textContent = "اكتب ميزانية الشهر بالأرقام، مثل 8000.";
    if (!name) return nameIn.focus();
    if (!limit) return limitIn.focus();
    submit.disabled = true; submit.textContent = "لحظة…";
    try {
      const bid = await S.store.createBudget({ name: `بيت ${name}`, monthlyLimit: limit, myName: name });
      S.profile = { ...(S.profile || {}), name, budgetId: bid };
      location.hash = "#home";
      openBudget(bid);
      toast(isLive ? "جاهزة. أرسل رابط الدعوة للعائلة من صفحة «العائلة»." : "جاهزة. حطينا أمثلة عشان تشوف الشكل.");
    } catch (err) {
      console.error(err);
      submit.disabled = false; submit.textContent = "سوّ الميزانية";
      toast("ما انحفظت. تأكد من الإنترنت وجرّب مرة ثانية.");
    }
  } },
    el("h2", {}, "خلونا نبدأ"),
    message ? el("p", { class: "err" }, message) : null,
    el("div", { class: "field" }, el("label", { for: "w-name" }, "اسمك"), nameIn, errName),
    el("div", { class: "field" },
      el("label", { for: "w-limit" }, "كم تبون تصرفون بالشهر؟"),
      el("div", { class: "amount-wrap" }, limitIn, el("span", { class: "unit" }, "ر.س")),
      el("div", { class: "seg", role: "group", "aria-label": "مبالغ مقترحة" }, [5000, 8000, 12000, 15000].map((v) =>
        el("button", { class: "chip", type: "button", onclick: () => { limitIn.value = String(v); limitIn.focus(); } }, nf0.format(v)))),
      el("p", { class: "hint", id: "w-limit-hint" }, "نقسمها على أيام الشهر، ونقول لكم كل يوم كم تقدرون تصرفون. تقدرون تغيّرونها بعدين."),
      errLimit),
    submit,
  );

  main.replaceChildren(el("section", { class: "welcome" },
    el("div", {},
      el("h1", {}, "اعرفوا وين تروح فلوس البيت."),
      el("p", { class: "lead" }, "كل واحد بالبيت يسجّل مصروفه من جواله بثواني. وكل يوم تعرفون كم باقي لكم، ووين راحت الفلوس."),
    ),
    form,
  ));
}

/* ---------------------------------------------------------------- join */

function renderJoin({ bid, code }) {
  $(".tabs").hidden = true;
  const nameIn = el("input", { class: "input", id: "j-name", autocomplete: "given-name", maxlength: "40", required: true, value: S.profile?.name || "" });
  const err = el("p", { class: "err", hidden: true });
  const submit = el("button", { class: "btn btn--primary btn--block", type: "submit" }, "انضم للميزانية");
  const clearInvite = () => { try { sessionStorage.removeItem("weinrahat.join"); } catch {} };

  const form = el("form", { class: "card form", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const name = nameIn.value.trim();
    if (!name) { err.hidden = false; err.textContent = "اكتب اسمك عشان العائلة تعرف مين سجّل."; nameIn.setAttribute("aria-invalid", "true"); return nameIn.focus(); }
    submit.disabled = true; submit.textContent = "لحظة…";
    try {
      await S.store.joinBudget(bid, code, name);
      clearInvite();
      S.profile = { ...(S.profile || {}), name, budgetId: bid };
      location.hash = "#home";
      openBudget(bid);
      toast("انضميت. أي مصروف تسجّله يظهر للكل.");
    } catch (ex) {
      console.error(ex);
      submit.disabled = false; submit.textContent = "انضم للميزانية";
      err.hidden = false;
      err.textContent = ex?.message === "demo-join"
        ? "الانضمام بالرابط يشتغل بعد ربط الموقع بـ Firebase. الخطوات في docs/setup.md."
        : "الرابط ما يشتغل. اطلب من اللي أرسله رابط جديد من صفحة «العائلة».";
    }
  } },
    el("h2", {}, "انضم لميزانية العائلة"),
    el("p", { class: "muted" }, "بعد ما تنضم، تشوف مصاريف البيت وتقدر تضيف مصاريفك."),
    el("div", { class: "field" }, el("label", { for: "j-name" }, "اسمك"), nameIn, err),
    submit,
    el("button", { class: "btn btn--quiet", type: "button", onclick: () => { clearInvite(); S.profile?.budgetId ? openBudget(S.profile.budgetId) : renderWelcome(); } }, "لا، رجعني"),
  );
  main.replaceChildren(el("section", { class: "welcome" },
    el("div", {}, el("h1", {}, "وصلتك دعوة."), el("p", { class: "lead" }, "أحد من عائلتك يبيك تسجّل مصاريفك معهم في ميزانية وحدة.")),
    form));
}

/* -------------------------------------------------------------- render */

function render() {
  if (!S.budgetId) return;
  setNav();
  const ready = S.loaded.budget && S.loaded.tx && S.loaded.members;
  if (!ready) {
    main.replaceChildren(el("div", { class: "stack-page", "aria-busy": "true", "aria-label": "جاري التحميل" },
      el("div", { class: "skel skel--hero" }), el("div", { class: "skel" }), el("div", { class: "skel" })));
    return;
  }
  ensureFixed();
  const r = route();
  const view = r === "list" ? viewList() : r === "family" ? viewFamily() : viewHome();
  main.replaceChildren(...(S.error ? [errorBar(), view] : [view]));
  if (r === "home") maybeTour();
}

function errorBar() {
  return el("div", { class: "alert", role: "alert", style: "margin-bottom: var(--space-md)" },
    el("span", {}, S.error),
    el("button", { class: "btn", type: "button", onclick: () => openBudget(S.budgetId) }, "حدّث"));
}

/* ---------------------------------------------------------------- home */

function computeMonth() {
  const now = new Date();
  const cur = monthInfo(0), prev = monthInfo(-1);
  const today = ymd(now);
  const day = now.getDate();
  const list = txIn(cur.key);
  const prevList = txIn(prev.key);
  const limit = Number(S.budget.monthlyLimit) || 0;
  const spentToday = sum(list.filter((t) => t.date === today));
  const spentMonth = sum(list);
  const spentBefore = spentMonth - spentToday - sum(list.filter((t) => t.date > today));
  const daysLeft = cur.days - day + 1;
  const leftMonthBeforeToday = limit - spentBefore;
  const allowance = Math.max(0, leftMonthBeforeToday / daysLeft);
  const prevSamePoint = sum(prevList.filter((t) => Number(t.date.slice(8)) <= day));
  return { cur, prev, today, day, list, prevList, limit, spentToday, spentMonth, daysLeft, allowance, leftMonthBeforeToday, prevSamePoint };
}

function viewHome() {
  const M = computeMonth();
  return el("div", { class: "stack-page" },
    heroCard(M),
    whereTile(M),
    daysTile(M),
    recentTile(M),
  );
}

const daysWord = (n) => (n === 1 ? "يوم" : n === 2 ? "يومين" : n <= 10 ? `${n} أيام` : `${n} يوم`);

function heroCard(M) {
  const left = M.allowance - M.spentToday;
  const monthGone = M.leftMonthBeforeToday <= 0;
  const over = monthGone || left < 0;
  const figure = monthGone ? M.spentMonth - M.limit : Math.abs(left);
  const todayRatio = M.allowance > 0 ? Math.min(1, M.spentToday / M.allowance) : 1;
  const monthRatio = Math.min(1, M.spentMonth / (M.limit || 1));
  const rest = M.limit - M.spentMonth;
  return el("section", { class: `card hero${over ? " hero--over" : ""}`, "aria-labelledby": "hero-h" },
    el("p", { class: "hero__date" }, dayFmt.format(new Date())),
    el("h1", { class: "hero__label", id: "hero-h" },
      monthGone ? "تعدّيتوا ميزانية الشهر بـ" : over ? "زدتوا اليوم عن المسموح بـ" : "تقدرون تصرفون اليوم"),
    el("p", { class: "hero__fig" }, money(figure, { whole: true })),
    el("div", { class: `meter${over ? " meter--over" : ""}`, role: "img", "aria-label": `صرفتوا اليوم ${moneyText(M.spentToday)} من ${moneyText(M.allowance)}` },
      el("span", { style: `transform: scaleX(${todayRatio})` })),
    el("p", { class: "hero__sub" },
      el("span", {}, "صرفتوا اليوم ", money(M.spentToday, { whole: true })),
      el("span", {}, "المسموح ", money(M.allowance, { whole: true }))),
    el("div", { class: "hero__month" },
      el("p", { class: "hero__sub" },
        el("span", {}, `شهر ${M.cur.name}: `, money(M.spentMonth, { whole: true }), el("span", { class: "soft" }, ` من ${nf0.format(M.limit)}`)),
        el("span", { class: "soft" }, rest >= 0 ? `باقي ${moneyText(rest)} لـ ${daysWord(M.daysLeft)}` : `زيادة ${moneyText(-rest)}`)),
      el("div", { class: `meter meter--thin${rest < 0 ? " meter--over" : ""}`, role: "img", "aria-label": `صرفتوا ${pct(monthRatio * 100)} من ميزانية الشهر` },
        el("span", { style: `transform: scaleX(${monthRatio})` }))),
    el("button", { class: "btn btn--primary btn--block btn--big", type: "button", onclick: openAdd }, icon("i-plus"), "أضف مصروف"),
  );
}

function byCat(list) {
  const map = new Map();
  for (const t of list) map.set(catOf(t.cat).id, (map.get(catOf(t.cat).id) || 0) + Number(t.amount));
  return map;
}

function whereTile(M) {
  const head = el("div", { class: "tile__head" }, el("h2", { id: "where-h" }, "وين راحت؟"), el("span", { class: "soft small" }, `من أول ${M.cur.name}`));
  if (!M.list.length) {
    return el("section", { class: "tile", "aria-labelledby": "where-h" }, head,
      el("div", { class: "empty" },
        el("p", {}, "لسا ما سجلتوا شي هالشهر. أول ما تسجلون، يبان هنا وين يروح كل ريال."),
        el("button", { class: "btn", type: "button", onclick: openAdd }, icon("i-plus"), "سجّل أول مصروف")));
  }
  const cur = byCat(M.list);
  const prevSame = byCat(M.prevList.filter((t) => Number(t.date.slice(8)) <= M.day));
  const rows = [...cur.entries()].sort((a, b) => b[1] - a[1]);
  const total = M.spentMonth;

  // One plain sentence about the category that grew most against last month.
  const grew = rows
    .map(([id, amt]) => ({ id, amt, prev: prevSame.get(id) || 0 }))
    .filter((r) => r.prev > 0 && r.amt - r.prev >= 100 && (r.amt - r.prev) / r.prev >= 0.25)
    .sort((a, b) => (b.amt - b.prev) - (a.amt - a.prev))[0];
  const [topId, topAmt] = rows[0];
  const insight = grew
    ? `«${catOf(grew.id).name}» زاد ${moneyText(grew.amt - grew.prev)} عن ${M.prev.name} لنفس اليوم.`
    : `«${catOf(topId).name}» أكثر شي صرفتوا عليه، ${pct((topAmt / total) * 100)} من مصروف الشهر.`;

  return el("section", { class: "tile", "aria-labelledby": "where-h" }, head,
    el("p", { class: "insight" }, insight),
    el("div", { class: "split", "aria-hidden": "true" }, rows.map(([id, amt]) =>
      el("span", { style: `flex-grow: ${amt}; background: ${catOf(id).color}` }))),
    el("ul", { class: "cats" }, rows.map(([id, amt]) => el("li", { class: "cat" },
      catIcon(id),
      el("span", { class: "cat__name" }, catOf(id).name),
      el("span", { class: "cat__pct num" }, pct((amt / total) * 100)),
      el("span", { class: "cat__amt" }, money(amt, { whole: true }))))),
  );
}

function daysTile(M) {
  const N = 14;
  const line = M.limit / M.cur.days;
  const days = [];
  const perDate = new Map();
  for (const t of [...M.list, ...M.prevList]) perDate.set(t.date, (perDate.get(t.date) || 0) + Number(t.amount));
  for (let i = N - 1; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    days.push({ d, v: perDate.get(ymd(d)) || 0, today: i === 0 });
  }
  const top = Math.max(line * 1.3, ...days.map((x) => x.v)) || 1;
  const over = days.filter((x) => !x.today && x.v > line).length;
  const readout = el("p", { class: "daily__readout", "aria-live": "polite" }, "اضغط على أي يوم تشوف كم صرفتوا فيه.");
  const show = (x) => readout.replaceChildren(`${dayFmt.format(x.d)}: `, money(x.v, { whole: true }),
    x.v > line ? el("span", { class: "soft" }, `، فوق الحد بـ ${moneyText(x.v - line)}`) : "");
  return el("section", { class: "tile", "aria-labelledby": "days-h" },
    el("div", { class: "tile__head" },
      el("h2", { id: "days-h" }, "آخر أسبوعين"),
      el("span", { class: "soft small" }, over ? `${daysWord(over)} فوق الحد` : "ولا يوم فوق الحد")),
    el("div", { class: "daily" },
      el("div", { class: "daily__plot" },
        days.map((x) => el("button", {
          class: `daily__bar${x.today ? " daily__bar--today" : x.v > line ? " daily__bar--over" : ""}`, type: "button",
          "aria-label": `${dayFmt.format(x.d)}: ${moneyText(x.v)}`, onclick: () => show(x), onfocus: () => show(x), onmouseenter: () => show(x) },
          el("span", { style: `height: 100%; transform: scaleY(${Math.max(x.v > 0 ? 0.03 : 0, x.v / top)})` }))),
        el("span", { class: "daily__line", style: `bottom: ${(line / top) * 100}%` })),
      el("div", { class: "daily__axis", "aria-hidden": "true" },
        el("span", {}, "قبل أسبوعين"), el("span", {}, "اليوم")),
      readout,
      el("p", { class: "legend" },
        el("span", {}, el("i", { class: "legend__line" }), `الحد اليومي ${moneyText(line)}`),
        el("span", {}, el("i", { style: "background: var(--color-over)" }), "فوق الحد"),
        el("span", {}, el("i", { style: "background: var(--color-accent)" }), "اليوم"))),
  );
}

function recentTile(M) {
  const items = [...M.list].sort(sortTx).slice(0, 5);
  return el("section", { class: "tile", "aria-labelledby": "recent-h" },
    el("div", { class: "tile__head" }, el("h2", { id: "recent-h" }, "آخر المصاريف"), el("a", { href: "#list", class: "link small" }, "الكل")),
    items.length ? el("ul", { class: "txs" }, items.map((t) => txRow(t, true)))
      : el("div", { class: "empty" }, el("p", {}, "ما فيه مصاريف هالشهر لين الحين.")),
  );
}

const sortTx = (a, b) => (a.date === b.date ? (tsOf(b) - tsOf(a)) : a.date < b.date ? 1 : -1);
function tsOf(t) { const c = t.createdAt; return typeof c === "number" ? c : c?.toMillis ? c.toMillis() : Date.now(); }

// Only the person who recorded an expense may change or delete it.
// (A fixed monthly expense belongs to whoever set it up, not the phone that happened to record it.)
const ownerOf = (t) => t.setByUid || t.byUid;
const canTouch = (t) => ownerOf(t) === me();
function notYours(t) {
  toast(`هذا المصروف سجّله ${memberName(ownerOf(t), t.byName)}. هو بس يقدر يعدّله أو يحذفه.`, null, 4500);
}
const forLabel = (t) => (t.forWho ? `لـ ${memberName(t.forWho, t.forName)}` : null);
function txRow(t, withDay) {
  const c = catOf(t.cat);
  // A fixed monthly expense is recorded by whichever phone opens first; credit the person who set it up.
  const whoUid = t.setByUid || t.byUid;
  const who = memberName(whoUid, t.byName);
  const meta = [t.note ? c.name : null, withDay ? dayFmt.format(parseYmd(t.date)) : null, forLabel(t)].filter(Boolean).join("، ");
  return el("li", { class: "tx" },
    catIcon(t.cat),
    el("button", { class: "tx__main tx__open", type: "button", "aria-label": canTouch(t) ? `عدّل ${t.note || c.name} ${moneyText(t.amount)}` : `${t.note || c.name} ${moneyText(t.amount)}، سجّله ${who}`,
      onclick: () => (canTouch(t) ? openAdd({ edit: t }) : notYours(t)) },
      el("span", { class: "tx__title" }, t.note || c.name),
      el("span", { class: "tx__meta" }, whoTag(whoUid, who), meta ? el("span", {}, meta) : null,
        t.fixedId ? el("span", { class: "tag" }, "شهري") : null,
        t.editedByName ? el("span", { class: "tag tag--soft", title: `عدّله ${t.editedByName}` }, "معدّل") : null,
        t.demo ? el("span", { class: "demo-tag" }, "(مثال)") : null)),
    el("span", { class: "tx__amt" }, money(t.amount)),
    canTouch(t)
      ? el("button", { class: "icon-btn", type: "button", "aria-label": `احذف ${t.note || catOf(t.cat).name} ${moneyText(t.amount)}`, onclick: () => removeTx(t) }, icon("i-trash"))
      : el("span", { class: "icon-btn icon-btn--lock", title: `سجّله ${who}`, "aria-hidden": "true" }, icon("i-lock")));
}

function removeTx(t) {
  if (!canTouch(t)) return notYours(t);
  // Hide now, delete after the undo window closes.
  for (const [id, timer] of S.pendingDelete) { clearTimeout(timer); commitDelete(id); }
  const timer = setTimeout(() => commitDelete(t.id), 5000);
  S.pendingDelete.set(t.id, timer);
  render();
  toast(`انحذف ${moneyText(t.amount)}`, { label: "تراجع", fn: () => { clearTimeout(S.pendingDelete.get(t.id)); S.pendingDelete.delete(t.id); render(); } }, 5000);
}
function commitDelete(id) {
  if (!S.pendingDelete.has(id)) return;
  S.pendingDelete.delete(id);
  S.store.deleteTx(S.budgetId, id).catch((e) => { console.error(e); toast("ما قدرنا نحذفه. جرّب مرة ثانية."); render(); });
}
window.addEventListener("pagehide", () => { for (const [id, timer] of S.pendingDelete) { clearTimeout(timer); commitDelete(id); } });

/* ---------------------------------------------------------------- list */

function viewList() {
  const F = S.listFilter;
  const mi = monthInfo(F.month);
  let list = txIn(mi.key);
  const usedCats = [...new Set(list.map((t) => catOf(t.cat).id))];
  if (F.cat) list = list.filter((t) => catOf(t.cat).id === F.cat);
  if (F.who) list = list.filter((t) => (t.setByUid || t.byUid) === F.who);
  if (F.forWho) list = list.filter((t) => (F.forWho === "house" ? !t.forWho : t.forWho === F.forWho));
  list.sort(sortTx);

  const groups = new Map();
  for (const t of list) { if (!groups.has(t.date)) groups.set(t.date, []); groups.get(t.date).push(t); }
  const set = (patch) => { Object.assign(S.listFilter, patch); render(); };

  const whoSel = el("select", { class: "select", id: "f-who", onchange: (e) => set({ who: e.target.value }) },
    el("option", { value: "" }, "الكل"),
    S.members.map((m) => el("option", { value: m.id, selected: F.who === m.id }, m.id === me() ? `${m.name} (أنت)` : m.name)));
  const forSel = el("select", { class: "select", id: "f-for", onchange: (e) => set({ forWho: e.target.value }) },
    el("option", { value: "" }, "الكل"),
    el("option", { value: "house", selected: F.forWho === "house" }, "البيت كله"),
    S.members.map((m) => el("option", { value: m.id, selected: F.forWho === m.id }, m.id === me() ? `${m.name} (أنت)` : m.name)));
  const filtered = F.cat || F.who || F.forWho;

  return el("div", { class: "stack-page" },
    el("section", { class: "tile", "aria-labelledby": "list-h" },
      el("div", { class: "tile__head" },
        el("h1", { id: "list-h", style: "font-size: var(--text-2xl)" }, "المصاريف"),
        el("div", { class: "filters", role: "group", "aria-label": "الشهر" },
          [[0, `${monthInfo(0).name} (هالشهر)`], [-1, monthInfo(-1).name]].map(([v, label]) =>
            el("button", { class: "chip", type: "button", "aria-pressed": String(F.month === v), onclick: () => set({ month: v, cat: null }) }, label)))),
      el("div", { class: "filters", role: "group", "aria-label": "النوع" },
        el("button", { class: "chip", type: "button", "aria-pressed": String(!F.cat), onclick: () => set({ cat: null }) }, "كل الأنواع"),
        usedCats.map(catOf).map((c) =>
          el("button", { class: "chip", type: "button", "aria-pressed": String(F.cat === c.id), onclick: () => set({ cat: F.cat === c.id ? null : c.id }) }, icon("c-" + c.icon), c.name))),
      el("div", { class: "seg seg--filters" },
        el("span", { class: "seg" }, el("label", { for: "f-who", class: "small", style: "font-weight:700" }, "مين سجّل"), whoSel),
        el("span", { class: "seg" }, el("label", { for: "f-for", class: "small", style: "font-weight:700" }, "لمين"), forSel)),
      el("div", { class: "total-line" },
        el("span", { class: "muted" }, `${list.length} ${list.length > 2 && list.length <= 10 ? "مصاريف" : "مصروف"}`),
        el("b", {}, money(sum(list), { whole: true }))),
      list.length
        ? el("div", {}, [...groups.entries()].map(([date, items]) => el("section", { class: "day-group" },
            el("h2", { class: "day-head" }, el("span", {}, dayFmt.format(parseYmd(date))), el("span", {}, money(sum(items), { whole: true }))),
            el("ul", { class: "txs" }, items.map((t) => txRow(t, false))))))
        : el("div", { class: "empty" },
            el("p", {}, filtered ? "ما فيه مصاريف بهذا الاختيار." : `ما فيه مصاريف مسجلة في ${mi.name}.`),
            filtered ? el("button", { class: "btn", type: "button", onclick: () => set({ cat: null, who: "", forWho: "" }) }, "اعرض الكل")
              : el("button", { class: "btn btn--primary", type: "button", onclick: openAdd }, icon("i-plus"), "أضف مصروف"))),
  );
}

/* -------------------------------------------------------------- family */

function membersTile() {
  const cur = monthInfo(0);
  const list = txIn(cur.key);
  const totals = new Map(S.members.map((m) => [m.id, 0]));
  for (const t of list) totals.set(t.byUid, (totals.get(t.byUid) || 0) + Number(t.amount));
  const rows = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const nameFor = (uid) => memberName(uid, list.find((t) => t.byUid === uid)?.byName);
  return el("section", { class: "tile", "aria-labelledby": "mem-h" },
    el("div", { class: "tile__head" }, el("h2", { id: "mem-h" }, "مين صرف؟"), el("span", { class: "soft small" }, `شهر ${cur.name}`)),
    el("ul", { class: "people" }, rows.map(([uid, amt]) => el("li", { class: "person" },
      el("span", { class: "avatar", "aria-hidden": "true", style: `background: oklch(88% 0.06 ${hueOf(uid)}); color: oklch(32% 0.07 ${hueOf(uid)})` }, initial(nameFor(uid))),
      el("span", { class: "cat__name" }, nameFor(uid),
        uid === me() ? el("span", { class: "me-badge" }, "أنت") : null,
        uid === S.budget.ownerUid ? el("span", { class: "soft small" }, "سوّى الميزانية") : null),
      el("span", { class: "cat__amt" }, money(amt, { whole: true })),
      el("span", { class: "cat__bar", "aria-hidden": "true" }, el("span", { style: `transform: scaleX(${amt / max})` }))))));
}

function inviteLink() {
  const u = new URL(location.href);
  u.hash = ""; u.search = "";
  u.searchParams.set("join", S.budgetId);
  u.searchParams.set("k", S.budget.inviteCode);
  return u.toString();
}

function viewFamily() {
  const link = inviteLink();
  const myName = memberName(me(), S.profile?.name);
  const waText = `انضم لميزانية البيت «${S.budget.name}» على وين راحت؟ عشان نسجّل مصاريفنا سوا:\n${link}`;

  const copyBtn = el("button", { class: "btn btn--primary", type: "button", onclick: async () => {
    try { await navigator.clipboard.writeText(link); toast("نسخنا الرابط. أرسله للعائلة."); }
    catch { const r = document.createRange(); r.selectNodeContents($(".invite__link")); getSelection().removeAllRanges(); getSelection().addRange(r); toast("حددنا الرابط. انسخه من جوالك."); }
  } }, icon("i-copy"), "انسخ رابط الدعوة");

  // Budget settings form
  const bName = el("input", { class: "input", id: "b-name", maxlength: "40", value: S.budget.name });
  const bLimit = el("input", { class: "input num", id: "b-limit", inputmode: "numeric", value: String(S.budget.monthlyLimit) });
  const bErr = el("p", { class: "err", hidden: true });
  const budgetForm = el("form", { class: "form", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const name = bName.value.trim();
    const limit = cleanAmount(bLimit.value.replace(/[,٬\s]/g, ""));
    if (!name || !limit) { bErr.hidden = false; bErr.textContent = !name ? "اكتب اسم للميزانية." : "اكتب ميزانية الشهر بالأرقام، مثل 8000."; return; }
    bErr.hidden = true;
    try { await S.store.updateBudget(S.budgetId, { name, monthlyLimit: limit }); toast("انحفظ."); }
    catch (ex) { console.error(ex); toast("ما انحفظ. جرّب مرة ثانية."); }
  } },
    el("div", { class: "field" }, el("label", { for: "b-name" }, "اسم الميزانية"), bName),
    el("div", { class: "field" }, el("label", { for: "b-limit" }, "ميزانية الشهر (ر.س)"), bLimit, el("p", { class: "hint" }, "تغييرها يغيّر المسموح لكل يوم من اليوم وطالع.")),
    bErr,
    el("div", {}, el("button", { class: "btn", type: "submit" }, "احفظ")));

  // My name
  const myIn = el("input", { class: "input", id: "me-name", maxlength: "40", value: myName });
  const meForm = el("form", { class: "form", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const n = myIn.value.trim();
    if (!n) return myIn.focus();
    try { await S.store.renameMe(S.budgetId, n); S.profile = { ...S.profile, name: n }; toast("انحفظ اسمك."); }
    catch (ex) { console.error(ex); toast("ما انحفظ. جرّب مرة ثانية."); }
  } }, el("div", { class: "field" }, el("label", { for: "me-name" }, "اسمك في الميزانية"), myIn), el("div", {}, el("button", { class: "btn", type: "submit" }, "احفظ الاسم")));

  const leaveBox = el("div", { class: "confirm", hidden: true },
    el("p", {}, isLive ? "بتطلع من الميزانية وما تشوف مصاريفها. مصاريفك اللي سجلتها تبقى للعائلة. تقدر ترجع برابط دعوة جديد." : "بتنمسح ميزانية التجربة وكل أمثلتها من هذا الجهاز."),
    el("div", { class: "row-actions" },
      el("button", { class: "btn btn--danger", type: "button", onclick: async () => {
        try { S.unsub.forEach((u) => u && u()); await S.store.leaveBudget(S.budgetId); S.budgetId = null; S.profile = { ...S.profile, budgetId: null }; location.hash = ""; renderWelcome(); }
        catch (ex) { console.error(ex); toast("ما قدرنا. جرّب مرة ثانية."); }
      } }, "إيه، أطلع"),
      el("button", { class: "btn btn--quiet", type: "button", onclick: () => { leaveBox.hidden = true; } }, "لا")));

  return el("div", { class: "stack-page" },
    el("section", { class: "card invite", "aria-labelledby": "inv-h" },
      el("h1", { id: "inv-h", style: "font-size: var(--text-2xl)" }, "ادعُ العائلة"),
      el("p", {}, "أرسل هذا الرابط لأي أحد بالبيت. يفتحه، يكتب اسمه، ويصير يشوف الميزانية ويسجّل مصاريفه."),
      el("p", { class: "invite__link" }, link),
      el("div", { class: "row-actions" },
        copyBtn,
        el("a", { class: "btn", href: `https://wa.me/?text=${encodeURIComponent(waText)}`, target: "_blank", rel: "noopener" }, icon("i-chat"), "أرسل بالواتساب")),
      isLive ? el("p", { class: "soft small" }, "أي أحد معه الرابط يقدر ينضم، فأرسله لأهل البيت بس.")
        : el("p", { class: "soft small" }, "في وضع التجربة الرابط ما يشتغل لغيرك. يشتغل بعد ربط Firebase (الخطوات في docs/setup.md).")),
    membersTile(),
    forTile(),
    fixedTile(),
    catsTile(),
    el("section", { class: "tile", "aria-labelledby": "set-h" }, el("h2", { id: "set-h" }, "الميزانية"), budgetForm),
    el("section", { class: "tile", "aria-labelledby": "acc-h" }, el("h2", { id: "acc-h" }, "أنت"), meForm,
      el("div", {}, el("button", { class: "btn", type: "button", onclick: () => { location.hash = "#home"; setTimeout(startTour, 300); } }, "شرح التطبيق مرة ثانية")),
      el("div", {}, el("button", { class: "btn btn--danger", type: "button", onclick: () => { leaveBox.hidden = false; } }, isLive ? "اطلع من الميزانية" : "امسح التجربة وابدأ من جديد")),
      leaveBox),
  );
}

/* -------------------------------------------------------- first-time tour */

const TOUR_KEY = "weinrahat.tour.v1";
const TOUR = [
  { sel: ".hero", title: "هذا أهم رقم", text: "كم تقدرون تصرفون اليوم. نقسم اللي باقي من ميزانية الشهر على الأيام الباقية، فيتحدث كل يوم." },
  { sel: ".tab--add", title: "سجّل أي مصروف", text: "اضغط هنا، اكتب المبلغ، واختر وين راح. ثلاث ضغطات وخلاص." },
  { sel: "#where-h", box: (n) => n.closest(".tile"), title: "وين راحت الفلوس؟", text: "هنا تشوفون أكثر شي تصرفون عليه هالشهر، وكم أخذ من المصروف." },
  { sel: '.tab[data-route="family"]', title: "ادعُ العائلة", text: "من هنا ترسل رابط الدعوة بالواتساب، وكل واحد يسجّل مصاريفه من جواله وتشوفونها كلكم." },
];
let tour = null;

function tourSeen() { try { return localStorage.getItem(TOUR_KEY) === "1"; } catch { return true; } }
function markTourSeen() { try { localStorage.setItem(TOUR_KEY, "1"); } catch {} }
function maybeTour() { if (!tour && !tourSeen() && !sheet) setTimeout(() => { if (route() === "home" && !tour && !tourSeen()) startTour(); }, 500); }

function startTour() {
  if (tour) return;
  const catcher = el("div", { class: "tour-catcher" });
  const ring = el("div", { class: "tour-ring", "aria-hidden": "true" });
  const count = el("p", { class: "tour-count" });
  const title = el("h2", { class: "tour-title", id: "tour-title" });
  const text = el("p", { class: "tour-text" });
  const dots = el("div", { class: "tour-dots", "aria-hidden": "true" }, TOUR.map(() => el("i")));
  const next = el("button", { class: "btn btn--primary", type: "button", onclick: () => go(tour.i + 1) });
  const skip = el("button", { class: "btn btn--quiet", type: "button", onclick: endTour }, "تخطَّ");
  const card = el("div", { class: "tour-card", role: "dialog", "aria-modal": "true", "aria-labelledby": "tour-title",
    onkeydown: (e) => { if (e.key === "Escape") endTour(); } },
    count, title, text, el("div", { class: "tour-foot" }, dots, el("div", { class: "tour-btns" }, skip, next)));
  document.body.append(catcher, ring, card);
  tour = { i: 0, catcher, ring, card, raf: 0 };

  const target = () => {
    const step = TOUR[tour.i];
    const n = document.querySelector(step.sel);
    return n && step.box ? step.box(n) : n;
  };
  const place = () => {
    if (!tour) return;
    const n = target();
    if (n) {
      const r = n.getBoundingClientRect();
      const pad = 8;
      const radius = parseFloat(getComputedStyle(n).borderTopLeftRadius) || 14;
      Object.assign(ring.style, { width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px", transform: `translate(${r.left - pad}px, ${r.top - pad}px)`, borderRadius: radius + pad + "px" });
      const x1 = r.left - pad, y1 = r.top - pad, x2 = r.right + pad, y2 = r.bottom + pad;
      tour.catcher.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x1}px ${y1}px, ${x2}px ${y1}px, ${x2}px ${y2}px, ${x1}px ${y2}px, ${x1}px ${y1}px)`;
      const cw = card.offsetWidth, ch = card.offsetHeight, vw = innerWidth, vh = innerHeight, gap = 10;
      const below = y2 + gap, above = y1 - gap - ch;
      const top = below + ch <= vh - 8 ? below : above >= 8 ? above : vh - ch - 8;
      const left = Math.min(Math.max(12, r.left + r.width / 2 - cw / 2), vw - cw - 12);
      card.style.transform = `translate(${left}px, ${top}px)`;
    }
    tour.raf = requestAnimationFrame(place);
  };
  const go = (i) => {
    if (i >= TOUR.length) return endTour();
    tour.i = i;
    const step = TOUR[i];
    count.textContent = `${i + 1} من ${TOUR.length}`;
    title.textContent = step.title;
    text.textContent = step.text;
    next.textContent = i === TOUR.length - 1 ? "يلا نبدأ" : "التالي";
    [...dots.children].forEach((d, k) => d.classList.toggle("on", k === i));
    const n = target();
    if (n && !n.closest(".topbar")) {
      const r = n.getBoundingClientRect();
      if (r.top < 70 || r.bottom > innerHeight - 90) n.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    card.classList.remove("in"); void card.offsetWidth; card.classList.add("in");
    next.focus();
  };
  tour.raf = requestAnimationFrame(place);
  go(0);
}

function endTour() {
  if (!tour) return;
  cancelAnimationFrame(tour.raf);
  tour.catcher.remove(); tour.ring.remove(); tour.card.remove();
  tour = null;
  markTourSeen();
  window.scrollTo({ top: 0 });
}

// Where the money went by person it was for ("for the house" vs each member).
function forTile() {
  const cur = monthInfo(0);
  const list = txIn(cur.key);
  const tagged = list.some((t) => t.forWho);
  const totals = new Map([["", 0]]);
  for (const t of list) totals.set(t.forWho || "", (totals.get(t.forWho || "") || 0) + Number(t.amount));
  const rows = [...totals.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const nameOf = (k) => (k ? memberName(k, list.find((t) => t.forWho === k)?.forName) : "البيت كله");
  return el("section", { class: "tile", "aria-labelledby": "for-h" },
    el("div", { class: "tile__head" }, el("h2", { id: "for-h" }, "لمين راحت؟"), el("span", { class: "soft small" }, `شهر ${cur.name}`)),
    !tagged ? el("p", { class: "muted" }, "لما تسجّلون مصروف، اختاروا «لمين؟» (مثلاً لفهد أو للبيت كله)، ويبان هنا كم راح لكل واحد.") : null,
    rows.length ? el("ul", { class: "people" }, rows.map(([k, amt]) => el("li", { class: "person" },
      k ? el("span", { class: "avatar", "aria-hidden": "true", style: `background: oklch(88% 0.06 ${hueOf(k)}); color: oklch(32% 0.07 ${hueOf(k)})` }, initial(nameOf(k)))
        : el("span", { class: "avatar", "aria-hidden": "true" }, icon("i-home")),
      el("span", { class: "cat__name" }, nameOf(k)),
      el("span", { class: "cat__amt" }, money(amt, { whole: true })),
      el("span", { class: "cat__bar", "aria-hidden": "true" }, el("span", { style: `transform: scaleX(${amt / max})` }))))) : null);
}

/* ------------------------------------------------------ fixed monthly */

const fixedItems = () => (Array.isArray(S.budget?.fixed) ? S.budget.fixed : [])
  .filter((f) => f && typeof f.id === "string" && Number(f.amount) > 0 && !f.archived);

// Records this month's fixed expenses once their day comes. The tx id is fixed per item and month,
// so two phones opening at once still make one entry; the log stops a deleted one coming back.
const fixedBusy = new Set();
function ensureFixed() {
  if (!S.loaded.budget || !S.loaded.tx) return;
  const cur = monthInfo(0);
  const day = new Date().getDate();
  const log = S.budget.fixedLog || {};
  for (const f of fixedItems()) {
    const key = `${f.id}_${cur.key}`;
    const d = Math.min(28, Math.max(1, Number(f.day) || 1));
    if (fixedBusy.has(key) || (log[f.id] || "") >= cur.key || day < d) continue;
    if (S.tx.some((t) => t.fixedId === f.id && t.date.startsWith(cur.key))) continue;
    fixedBusy.add(key);
    const tx = { amount: Number(f.amount), cat: String(f.cat || "other"), date: `${cur.key}-${pad(d)}`, byName: f.byName || "", setByUid: f.byUid || "", fixedId: f.id };
    if (f.note) tx.note = f.note;
    if (f.forWho) { tx.forWho = f.forWho; tx.forName = f.forName || ""; }
    S.store.addFixedTx(S.budgetId, "fx_" + key, tx, f.id, cur.key).catch((e) => console.warn("fixed", e?.code || e));
  }
}

function fixedTile() {
  const items = fixedItems();
  const stop = async (f, on) => {
    const next = (S.budget.fixed || []).map((x) => (x.id === f.id ? { ...x, archived: on } : x));
    try {
      await S.store.setFixed(S.budgetId, next);
      if (on) toast(`وقّفنا «${f.note || catOf(f.cat).name}». اللي انسجل قبل يبقى.`, { label: "تراجع", fn: () => stop(f, false) }, 6000);
    } catch (ex) { console.error(ex); toast("ما انحفظ. جرّب مرة ثانية."); }
  };
  const total = items.reduce((a, f) => a + Number(f.amount), 0);
  return el("section", { class: "tile", "aria-labelledby": "fixed-h" },
    el("div", { class: "tile__head" }, el("h2", { id: "fixed-h" }, "مصاريف ثابتة كل شهر"),
      items.length ? el("span", { class: "soft small" }, `${moneyText(total)} بالشهر`) : null),
    items.length
      ? el("ul", { class: "txs" }, items.map((f) => el("li", { class: "tx tx--cat" },
          catIcon(f.cat),
          el("span", { class: "tx__main" }, el("span", { class: "tx__title" }, f.note || catOf(f.cat).name),
            el("span", { class: "tx__meta" }, el("span", {}, [`${moneyText(f.amount)}، يوم ${f.day} من كل شهر`, f.forWho ? `، لـ ${memberName(f.forWho, f.forName)}` : ""].join("")))),
          f.byUid === me()
            ? el("button", { class: "icon-btn", type: "button", "aria-label": `وقّف ${f.note || catOf(f.cat).name}`, onclick: () => stop(f, true) }, icon("i-trash"))
            : el("span", { class: "icon-btn icon-btn--lock", title: `أضافه ${memberName(f.byUid, f.byName)}`, "aria-hidden": "true" }, icon("i-lock")))))
      : el("p", { class: "muted" }, "الإيجار، فلوس الأهل، الفواتير… سجّلوها مرة، وتنسجل لحالها كل شهر في يومها عشان ما تنسونها."),
    el("div", {}, el("button", { class: "btn", type: "button", onclick: () => openAdd({ repeat: true }) }, icon("i-plus"), "أضف مصروف ثابت")),
  );
}

/* ------------------------------------------------------- category editor */

// Form for a new category: a name and a picture. Used inside a sheet.
function catEditor(onSaved, onCancel) {
  const hue = nextHue();
  let pic = "flower";
  const nameIn = el("input", { class: "input", id: "c-name", maxlength: "24", autocomplete: "off", placeholder: "مثال: ورد", "aria-describedby": "c-err" });
  const err = el("p", { class: "err", id: "c-err", hidden: true });
  const prevIcon = el("span", { class: "cat__icon cat__icon--big", style: `background: oklch(80% 0.075 ${hue})` }, icon("c-" + pic));
  const prevName = el("span", { class: "cat-preview__name" }, "اسم النوع");
  const syncPreview = () => {
    prevIcon.replaceChildren(icon("c-" + pic));
    prevName.textContent = nameIn.value.trim() || "اسم النوع";
  };
  nameIn.addEventListener("input", syncPreview);
  const taken = (n) => [...BASE, ...customCats().filter((c) => !c.archived)].some((c) => sameName(c.name, n));

  const pics = el("div", { class: "pic-pick", role: "radiogroup", "aria-label": "صورة النوع" }, ICONS.map((id, i) => el("label", {},
    el("input", { type: "radio", name: "pic", value: id, checked: id === pic, "aria-label": `صورة ${i + 1}`, onchange: () => { pic = id; syncPreview(); } }),
    el("span", { class: "cat__icon", style: `background: color-mix(in oklab, oklch(80% 0.075 ${hue}) 55%, var(--color-paper-2))` }, icon("c-" + id)))));
  const setPic = (id) => { pic = id; const r = pics.querySelector(`input[value="${id}"]`); if (r) r.checked = true; syncPreview(); };

  const ideas = IDEAS.filter(([n]) => !taken(n));
  const save = el("button", { class: "btn btn--primary btn--block", type: "submit" }, "أضف النوع");

  return el("form", { class: "sheet__in", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const name = nameIn.value.replace(/\s+/g, " ").trim();
    err.hidden = true;
    if (!name) { err.hidden = false; err.textContent = "اكتب اسم للنوع، مثل «ورد»."; return nameIn.focus(); }
    if (taken(name)) { err.hidden = false; err.textContent = "هذا النوع موجود. اختره من القائمة."; return nameIn.focus(); }
    save.disabled = true; save.textContent = "لحظة…";
    const cat = { id: "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, icon: pic, hue };
    try {
      await S.store.addCat(S.budgetId, cat);
      toast(`انضاف نوع «${name}» للعائلة كلها.`);
      onSaved({ ...cat, color: `oklch(80% 0.075 ${hue})`, custom: true });
    } catch (ex) {
      console.error(ex);
      save.disabled = false; save.textContent = "أضف النوع";
      err.hidden = false; err.textContent = "ما انحفظ. تأكد من الإنترنت وجرّب مرة ثانية.";
    }
  } },
    el("div", { class: "sheet__head" },
      el("h2", { id: "cat-h", style: "font-size: var(--text-2xl)" }, "نوع جديد"),
      el("button", { class: "icon-btn", type: "button", "aria-label": "رجوع", onclick: onCancel }, icon("i-x"))),
    el("div", { class: "cat-preview", "aria-hidden": "true" }, prevIcon, prevName),
    el("div", { class: "field" }, el("label", { for: "c-name" }, "اسم النوع"), nameIn, err,
      ideas.length ? el("div", { class: "filters", role: "group", "aria-label": "أفكار" }, ideas.map(([n, ic]) =>
        el("button", { class: "chip", type: "button", onclick: () => { nameIn.value = n; setPic(ic); err.hidden = true; } }, icon("c-" + ic), n))) : null),
    el("fieldset", { class: "field" }, el("legend", {}, "اختر صورة"), pics),
    el("p", { class: "hint" }, "النوع يظهر لكل العائلة، وتقدرون تشيلونه بعدين من صفحة «العائلة»."),
    save,
  );
}

function openCatSheet() {
  if (!S.budgetId || sheet) return;
  lastFocus = document.activeElement;
  sheet = el("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": "cat-h", onkeydown: trapKeys }, catEditor(closeAdd, closeAdd));
  $("#scrim").hidden = false;
  document.body.append(sheet);
  document.body.style.overflow = "hidden";
  sheet.querySelector("input").focus();
}

function catsTile() {
  const mine = customCats().filter((c) => !c.archived);
  const used = byCat(txIn(monthInfo(0).key));
  const archive = async (c, on) => {
    const next = (S.budget.cats || []).map((x) => (x.id === c.id ? { ...x, archived: on } : x));
    try {
      await S.store.setCats(S.budgetId, next);
      if (on) toast(`شلنا «${c.name}» من القائمة. مصاريفه القديمة باقية.`, { label: "تراجع", fn: () => archive(c, false) }, 6000);
    } catch (ex) { console.error(ex); toast("ما انحفظ. جرّب مرة ثانية."); }
  };
  return el("section", { class: "tile", "aria-labelledby": "cats-h" },
    el("div", { class: "tile__head" }, el("h2", { id: "cats-h" }, "أنواع المصاريف"), el("span", { class: "soft small" }, "اللي أضفتوها")),
    mine.length
      ? el("ul", { class: "txs" }, mine.map((c) => el("li", { class: "tx tx--cat" },
          catBadge(c),
          el("span", { class: "tx__main" }, el("span", { class: "tx__title" }, c.name),
            el("span", { class: "tx__meta" }, used.get(c.id) ? `هالشهر ${moneyText(used.get(c.id))}` : "ما انصرف عليه هالشهر")),
          el("button", { class: "icon-btn", type: "button", "aria-label": `شيل نوع ${c.name}`, onclick: () => archive(c, true) }, icon("i-trash")))))
      : el("p", { class: "muted" }, "أي شي تصرفون عليه وما له نوع (ورد، فلوس للأهل، صدقة…) أضيفوه هنا، ويظهر لكل العائلة."),
    el("div", {}, el("button", { class: "btn", type: "button", onclick: openCatSheet }, icon("i-plus"), "أضف نوع")),
  );
}

/* ------------------------------------------------------------ add sheet */

let sheet = null, lastFocus = null;

// Opens the expense sheet. Called with nothing (or a click event) for a new expense,
// { edit: tx } to fix one, or { repeat: true } to start a fixed monthly expense.
function openAdd(opts) {
  if (!S.budgetId || sheet) return;
  const o = opts && !(opts instanceof Event) ? opts : {};
  const edit = o.edit || null;
  if (edit && !canTouch(edit)) return notYours(edit);
  lastFocus = document.activeElement;
  const today = ymd(new Date());
  const yesterday = ymd(new Date(Date.now() - 864e5));
  let date = edit ? edit.date : today;
  let dupOk = false;

  const amount = el("input", { class: "input num", id: "a-amount", inputmode: "decimal", autocomplete: "off", placeholder: "0", "aria-describedby": "a-amount-err", value: edit ? String(edit.amount) : null });
  const amountErr = el("p", { class: "err", id: "a-amount-err", hidden: true }, "اكتب المبلغ بالأرقام.");
  const catErr = el("p", { class: "err", id: "a-cat-err", hidden: true }, "اختر وين راح المبلغ.");
  const note = el("input", { class: "input", id: "a-note", maxlength: "80", placeholder: "مثال: عشاء من البيك", value: edit?.note || null });
  const dateIn = el("input", { class: "input num", id: "a-date", type: "date", max: today, value: date, style: "max-width: 12rem", onchange: () => { date = dateIn.value || today; syncDate(); resetDup(); } });
  const dayBtns = [[today, "اليوم"], [yesterday, "أمس"]].map(([v, label]) =>
    el("button", { class: "chip", type: "button", "aria-pressed": String(date === v), onclick: () => { date = v; dateIn.value = v; syncDate(); resetDup(); } }, label));
  const syncDate = () => {
    dayBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(date === [today, yesterday][i])));
    repeatHint.textContent = `ينسجل لحاله يوم ${Math.min(28, Number(date.slice(8)))} من كل شهر، وتقدرون توقفونه من صفحة «العائلة».`;
  };
  const saveLabel = edit ? "احفظ التعديل" : "احفظ المصروف";
  const save = el("button", { class: "btn btn--primary btn--block", type: "submit" }, saveLabel);

  // Category grid (an archived category stays available when fixing an old expense).
  const catLabel = (c) => el("label", {}, el("input", { type: "radio", name: "cat", value: c.id, checked: edit?.cat === c.id }), catBadge(c), c.name);
  const cats = pickerCats();
  if (edit && !cats.some((c) => c.id === edit.cat)) cats.splice(cats.length - 1, 0, catOf(edit.cat));
  const newBtn = el("button", { class: "cat-new", type: "button", onclick: () => {
    // Swap the sheet to the category form; come back with the new one ticked.
    const back = () => { sheet.replaceChildren(form); sheet.setAttribute("aria-labelledby", "add-h"); };
    sheet.replaceChildren(catEditor((cat) => {
      back();
      const lbl = catLabel(cat);
      (catGrid.querySelector('input[value="other"]')?.closest("label") || newBtn).before(lbl);
      const r = lbl.querySelector("input"); r.checked = true; r.focus(); catErr.hidden = true; resetDup();
    }, () => { back(); newBtn.focus(); }));
    sheet.setAttribute("aria-labelledby", "cat-h");
    sheet.querySelector("input").focus();
  } }, el("span", { class: "cat__icon cat__icon--new" }, icon("i-plus")), "نوع جديد");
  const catGrid = el("div", { class: "cat-pick", onchange: () => resetDup() }, cats.map(catLabel), newBtn);

  // For whom: the whole house, or one person.
  const forNow = edit?.forWho || "";
  const forOpts = [["", "البيت كله"], ...S.members.map((m) => [m.id, m.id === me() ? `${m.name} (أنا)` : m.name])];
  const forPick = el("div", { class: "filters for-pick" }, forOpts.map(([v, label]) =>
    el("label", { class: "chip" }, el("input", { type: "radio", name: "for", value: v, checked: v === forNow }), label)));

  // Fixed monthly expense (new expenses only).
  const repeat = el("input", { type: "checkbox", id: "a-repeat", checked: !!o.repeat });
  const repeatHint = el("p", { class: "hint", id: "a-repeat-hint" });
  const repeatBox = edit ? null : el("div", { class: "field" },
    el("label", { class: "check", for: "a-repeat" }, repeat, el("span", {}, "يتكرر كل شهر (مثل الإيجار أو فلوس الأهل)")), repeatHint);

  // Same amount, same day already recorded? Ask before counting it twice.
  const dupBox = el("div", { class: "confirm dup", role: "alert", hidden: true });
  const resetDup = () => { dupOk = false; dupBox.hidden = true; };
  amount.addEventListener("input", resetDup);
  const findDup = (amt, cat) => {
    const same = visibleTx().filter((t) => t.id !== edit?.id && t.date === date && Math.abs(Number(t.amount) - amt) < 0.005);
    return same.find((t) => t.cat === cat) || same[0] || null;
  };
  const showDup = (t) => {
    const who = t.byUid === me() ? "أنت سجّلت" : `${memberName(t.byUid, t.byName)} سجّل`;
    const when = t.date === today ? "اليوم" : t.date === yesterday ? "أمس" : dayFmt.format(parseYmd(t.date));
    dupBox.replaceChildren(
      el("p", {}, el("b", {}, "انتبه: "), `${who} ${moneyText(t.amount)} على «${catOf(t.cat).name}» ${when}${t.note ? ` (${t.note})` : ""}. هو نفس المصروف؟`),
      el("div", { class: "row-actions" },
        el("button", { class: "btn btn--primary", type: "button", onclick: () => { closeAdd(); toast("تمام، ما سجّلناه مرتين."); } }, "إيه نفسه، لا تسجّله"),
        el("button", { class: "btn", type: "button", onclick: () => { dupOk = true; form.requestSubmit(); } }, "لا، مصروف ثاني")));
    dupBox.hidden = false;
    dupBox.scrollIntoView({ block: "nearest", behavior: "smooth" });
    dupBox.querySelector("button").focus();
  };

  const form = el("form", { class: "sheet__in", novalidate: true, onsubmit: async (e) => {
    e.preventDefault();
    const raw = amount.value.replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[٫]/g, ".").replace(/[,٬\s]/g, "");
    const amt = cleanAmount(raw);
    const cat = form.querySelector("input[name=cat]:checked")?.value;
    amountErr.hidden = !!amt; amount.setAttribute("aria-invalid", String(!amt));
    catErr.hidden = !!cat;
    if (!amt) return amount.focus();
    if (!cat) return form.querySelector("input[name=cat]").focus();
    const changedMoney = !edit || amt !== Number(edit.amount) || date !== edit.date;
    const dup = changedMoney && !dupOk ? findDup(amt, cat) : null;
    if (dup) return showDup(dup);

    const forWho = form.querySelector("input[name=for]:checked")?.value || "";
    const myName = memberName(me(), S.profile?.name);
    const text = note.value.trim();
    save.disabled = true; save.textContent = "لحظة…";
    try {
      if (edit) {
        await S.store.updateTx(S.budgetId, edit.id, {
          amount: amt, cat, date, note: text, forWho, forName: forWho ? memberName(forWho) : "",
          editedByUid: me(), editedByName: myName,
        });
        closeAdd();
        toast("انحفظ التعديل.");
      } else {
        const tx = { amount: amt, cat, date, byName: myName };
        if (text) tx.note = text;
        if (forWho) { tx.forWho = forWho; tx.forName = memberName(forWho); }
        if (repeat.checked) {
          const item = { id: "f" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), amount: amt, cat,
            day: Math.min(28, Number(date.slice(8))), byUid: me(), byName: myName };
          if (text) item.note = text;
          if (forWho) { item.forWho = forWho; item.forName = tx.forName; }
          tx.fixedId = item.id;
          await S.store.addFixed(S.budgetId, item, date.slice(0, 7));
        }
        await S.store.addTx(S.budgetId, tx);
        closeAdd();
        toast(repeat.checked ? `انضاف ${moneyText(amt)}، وبينسجل كل شهر يوم ${Math.min(28, Number(date.slice(8)))}.` : `انضاف ${moneyText(amt)} على ${catOf(cat).name}`);
      }
    } catch (ex) {
      console.error(ex);
      save.disabled = false; save.textContent = saveLabel;
      toast("ما انحفظ. تأكد من الإنترنت وجرّب مرة ثانية.");
    }
  } },
    el("div", { class: "sheet__head" },
      el("h2", { id: "add-h", style: "font-size: var(--text-2xl)" }, edit ? "عدّل المصروف" : o.repeat ? "مصروف ثابت كل شهر" : "مصروف جديد"),
      el("button", { class: "icon-btn", type: "button", "aria-label": "سكّر", onclick: closeAdd }, icon("i-x"))),
    edit ? el("p", { class: "soft small" }, `سجّله ${memberName(edit.byUid, edit.byName)}${edit.editedByName ? `، وآخر من عدّله ${edit.editedByName}` : ""}.`) : null,
    el("div", { class: "field" }, el("label", { for: "a-amount" }, "كم؟"),
      el("div", { class: "amount-wrap" }, amount, el("span", { class: "unit" }, "ر.س")), amountErr),
    el("fieldset", { class: "field", "aria-describedby": "a-cat-err" }, el("legend", {}, "وين راح؟"), catGrid, catErr),
    el("fieldset", { class: "field" }, el("legend", {}, "لمين؟"), forPick),
    el("div", { class: "field" }, el("label", { for: "a-note" }, "ملاحظة (اختياري)"), note),
    el("div", { class: "field" }, el("span", { class: "small", style: "font-weight:700" }, "متى؟"),
      el("div", { class: "seg" }, dayBtns, el("label", { for: "a-date", class: "visually-hidden" }, "تاريخ ثاني"), dateIn)),
    repeatBox,
    dupBox,
    save,
  );
  syncDate();

  sheet = el("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-labelledby": "add-h", onkeydown: trapKeys }, form);
  $("#scrim").hidden = false;
  document.body.append(sheet);
  document.body.style.overflow = "hidden";
  amount.focus();
}

function closeAdd() {
  if (!sheet) return;
  sheet.remove(); sheet = null;
  $("#scrim").hidden = true;
  document.body.style.overflow = "";
  lastFocus?.focus?.();
}

function trapKeys(e) {
  if (e.key === "Escape") { e.preventDefault(); return closeAdd(); }
  if (e.key !== "Tab") return;
  const f = [...sheet.querySelectorAll("button, input, select, textarea, a[href]")].filter((n) => !n.disabled && n.offsetParent !== null);
  const radios = new Set();
  const focusables = f.filter((n) => { if (n.type !== "radio") return true; if (radios.has(n.name)) return false; radios.add(n.name); return true; });
  const first = focusables[0], last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

$("#scrim").addEventListener("click", closeAdd);
document.addEventListener("click", (e) => { if (e.target.closest("[data-action=add]")) openAdd(); });

boot();
