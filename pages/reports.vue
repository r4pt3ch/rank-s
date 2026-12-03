<script setup>
const { gymDateTime, gymDate, gymTime, offset } = useGymTime();
const route = useRoute();
const view = ref(route.query.view ? String(route.query.view) : "goers"); // 'goers' | 'checkin' | 'inventory' | 'membership' | 'registered' | 'remittance' | 'expenses'
const period = ref("daily");
const customStart = ref("");
const customEnd = ref("");
const { data, pending, error: fetchError } = await useFetch("/api/reports", {
  query: { period, start: customStart, end: customEnd },
});

// Member analytics — own filter separate from the revenue period selector
const analyticsYear  = ref(new Date().getFullYear());
const analyticsMonth = ref("");
const analyticsSearch = ref("");
const analyticsTierFilter = ref("all"); // 'all' | 'walkin' | 'regular' | 'elite' | 'none'
const analyticsSort = ref("joinDate-desc"); // joinDate-desc | joinDate-asc | name | purchases | streak
const expandedMember = ref(null);
const { data: analytics, pending: analyticsPending } = await useFetch("/api/member-analytics", {
  query: { year: analyticsYear, month: analyticsMonth },
  watch: [analyticsYear, analyticsMonth],
});

const TIER_LABELS_MAP = { walkin: "Walk-In (Rank F)", regular: "Regular (Rank E–A)", elite: "Elite (Rank S)", none: "No membership" };
const DURATION_LABELS_MAP = { weekly: "Weekly", monthly: "Monthly", quarterly: "3 Months", sixmonth: "6 Months", annual: "Annual" };

function membershipLabel(m) {
  if (!m.currentTier || !m.currentDuration) return "No membership";
  const tier = TIER_LABELS_MAP[m.currentTier] || m.currentTier;
  const dur = DURATION_LABELS_MAP[m.currentDuration] || m.currentDuration;
  const st = m.currentStudentType ? (m.currentStudentType === "student" ? " · Student" : " · Non-student") : "";
  return `${tier} · ${dur}${st}`;
}

const filteredAnalytics = computed(() => {
  let list = analytics.value?.members || [];
  const q = analyticsSearch.value.toLowerCase();
  if (q) list = list.filter((m) => m.name.toLowerCase().includes(q));
  if (analyticsTierFilter.value !== "all") {
    if (analyticsTierFilter.value === "none") {
      list = list.filter((m) => !m.currentTier);
    } else {
      list = list.filter((m) => m.currentTier === analyticsTierFilter.value);
    }
  }
  const s = analyticsSort.value;
  return [...list].sort((a, b) => {
    if (s === "joinDate-desc") return new Date(b.joinDate).getTime() - new Date(a.joinDate).getTime();
    if (s === "joinDate-asc")  return new Date(a.joinDate).getTime() - new Date(b.joinDate).getTime();
    if (s === "name")          return a.name.localeCompare(b.name);
    if (s === "purchases")     return b.totalPurchases - a.totalPurchases;
    if (s === "streak")        return b.longestStreak - a.longestStreak;
    return 0;
  });
});
const MONTHS = ["","Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function statusColor(s) { return s === "active" ? "#8ee0ab" : s === "expired" ? "#e88" : s === "paused" ? "#f3c44b" : "#7a8190"; }
function years() { const y = new Date().getFullYear(); return Array.from({ length: 6 }, (_, i) => y - i); }

const views = [
  { id: "goers",      label: "Gym goers" },
  { id: "checkinlist",label: "Check-in list" },
  { id: "checkin",    label: "Check-in sales" },
  { id: "inventory",  label: "Inventory & services" },
  { id: "membership", label: "Membership sales" },
  { id: "registered", label: "Registered members" },
  { id: "remittance", label: "Sales remittance" },
  { id: "expenses",   label: "Expenses" },
  { id: "voided",     label: "Voided" },
];
const periods = [
  { id: "daily",   label: "Daily" },
  { id: "weekly",  label: "Weekly" },
  { id: "monthly", label: "Monthly" },
  { id: "alltime", label: "All time" },
  { id: "custom",  label: "Custom range" },
];

function selectPeriod(id) {
  period.value = id;
  if (id === "custom" && !customStart.value) {
    const today = new Date(Date.now() + offset.value * 3600000).toISOString().slice(0, 10); // today in gym time
    customStart.value = today;
    customEnd.value = today;
  }
}

const rangeLabel = computed(() => {
  if (!data.value) return "";
  if (period.value === "alltime") return "All time";
  if (period.value === "custom") return `${customStart.value || "?"} – ${customEnd.value || "?"}`;
  const tz = offset.value;
  function localDate(d) {
    return new Date(new Date(d).getTime() + tz * 3600000).toISOString().slice(0, 10);
  }
  const start = localDate(data.value.range.start);
  const end = localDate(data.value.range.end);
  if (period.value === "daily") return start;
  return `${start} – ${end}`;
});

function periodSlug() {
  if (period.value === "custom") return `${customStart.value || "start"}_to_${customEnd.value || "end"}`;
  return period.value;
}

function downloadCSV(filename, rows) {
  const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function round2sum(list, key) {
  return Math.round(list.reduce((s, d) => s + (d[key] || 0), 0) * 100) / 100;
}
function salesBreakdown(d) {
  const parts = [];
  if (d.checkinSales) parts.push(`Check-in ${peso2(d.checkinSales)}`);
  if (d.inventorySales) parts.push(`Inventory ${peso2(d.inventorySales)}`);
  if (d.membershipSales) parts.push(`Membership ${peso2(d.membershipSales)}`);
  return parts.join(" · ");
}

function exportGoers() {
  if (!data.value) return;
  const g = data.value.gymGoers;
  const rows = [
    ["Rank S — Gym Goers", period.value, rangeLabel.value],
    [],
    ["Total check-ins", g.totalCheckins],
    ["Member visits", g.memberVisits],
    ["Walk-ins", g.walkinVisits],
    ["Unique members", g.uniqueMembers],
    ["Total sales", g.totalSales],
    [],
    ["Date", "Member visits", "Walk-ins", "Total check-ins", "Check-in fees", "Inventory & services", "Membership sales", "Total sales"],
    ...g.byDay.map((d) => [d.date, d.member, d.walkin, d.total, d.checkinSales, d.inventorySales, d.membershipSales, d.sales]),
    ["Total", g.memberVisits, g.walkinVisits, g.totalCheckins,
      round2sum(g.byDay, "checkinSales"), round2sum(g.byDay, "inventorySales"), round2sum(g.byDay, "membershipSales"), g.totalSales],
  ];
  downloadCSV(`rank-s-gym-goers-${periodSlug()}.csv`, rows);
}

function exportCheckin() {
  if (!data.value) return;
  const c = data.value.checkinSales;
  const rows = [
    ["Rank S — Check-in Sales", period.value, rangeLabel.value],
    [],
    ["Transactions", c.totalTransactions],
    ["Total revenue", c.totalRevenue],
    [],
    ["Member / Guest", "Fee Type", "Amount", "Date", "Time"],
    ...(c.transactions || []).map((t) => {
      const d = new Date(t.datetime);
      return [t.name, t.feeType, t.amount, gymDate(d), gymTime(d)];
    }),
  ];
  downloadCSV(`rank-s-checkin-sales-${periodSlug()}.csv`, rows);
}

function exportInventory() {
  if (!data.value) return;
  const inv = data.value.inventorySales;
  const rows = [
    ["Rank S — Inventory & Services", period.value, rangeLabel.value],
    [],
    ["Transactions", inv.totalTransactions],
    ["Items sold", inv.totalItemsSold],
    ["Total revenue", inv.totalRevenue],
    [],
    ["Client", "Items", "Amount", "Date", "Time"],
    ...(inv.transactions || []).map((t) => {
      const d = new Date(t.datetime);
      return [t.name, t.items.map((i) => `${i.name} x${i.qty}`).join("; "), t.total, gymDate(d), gymTime(d)];
    }),
  ];
  downloadCSV(`rank-s-inventory-services-${periodSlug()}.csv`, rows);
}

function exportMembership() {
  if (!data.value) return;
  const m = data.value.membershipSales;
  const rows = [
    ["Rank S — Membership Sales", period.value, rangeLabel.value],
    [],
    ["Memberships sold", m.totalSales],
    ["Total revenue", m.totalRevenue],
    [],
    ["Member", "Plan", "Amount", "Date", "Time"],
    ...(m.transactions || []).map((t) => {
      const d = new Date(t.datetime);
      return [t.name, t.plan, t.amount, gymDate(d), gymTime(d)];
    }),
  ];
  downloadCSV(`rank-s-membership-sales-${periodSlug()}.csv`, rows);
}

function exportSummary() {
  if (!data.value) return;
  const g = data.value.gymGoers;
  const c = data.value.checkinSales;
  const inv = data.value.inventorySales;
  const mem = data.value.membershipSales;
  const grandTotal = c.totalRevenue + inv.totalRevenue + mem.totalRevenue;
  const rows = [
    ["Rank S — Total Sales Summary", period.value, rangeLabel.value],
    [],
    ["Category", "Revenue"],
    ["Check-in fees", c.totalRevenue],
    ["Inventory & services", inv.totalRevenue],
    ["Membership sales", mem.totalRevenue],
    ["TOTAL", grandTotal],
    [],
    ["Gym goers", g.totalCheckins],
    ["Unique members", g.uniqueMembers],
  ];
  downloadCSV(`rank-s-summary-${periodSlug()}.csv`, rows);
}

function exportRegistered() {
  const list = filteredAnalytics.value;
  if (!list.length) return;
  const rows = [
    [`Rank S — Registered Members Analytics`, `${analyticsYear.value}${analyticsMonth.value ? `-${String(analyticsMonth.value).padStart(2,"0")}` : ""}`],
    [],
    ["Name", "Join Date", "Days Registered", "Total Plans Purchased", "Longest Streak", "Current Streak", "Status"],
    ...list.map((m) => [m.name, m.joinDate, m.daysRegistered, m.totalPurchases, m.longestStreak, m.currentStreak, m.membershipStatus]),
    [],
    ["--- Purchase detail ---"],
    ["Member", "Date", "Plan", "Amount"],
    ...list.flatMap((m) => m.purchases.map((p) => [m.name, p.date, p.plan, p.amount])),
  ];
  downloadCSV(`rank-s-member-analytics-${analyticsYear.value}.csv`, rows);
}

function exportCheckinList() {
  if (!data.value) return;
  const list = data.value.checkinList || [];
  const rows = [
    ["Rank S — Check-In List", period.value, rangeLabel.value],
    [],
    ["Name", "Type", "Tier", "Fee", "Services", "Date", "Time", "Notes"],
    ...list.map((c) => {
      const d = new Date(c.datetime);
      const notes = [c.duplicateVisit ? "repeat" : "", c.expiredBilling ? "expired billing" : "", c.voided ? "voided" : ""].filter(Boolean).join(", ");
      return [c.name, c.type, c.tier || "—", c.fee, c.servicesTotal, gymDate(d), gymTime(d), notes];
    }),
  ];
  downloadCSV(`rank-s-checkin-list-${periodSlug()}.csv`, rows);
}

function exportVoided() {
  if (!data.value) return;
  const v = data.value.voided;
  const rows = [
    ["Rank S — Voided Records", period.value, rangeLabel.value],
    [],
    ["Voided check-ins", v.totalVoidedCheckins],
    ["Voided transactions", v.totalVoidedReceipts],
    ["Total voided amount", v.totalVoidedAmount],
    [],
    ["--- Voided Check-ins ---"],
    ["Name", "Type", "Fee", "Check-in date", "Void reason"],
    ...v.checkins.map((c) => [c.name, c.type, c.fee, gymDateTime(c.datetime), c.voidReason || ""]),
    [],
    ["--- Voided Transactions ---"],
    ["Client", "Type", "Amount", "Sale date", "Void reason"],
    ...v.receipts.map((r) => [r.name, r.kind, r.total, gymDateTime(r.datetime), r.voidReason || ""]),
  ];
  downloadCSV(`rank-s-voided-${periodSlug()}.csv`, rows);
}

function exportRemittance() {
  if (!data.value?.remittance) return;
  const r = data.value.remittance;
  const rows = [
    ["Rank S — Sales Remittance", period.value, rangeLabel.value],
    [],
    ["Cash remitted", r.totalRemitted],
    ["E-payments", r.totalEpayments],
    ["Total collected (cash + e-payments)", r.totalCollected],
    ["Sales recorded in system", r.totalRecordedSales],
    ["Expenses paid from cash", r.totalExpensesCash || 0],
    ["Difference (collected + cash expenses - sales)", r.variance],
    ["Cash remittances saved", r.count],
    ["E-payments logged", r.epaymentCount],
    ["Days with sales but nothing collected", r.daysWithSalesNotRemitted],
    [],
    ["--- By day ---"],
    ["Date", "Cash remittances", "Cash remitted", "E-payments (count)", "E-payments", "Total collected", "Cash expenses", "Recorded sales", "Difference", "Status"],
    ...r.byDay.map((d) => [d.date, d.count, d.remitted, d.epayCount, d.epay, d.collected, d.expenses || 0, d.sales, d.variance, remitStatus(d).text]),
    [],
    ["--- E-payments by channel ---"],
    ["Channel", "Payments", "Amount"],
    ...r.epayByProvider.map((x) => [x.label, x.count, x.amount]),
    [],
    ["--- Denomination totals ---"],
    ["Denomination", "Type", "Pieces", "Amount"],
    ...r.denominations.filter((d) => d.count > 0).map((d) => [d.label, d.type, d.count, d.amount]),
    [],
    ["--- Remittance records ---"],
    ["Business date", "Saved at", "Saved by", "Bills", "Coins", "Total cash", "Breakdown", "Remarks", "Void status"],
    ...r.records.map((x) => [
      x.businessDate, gymDateTime(x.datetime, { year: "numeric" }), x.submittedBy, x.billsTotal, x.coinsTotal, x.totalCash,
      x.denominations.map((d) => `${d.type === "coin" ? "coin " : ""}${d.value}x${d.count}`).join(" | "),
      x.remarks, x.voidStatus === "pending" ? "Void pending" : x.voidStatus === "rejected" ? "Void rejected" : "",
    ]),
    [],
    ["--- E-payment records ---"],
    ["Business date", "Logged at", "Logged by", "Channel", "Amount", "Reference no.", "Payer name", "Sender number / account", "Notes", "Void status"],
    ...r.epayments.map((x) => [
      x.businessDate, gymDateTime(x.datetime, { year: "numeric" }), x.recordedBy, x.providerLabel, x.amount,
      x.referenceNo, x.payerName, x.senderAccount, x.notes, x.voidStatus === "pending" ? "Void pending" : x.voidStatus === "rejected" ? "Void rejected" : "",
    ]),
    [],
    ["--- Voided e-payments ---"],
    ["Business date", "Channel", "Amount", "Reference no.", "Payer name", "Void reason", "Approved by", "Voided at"],
    ...r.voidedEpayments.map((x) => [x.businessDate, x.providerLabel, x.amount, x.referenceNo, x.payerName, x.voidReason || "", x.voidReviewedBy || "", gymDateTime(x.voidReviewedAt, { year: "numeric" })]),
    [],
    ["--- Voided remittances ---"],
    ["Business date", "Saved by", "Total cash", "Void reason", "Approved by", "Voided at"],
    ...r.voided.map((x) => [x.businessDate, x.submittedBy, x.totalCash, x.voidReason || "", x.voidReviewedBy || "", gymDateTime(x.voidReviewedAt, { year: "numeric" })]),
  ];
  downloadCSV(`rank-s-sales-remittance-${periodSlug()}.csv`, rows);
}

function exportExpenses() {
  if (!data.value?.expenses) return;
  const x = data.value.expenses;
  const b = x.balance;
  const status = (v) => (v.voidStatus === "pending" ? "Void pending" : v.voidStatus === "rejected" ? "Void rejected" : "");
  const rows = [
    ["Rank S — Expenses & Cash on Hand", period.value, rangeLabel.value],
    [],
    ["Total expenses", x.total],
    ["Paid from cash on hand", x.totalCash],
    ["Paid outside the drawer", x.totalOther],
    ["Expenses logged", x.count],
    [],
    ["--- Cash on hand balance ---"],
    ["Sales recorded in system", b.sales],
    ["Less e-payments received", b.epayments],
    ["Cash sales", b.cashSales],
    ["Less expenses paid from cash", b.expensesCash],
    ["Expected cash on hand", b.expectedCash],
    ["Cash counted (remitted)", b.counted],
    ["Difference (counted - expected)", b.difference],
    ["Status", b.counted || !b.expectedCash ? diffText(b.difference) : "Not counted"],
    ["Days with activity but no cash count", b.daysNotCounted],
    [],
    ["--- By day ---"],
    ["Date", "Recorded sales", "E-payments", "Cash sales", "Expenses (cash)", "Expenses (not from drawer)", "Expected cash", "Cash counted", "Difference", "Status"],
    ...x.byDay.map((d) => [d.date, d.sales, d.epay, d.cashSales, d.expensesCash, d.expensesOther, d.expectedCash, d.counted, d.difference, balanceStatus(d).text]),
    [],
    ["--- By category ---"],
    ["Category", "Expenses", "Amount"],
    ...x.byCategory.map((c) => [c.label, c.count, c.amount]),
    [],
    ["--- Expense records ---"],
    ["Business date", "Logged at", "Logged by", "Category", "Description", "Amount", "Paid from", "Paid to", "Receipt / OR no.", "Void status"],
    ...x.records.map((v) => [
      v.businessDate, gymDateTime(v.datetime, { year: "numeric" }), v.recordedBy, v.categoryLabel, v.description, v.amount,
      v.paidFrom === "cash" ? "Cash on hand" : "Not from drawer", v.paidTo, v.receiptNo, status(v),
    ]),
    [],
    ["--- Voided expenses ---"],
    ["Business date", "Category", "Description", "Amount", "Void reason", "Approved by", "Voided at"],
    ...x.voided.map((v) => [v.businessDate, v.categoryLabel, v.description, v.amount, v.voidReason || "", v.voidReviewedBy || "", gymDateTime(v.voidReviewedAt, { year: "numeric" })]),
  ];
  downloadCSV(`rank-s-expenses-${periodSlug()}.csv`, rows);
}
function diffText(n) {
  return n === 0 ? "Balanced" : n > 0 ? "Over" : "Short";
}
function diffColor(n) {
  return n === 0 ? "#8ee0ab" : n > 0 ? "#f3c44b" : "#e88";
}
function signedPeso(n) {
  return (n > 0 ? "+" : n < 0 ? "−" : "") + peso2(Math.abs(n));
}
function balanceStatus(d) {
  if (!d.counts && (d.sales > 0 || d.expensesCash > 0)) return { text: "Not counted", color: "#e88" };
  return { text: diffText(d.difference), color: diffColor(d.difference) };
}
function categoryColor(key) {
  return expenseCategory(key).color;
}

function peso2(n) {
  return "₱" + Number(n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function remitStatus(d) {
  if (!d.count && !d.epayCount && d.sales > 0) return { text: "Not remitted", color: "#e88" };
  if (d.variance === 0) return { text: "Balanced", color: "#8ee0ab" };
  return d.variance > 0 ? { text: "Over", color: "#f3c44b" } : { text: "Short", color: "#e88" };
}
const expandedRemit = ref(null);
function epayColor(key) {
  return epayProvider(key).color;
}

function exportCurrent() {
  if (view.value === "goers") exportGoers();
  else if (view.value === "checkinlist") exportCheckinList();
  else if (view.value === "checkin") exportCheckin();
  else if (view.value === "inventory") exportInventory();
  else if (view.value === "registered") exportRegistered();
  else if (view.value === "voided") exportVoided();
  else if (view.value === "remittance") exportRemittance();
  else if (view.value === "expenses") exportExpenses();
  else exportMembership();
}

const grandTotal = computed(() => {
  if (!data.value) return 0;
  return (data.value.checkinSales?.totalRevenue || 0) +
         (data.value.inventorySales?.totalRevenue || 0) +
         (data.value.membershipSales?.totalRevenue || 0);
});

// Check-in list pagination
const CHECKIN_LIST_PER_PAGE = 25;
const checkinListPage = ref(1);
watch(() => data.value?.checkinList, () => { checkinListPage.value = 1; });
const totalCheckinListPages = computed(() => Math.max(1, Math.ceil((data.value?.checkinList?.length || 0) / CHECKIN_LIST_PER_PAGE)));
const pagedCheckinList = computed(() => {
  const start = (checkinListPage.value - 1) * CHECKIN_LIST_PER_PAGE;
  return (data.value?.checkinList || []).slice(start, start + CHECKIN_LIST_PER_PAGE);
});
const { user: currentUser } = useAuth();
const voidFor = ref(null);
const voidReason = ref("");
const voidError = ref("");
const reviewFor = ref(null);
const rejectionReason = ref("");
const { data: receiptVoidRequests, refresh: refreshVoids } = await useFetch("/api/receipt-void-requests");

async function submitReceiptVoid() {
  voidError.value = "";
  try {
    await $fetch(`/api/receipts/${voidFor.value.id}/void-request`, { method: "POST", body: { reason: voidReason.value } });
    voidFor.value = null;
    voidReason.value = "";
    await refreshVoids();
  } catch (e) { voidError.value = e.data?.statusMessage || "Could not submit void request."; }
}

async function reviewReceiptVoid(action) {
  await $fetch(`/api/receipts/${reviewFor.value.id}/void-review`, {
    method: "POST",
    body: { action, rejectionReason: rejectionReason.value },
  });
  reviewFor.value = null;
  rejectionReason.value = "";
  await refreshVoids();
}

function kindLabel(kind) {
  return kind === "visit" ? "Check-in fee" : kind === "membership" ? "Membership sale" : "Inventory / service";
}
</script>

<template>
  <div>
    <h1 style="font-size: 22px; font-weight: 800; margin: 0;">Reports</h1>
    <p style="font-size: 13.5px; color: #8a909b; margin: 6px 0 18px;">Gym attendance, check-in fees, inventory & services, and membership sales — with daily, weekly, monthly, or custom date ranges.</p>

    <!-- View tabs -->
    <div style="display: flex; gap: 6px; margin-bottom: 14px; flex-wrap: wrap;">
      <button
        v-for="v in views" :key="v.id"
        class="rs-btn-secondary"
        :style="{ background: view === v.id ? '#1c2128' : 'transparent', color: view === v.id ? '#5bb8f5' : '#aab0bb', borderColor: view === v.id ? '#2f8fd6' : '#2a2f38' }"
        @click="view = v.id">{{ v.label }}</button>
    </div>

    <!-- Period + export -->
    <div style="display: flex; gap: 6px; align-items: center; margin-bottom: 14px; flex-wrap: wrap;">
      <button
        v-for="p in periods" :key="p.id"
        class="rs-btn-secondary"
        style="padding: 7px 13px; font-size: 12px;"
        :style="{ background: period === p.id ? '#1c2128' : 'transparent', color: period === p.id ? '#5bb8f5' : '#aab0bb', borderColor: period === p.id ? '#2f8fd6' : '#2a2f38' }"
        @click="selectPeriod(p.id)">{{ p.label }}</button>
      <span v-if="period !== 'custom'" style="font-size: 12px; color: #7a8190; margin-left: 8px;">{{ rangeLabel }}</span>
      <div style="flex: 1;"></div>
      <button class="rs-btn-secondary" style="font-size:12px;" @click="exportSummary">Export summary</button>
      <button class="rs-btn-secondary" @click="exportCurrent">Export CSV</button>
    </div>

    <div v-if="period === 'custom'" style="display: flex; gap: 10px; align-items: center; margin-bottom: 22px;">
      <label style="font-size: 12px; color: #9aa1ab;">From</label>
      <input v-model="customStart" type="date" class="rs-input" style="width: 160px;" />
      <label style="font-size: 12px; color: #9aa1ab;">To</label>
      <input v-model="customEnd" type="date" class="rs-input" style="width: 160px;" />
      <span v-if="fetchError" style="font-size: 12px; color: #e88;">Invalid date range.</span>
    </div>

    <div v-if="pending" style="font-size: 13px; color: #5d6470; padding: 24px 0; text-align: center;">Loading report...</div>

    <!-- Total sales summary bar -->
    <template v-if="data && !pending">
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 22px; --rs-cols: 5;">
        <div class="rs-card" style="padding: 14px; border-color: #2f8fd6;">
          <div style="font-size: 11px; color: #5bb8f5; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Total sales</div>
          <div style="font-size: 22px; font-weight: 800; color: #5bb8f5;">₱{{ grandTotal.toLocaleString() }}</div>
        </div>
        <div class="rs-card" style="padding: 14px; cursor:pointer;" :style="{ borderColor: view==='checkin' ? '#2f8fd6' : '' }" @click="view='checkin'">
          <div style="font-size: 11px; color: #8a909b; margin-bottom: 6px;">Check-in fees</div>
          <div style="font-size: 20px; font-weight: 800;">₱{{ (data.checkinSales?.totalRevenue || 0).toLocaleString() }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">{{ data.checkinSales?.totalTransactions || 0 }} transactions</div>
        </div>
        <div class="rs-card" style="padding: 14px; cursor:pointer;" :style="{ borderColor: view==='inventory' ? '#2f8fd6' : '' }" @click="view='inventory'">
          <div style="font-size: 11px; color: #8a909b; margin-bottom: 6px;">Inventory & services</div>
          <div style="font-size: 20px; font-weight: 800;">₱{{ (data.inventorySales?.totalRevenue || 0).toLocaleString() }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">{{ data.inventorySales?.totalTransactions || 0 }} transactions</div>
        </div>
        <div class="rs-card" style="padding: 14px; cursor:pointer;" :style="{ borderColor: view==='membership' ? '#2f8fd6' : '' }" @click="view='membership'">
          <div style="font-size: 11px; color: #8a909b; margin-bottom: 6px;">Membership sales</div>
          <div style="font-size: 20px; font-weight: 800;">₱{{ (data.membershipSales?.totalRevenue || 0).toLocaleString() }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">{{ data.membershipSales?.totalSales || 0 }} sold</div>
        </div>
        <div class="rs-card" style="padding: 14px; cursor:pointer;" :style="{ borderColor: view==='goers' ? '#2f8fd6' : '' }" @click="view='goers'">
          <div style="font-size: 11px; color: #8a909b; margin-bottom: 6px;">Gym goers</div>
          <div style="font-size: 20px; font-weight: 800;">{{ data.gymGoers?.totalCheckins || 0 }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">{{ data.gymGoers?.uniqueMembers || 0 }} unique</div>
        </div>
      </div>
    </template>

    <!-- Gym goers view -->
    <template v-if="data && !pending && view === 'goers'">
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; margin-bottom: 18px;">
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Total check-ins</div><div style="font-size: 24px; font-weight: 800;">{{ data.gymGoers.totalCheckins }}</div></div>
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Member visits</div><div style="font-size: 24px; font-weight: 800;">{{ data.gymGoers.memberVisits }}</div></div>
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Walk-ins</div><div style="font-size: 24px; font-weight: 800;">{{ data.gymGoers.walkinVisits }}</div></div>
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Unique members</div><div style="font-size: 24px; font-weight: 800;">{{ data.gymGoers.uniqueMembers }}</div></div>
      </div>
      <div class="rs-card" style="padding: 0;">
        <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026; display:flex; justify-content:space-between; align-items:baseline; gap: 10px;">
          <span>Daily attendance</span>
          <span style="font-size: 12px; font-weight: 500; color: #7a8190;">{{ rangeLabel }} · with total sales per day</span>
        </div>
        <div v-if="!data.gymGoers.byDay.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No check-ins or sales in this period.</div>
        <div v-else-if="!data.gymGoers.totalCheckins && !data.gymGoers.totalSales" style="padding: 10px 18px; color: #5d6470; font-size: 12px; border-bottom: 1px solid #1c2026;">No check-ins or sales in this period.</div>
        <div v-else class="rs-table-scroll">
          <div style="min-width: 620px;">
            <div class="rs-att-row" style="font-size: 11px; color: #5d6470; padding-top: 9px; padding-bottom: 9px;">
              <span>Date</span><span>Members vs walk-ins</span><span style="text-align:right;">Members</span><span style="text-align:right;">Walk-ins</span><span style="text-align:right;">Total sales</span>
            </div>
            <div v-for="d in data.gymGoers.byDay" :key="d.date" class="rs-att-row" :style="{ opacity: d.total || d.sales ? 1 : 0.5 }">
              <span style="font-size: 12.5px; color: #aab0bb;">{{ d.date }}</span>
              <div style="height: 8px; background: #1c2128; border-radius: 6px; overflow: hidden; display: flex;">
                <div style="height: 100%; background: #2f8fd6;" :style="{ width: (d.total ? (d.member / d.total) * 100 : 0) + '%' }"></div>
                <div style="height: 100%; background: #5d6470;" :style="{ width: (d.total ? (d.walkin / d.total) * 100 : 0) + '%' }"></div>
              </div>
              <span style="font-size: 12px; color: #5bb8f5; text-align: right;">{{ d.member }} member{{ d.member === 1 ? "" : "s" }}</span>
              <span style="font-size: 12px; color: #aab0bb; text-align: right;">{{ d.walkin }} walk-in</span>
              <span style="text-align: right; font-variant-numeric: tabular-nums;" :title="salesBreakdown(d)">
                <span style="font-size: 13px; font-weight: 700;" :style="{ color: d.sales ? '#e6e8eb' : '#5d6470' }">{{ peso2(d.sales) }}</span>
                <span v-if="d.sales" style="display: block; font-size: 10.5px; color: #5d6470; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">{{ salesBreakdown(d) }}</span>
              </span>
            </div>
            <div class="rs-att-row" style="background: #0f1216; border-bottom: none;">
              <span style="font-size: 12.5px; font-weight: 700;">Total</span>
              <span style="font-size: 11.5px; color: #5d6470;">{{ data.gymGoers.byDay.length }} day{{ data.gymGoers.byDay.length === 1 ? "" : "s" }}</span>
              <span style="font-size: 12px; color: #5bb8f5; text-align: right; font-weight: 700;">{{ data.gymGoers.memberVisits }}</span>
              <span style="font-size: 12px; color: #aab0bb; text-align: right; font-weight: 700;">{{ data.gymGoers.walkinVisits }}</span>
              <span style="font-size: 14px; font-weight: 800; color: #5bb8f5; text-align: right; font-variant-numeric: tabular-nums;">{{ peso2(data.gymGoers.totalSales) }}</span>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Check-in list view -->
    <template v-else-if="data && !pending && view === 'checkinlist'">
      <p style="font-size: 12.5px; color: #5d6470; margin: -8px 0 16px;">Every client who visited in the selected period — members and walk-ins — sorted newest first.</p>
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 18px;">
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Total check-ins</div><div style="font-size: 24px; font-weight: 800;">{{ data.checkinList?.length || 0 }}</div></div>
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Members</div><div style="font-size: 24px; font-weight: 800;">{{ (data.checkinList || []).filter(c => c.type === 'member').length }}</div></div>
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Walk-ins</div><div style="font-size: 24px; font-weight: 800;">{{ (data.checkinList || []).filter(c => c.type === 'walkin').length }}</div></div>
      </div>
      <div class="rs-card" style="padding: 0;">
        <div style="display: grid; grid-template-columns: 40px 1.4fr 80px 80px 90px 90px 50px; gap: 8px; padding: 12px 18px; font-size: 11.5px; color: #7a8190; border-bottom: 1px solid #1c2026;">
          <span>#</span><span>Name</span><span>Type</span><span>Tier</span><span>Fee</span><span>Date & time</span><span></span>
        </div>
        <div v-if="!data.checkinList?.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No check-ins in this period.</div>
        <div v-for="(c, idx) in pagedCheckinList" :key="c.id"
          style="display: grid; grid-template-columns: 40px 1.4fr 80px 80px 90px 90px 50px; gap: 8px; align-items: center; padding: 10px 18px; border-bottom: 1px solid #1c2026;"
          :style="{ opacity: c.voided ? 0.4 : 1 }">
          <span style="font-size: 11.5px; color: #5d6470; text-align: right;">{{ ((checkinListPage - 1) * CHECKIN_LIST_PER_PAGE) + idx + 1 }}</span>
          <span style="font-weight: 600; font-size: 13px;">
            {{ c.name }}
            <span v-if="c.duplicateVisit" style="font-size:9px; color:#7a8190; font-weight:400;"> repeat</span>
            <span v-if="c.expiredBilling" style="font-size:9px; color:#e88; font-weight:400;"> expired</span>
          </span>
          <span style="font-size: 12px; color: #aab0bb; text-transform: capitalize;">{{ c.type }}</span>
          <span style="font-size: 12px;">
            <span v-if="c.tier === 'elite'" style="color:#f3c44b;">Rank S</span>
            <span v-else-if="c.tier === 'regular'" style="color:#5bb8f5;">Rank E–A</span>
            <span v-else style="color:#7a8190;">Walk-in</span>
          </span>
          <span style="font-size: 12.5px; color: #5bb8f5;">
            ₱{{ (c.fee + c.servicesTotal).toLocaleString() }}
            <span v-if="c.servicesTotal" style="font-size:10px; color:#7a8190;">(+{{ c.servicesTotal }})</span>
          </span>
          <span style="font-size: 11.5px; color: #7a8190;">{{ gymDateTime(c.datetime) }}</span>
          <span v-if="c.voided" style="font-size:10px; color:#e88; border:1px solid #5a2424; border-radius:4px; padding:2px 4px;">voided</span>
        </div>
        <Pagination
          :page="checkinListPage"
          :totalPages="totalCheckinListPages"
          :total="data.checkinList?.length || 0"
          :perPage="CHECKIN_LIST_PER_PAGE"
          @prev="checkinListPage--"
          @next="checkinListPage++"
        />
      </div>
    </template>

    <!-- Check-in sales view -->
    <template v-else-if="data && !pending && view === 'checkin'">
      <p style="font-size: 12.5px; color: #5d6470; margin: -8px 0 16px;">Visit fees collected at check-in — member per-visit fees (daily/weekly) and walk-in entrance fees.</p>
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin-bottom: 18px;">
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Transactions</div><div style="font-size: 24px; font-weight: 800;">{{ data.checkinSales.totalTransactions }}</div></div>
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Total revenue</div><div style="font-size: 24px; font-weight: 800;">₱{{ data.checkinSales.totalRevenue.toLocaleString() }}</div></div>
      </div>
      <div class="rs-card" style="padding: 0; margin-bottom: 18px;">
        <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026;">Daily check-in revenue</div>
        <div v-if="!data.checkinSales.byDay.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No check-in fees in this period.</div>
        <div v-for="d in data.checkinSales.byDay" :key="d.date" style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px; padding: 10px 18px; border-bottom: 1px solid #1c2026;">
          <span style="font-size: 12.5px; color: #aab0bb;">{{ d.date }}</span>
          <span style="font-size: 12.5px;">{{ d.transactions }} check-ins</span>
          <span style="font-size: 12.5px; color: #5bb8f5; text-align: right;">₱{{ d.revenue.toLocaleString() }}</span>
        </div>
      </div>
      <div class="rs-card" style="padding: 0;">
        <div style="display: grid; grid-template-columns: 1fr 1.5fr 90px 80px 60px; gap: 8px; padding: 12px 18px; font-size: 11.5px; color: #7a8190; border-bottom: 1px solid #1c2026;">
          <span>Member / Guest</span><span>Fee type</span><span>Amount</span><span>Date & time</span><span></span>
        </div>
        <div v-if="!data.checkinSales.transactions?.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No check-in fees in this period.</div>
        <div v-for="(t, i) in data.checkinSales.transactions" :key="i"
          style="display: grid; grid-template-columns: 1fr 1.5fr 90px 80px 60px; gap: 8px; align-items: center; padding: 10px 18px; border-bottom: 1px solid #1c2026;"
          :style="{ opacity: t.voidStatus === 'approved' ? 0.4 : 1 }">
          <span style="font-weight: 600; font-size: 13px;">{{ t.name }}</span>
          <span style="font-size: 12px; color: #aab0bb;">{{ t.feeType }}</span>
          <span style="font-size: 12.5px; color: #5bb8f5;">₱{{ t.amount.toLocaleString() }}</span>
          <span style="font-size: 11.5px; color: #7a8190;">{{ gymDateTime(t.datetime) }}</span>
          <div>
            <span v-if="t.voidStatus === 'pending'" style="font-size:10px; color:#f3c44b; border:1px solid #5a4a14; border-radius:4px; padding:2px 5px;">pending</span>
            <button v-else-if="t.voidStatus !== 'approved' && t.id" class="rs-btn-secondary" style="padding:3px 7px; font-size:11px; color:#e88;" @click="voidFor=t; voidReason=''; voidError=''">Void</button>
          </div>
        </div>
      </div>
    </template>

    <!-- Inventory & services view -->
    <template v-else-if="data && !pending && view === 'inventory'">
      <p style="font-size: 12.5px; color: #5d6470; margin: -8px 0 16px;">POS product sales and services added during or after check-in.</p>
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 18px;">
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Transactions</div><div style="font-size: 24px; font-weight: 800;">{{ data.inventorySales.totalTransactions }}</div></div>
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Items sold</div><div style="font-size: 24px; font-weight: 800;">{{ data.inventorySales.totalItemsSold }}</div></div>
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Total revenue</div><div style="font-size: 24px; font-weight: 800;">₱{{ data.inventorySales.totalRevenue.toLocaleString() }}</div></div>
      </div>
      <div class="rs-card" style="padding: 0;">
        <div style="display: grid; grid-template-columns: 1fr 2fr 80px 100px 60px; gap: 8px; padding: 12px 18px; font-size: 11.5px; color: #7a8190; border-bottom: 1px solid #1c2026;">
          <span>Client</span><span>Items</span><span>Amount</span><span>Date & time</span><span></span>
        </div>
        <div v-if="!data.inventorySales.transactions?.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No sales in this period.</div>
        <div v-for="(t, i) in data.inventorySales.transactions" :key="i"
          style="display: grid; grid-template-columns: 1fr 2fr 80px 100px 60px; gap: 8px; align-items: start; padding: 10px 18px; border-bottom: 1px solid #1c2026;"
          :style="{ opacity: t.voidStatus === 'approved' ? 0.4 : 1 }">
          <span style="font-weight: 600; font-size: 13px;">{{ t.name }}</span>
          <div>
            <div v-for="item in t.items" :key="item.name" style="font-size: 12px; color: #aab0bb;">{{ item.name }} × {{ item.qty }}</div>
          </div>
          <span style="font-size: 12.5px; color: #5bb8f5;">₱{{ t.total.toLocaleString() }}</span>
          <span style="font-size: 11.5px; color: #7a8190;">{{ gymDateTime(t.datetime) }}</span>
          <div>
            <span v-if="t.voidStatus === 'pending'" style="font-size:10px; color:#f3c44b; border:1px solid #5a4a14; border-radius:4px; padding:2px 5px;">pending</span>
            <button v-else-if="t.voidStatus !== 'approved' && t.id" class="rs-btn-secondary" style="padding:3px 7px; font-size:11px; color:#e88;" @click="voidFor=t; voidReason=''; voidError=''">Void</button>
          </div>
        </div>
      </div>
    </template>

    <!-- Membership sales view -->
    <template v-else-if="data && !pending && view === 'membership'">
      <p style="font-size: 12.5px; color: #5d6470; margin: -8px 0 16px;">Revenue from membership plans sold or renewed on the Gym Members page.</p>
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; margin-bottom: 18px;">
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Memberships sold</div><div style="font-size: 24px; font-weight: 800;">{{ data.membershipSales.totalSales }}</div></div>
        <div class="rs-card" style="padding: 16px;"><div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Total revenue</div><div style="font-size: 24px; font-weight: 800;">₱{{ data.membershipSales.totalRevenue.toLocaleString() }}</div></div>
      </div>
      <div class="rs-card" style="padding: 0;">
        <div style="display: grid; grid-template-columns: 1fr 2fr 80px 100px 60px; gap: 8px; padding: 12px 18px; font-size: 11.5px; color: #7a8190; border-bottom: 1px solid #1c2026;">
          <span>Member</span><span>Plan</span><span>Amount</span><span>Date & time</span><span></span>
        </div>
        <div v-if="!data.membershipSales.transactions?.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No membership sales in this period.</div>
        <div v-for="(t, i) in data.membershipSales.transactions" :key="i"
          style="display: grid; grid-template-columns: 1fr 2fr 80px 100px 60px; gap: 8px; align-items: center; padding: 10px 18px; border-bottom: 1px solid #1c2026;"
          :style="{ opacity: t.voidStatus === 'approved' ? 0.4 : 1 }">
          <span style="font-weight: 600; font-size: 13px;">{{ t.name }}</span>
          <span style="font-size: 12px; color: #aab0bb;">{{ t.plan }}</span>
          <span style="font-size: 12.5px; color: #5bb8f5;">₱{{ t.amount.toLocaleString() }}</span>
          <span style="font-size: 11.5px; color: #7a8190;">{{ gymDateTime(t.datetime) }}</span>
          <div>
            <span v-if="t.voidStatus === 'pending'" style="font-size:10px; color:#f3c44b; border:1px solid #5a4a14; border-radius:4px; padding:2px 5px;">pending</span>
            <button v-else-if="t.voidStatus !== 'approved' && t.id" class="rs-btn-secondary" style="padding:3px 7px; font-size:11px; color:#e88;" @click="voidFor=t; voidReason=''; voidError=''">Void</button>
          </div>
        </div>
      </div>
    </template>
    <!-- Voided view -->
    <template v-else-if="data && !pending && view === 'voided'">
      <p style="font-size: 12.5px; color: #5d6470; margin: -8px 0 16px;">All voided check-ins and receipts in the selected period — excluded from all other report views.</p>
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 18px;">
        <div class="rs-card" style="padding: 16px; border-color: #5a2424;">
          <div style="font-size: 12px; color: #e88; margin-bottom: 10px;">Voided check-ins</div>
          <div style="font-size: 24px; font-weight: 800;">{{ data.voided.totalVoidedCheckins }}</div>
        </div>
        <div class="rs-card" style="padding: 16px; border-color: #5a2424;">
          <div style="font-size: 12px; color: #e88; margin-bottom: 10px;">Voided transactions</div>
          <div style="font-size: 24px; font-weight: 800;">{{ data.voided.totalVoidedReceipts }}</div>
        </div>
        <div class="rs-card" style="padding: 16px; border-color: #5a2424;">
          <div style="font-size: 12px; color: #e88; margin-bottom: 10px;">Voided revenue</div>
          <div style="font-size: 24px; font-weight: 800;">₱{{ data.voided.totalVoidedAmount.toLocaleString() }}</div>
        </div>
      </div>

      <!-- Voided check-ins -->
      <div class="rs-card" style="padding:0; margin-bottom:18px;">
        <div style="padding:12px 18px; font-weight:700; font-size:13.5px; border-bottom:1px solid #1c2026; color:#e88;">Voided check-ins</div>
        <div v-if="!data.voided.checkins.length" style="padding:24px; text-align:center; color:#5d6470; font-size:13px;">No voided check-ins in this period.</div>
        <div v-else>
          <div style="display:grid; grid-template-columns:40px 1fr 80px 80px 1fr; gap:8px; padding:10px 18px; font-size:11px; color:#5d6470; border-bottom:1px solid #1c2026;">
            <span>#</span><span>Name</span><span>Type</span><span>Fee</span><span>Voided on</span>
          </div>
          <div v-for="(c, i) in data.voided.checkins" :key="c.id" style="display:grid; grid-template-columns:40px 1fr 80px 80px 1fr; gap:8px; align-items:start; padding:10px 18px; border-bottom:1px solid #1c2026;">
            <span style="font-size:11.5px; color:#5d6470; text-align:right;">{{ i + 1 }}</span>
            <div>
              <div style="font-size:13px; font-weight:600;">{{ c.name }}</div>
              <div v-if="c.voidReason" style="font-size:11.5px; color:#7a8190;">Reason: {{ c.voidReason }}</div>
            </div>
            <span style="font-size:12px; color:#aab0bb; text-transform:capitalize;">{{ c.type }}</span>
            <span style="font-size:12.5px; color:#e88; text-decoration:line-through;">₱{{ c.fee }}</span>
            <div style="font-size:11.5px; color:#7a8190;">
              <div>Checked in: {{ gymDateTime(c.datetime) }}</div>
              <div v-if="c.voidReviewedAt" style="color:#5d6470;">Voided: {{ gymDateTime(c.voidReviewedAt) }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- Voided transactions -->
      <div class="rs-card" style="padding:0;">
        <div style="padding:12px 18px; font-weight:700; font-size:13.5px; border-bottom:1px solid #1c2026; color:#e88;">Voided transactions</div>
        <div v-if="!data.voided.receipts.length" style="padding:24px; text-align:center; color:#5d6470; font-size:13px;">No voided transactions in this period.</div>
        <div v-else>
          <div style="display:grid; grid-template-columns:40px 1fr 90px 80px 80px 1fr; gap:8px; padding:10px 18px; font-size:11px; color:#5d6470; border-bottom:1px solid #1c2026;">
            <span>#</span><span>Client</span><span>Type</span><span>Items</span><span>Amount</span><span>Voided on</span>
          </div>
          <div v-for="(r, i) in data.voided.receipts" :key="r.id" style="display:grid; grid-template-columns:40px 1fr 90px 80px 80px 1fr; gap:8px; align-items:start; padding:10px 18px; border-bottom:1px solid #1c2026;">
            <span style="font-size:11.5px; color:#5d6470; text-align:right;">{{ i + 1 }}</span>
            <div>
              <div style="font-size:13px; font-weight:600;">{{ r.name }}</div>
              <div v-if="r.voidReason" style="font-size:11.5px; color:#7a8190;">Reason: {{ r.voidReason }}</div>
            </div>
            <span style="font-size:12px; color:#aab0bb;">{{ kindLabel(r.kind) }}</span>
            <div>
              <div v-for="item in r.items" :key="item.name" style="font-size:11.5px; color:#aab0bb;">{{ item.name }}</div>
            </div>
            <span style="font-size:12.5px; color:#e88; text-decoration:line-through;">₱{{ r.total.toLocaleString() }}</span>
            <div style="font-size:11.5px; color:#7a8190;">
              <div>Sale: {{ gymDateTime(r.datetime) }}</div>
              <div v-if="r.voidReviewedAt" style="color:#5d6470;">Voided: {{ gymDateTime(r.voidReviewedAt) }}</div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- Sales remittance view -->
    <template v-else-if="data && !pending && view === 'remittance' && data.remittance">
      <p style="font-size: 12.5px; color: #5d6470; margin: -8px 0 16px;">
        Cash counted by staff plus e-payments logged (GCash, Maya, GoTyme, etc.), compared with sales recorded in the system. Voided entries are listed separately and excluded from totals.
        <NuxtLink to="/remittance" style="color:#5bb8f5; text-decoration:none; margin-left: 4px;">Record a remittance →</NuxtLink>
      </p>
      <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 18px;" class="rs-remit-cards">
        <div class="rs-card" style="padding: 16px;">
          <div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Cash remitted</div>
          <div style="font-size: 22px; font-weight: 800;">{{ peso2(data.remittance.totalRemitted) }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">{{ data.remittance.count }} cash count{{ data.remittance.count === 1 ? "" : "s" }}</div>
        </div>
        <div class="rs-card" style="padding: 16px;">
          <div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">E-payments</div>
          <div style="font-size: 22px; font-weight: 800;">{{ peso2(data.remittance.totalEpayments) }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">{{ data.remittance.epaymentCount }} payment{{ data.remittance.epaymentCount === 1 ? "" : "s" }}</div>
        </div>
        <div class="rs-card" style="padding: 16px; border-color: #2f8fd6;">
          <div style="font-size: 12px; color: #5bb8f5; margin-bottom: 10px;">Total collected</div>
          <div style="font-size: 22px; font-weight: 800; color:#5bb8f5;">{{ peso2(data.remittance.totalCollected) }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">cash + e-payments</div>
        </div>
        <div class="rs-card" style="padding: 16px;">
          <div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Sales recorded</div>
          <div style="font-size: 22px; font-weight: 800;">{{ peso2(data.remittance.totalRecordedSales) }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">check-in, POS & memberships</div>
        </div>
        <div class="rs-card" style="padding: 16px;">
          <div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Difference</div>
          <div style="font-size: 22px; font-weight: 800;" :style="{ color: data.remittance.variance === 0 ? '#8ee0ab' : data.remittance.variance > 0 ? '#f3c44b' : '#e88' }">
            {{ data.remittance.variance > 0 ? "+" : data.remittance.variance < 0 ? "−" : "" }}{{ peso2(Math.abs(data.remittance.variance)) }}
          </div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">{{ data.remittance.variance === 0 ? "balanced" : data.remittance.variance > 0 ? "over" : "short" }} · after {{ peso2(data.remittance.totalExpensesCash) }} cash expenses</div>
        </div>
        <div class="rs-card" style="padding: 16px;" :style="{ borderColor: data.remittance.daysWithSalesNotRemitted ? '#5a2424' : '' }">
          <div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Days not remitted</div>
          <div style="font-size: 22px; font-weight: 800;" :style="{ color: data.remittance.daysWithSalesNotRemitted ? '#e88' : '' }">{{ data.remittance.daysWithSalesNotRemitted }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">had sales, nothing collected</div>
        </div>
      </div>

      <!-- By day -->
      <div class="rs-card" style="padding: 0; margin-bottom: 18px;">
        <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026;">By day</div>
        <div v-if="!data.remittance.byDay.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No sales or remittances in this period.</div>
        <div v-else class="rs-table-scroll">
          <div style="min-width: 820px;">
            <div style="display:grid; grid-template-columns: 1.1fr 1fr 1fr 1fr 1fr 1fr 1fr 0.9fr; gap: 8px; padding: 10px 18px; font-size: 11px; color: #5d6470; border-bottom: 1px solid #1c2026;">
              <span>Date</span><span style="text-align:right;">Cash</span><span style="text-align:right;">E-payments</span><span style="text-align:right;">Collected</span><span style="text-align:right;">Cash expenses</span><span style="text-align:right;">Recorded sales</span><span style="text-align:right;">Difference</span><span style="text-align:right;">Status</span>
            </div>
            <div v-for="d in data.remittance.byDay" :key="d.date" style="display:grid; grid-template-columns: 1.1fr 1fr 1fr 1fr 1fr 1fr 1fr 0.9fr; gap: 8px; padding: 10px 18px; border-bottom: 1px solid #1c2026; font-size: 12.5px; font-variant-numeric: tabular-nums;">
              <span style="font-weight: 600;">{{ d.date }}</span>
              <span style="text-align:right;">{{ peso2(d.remitted) }}</span>
              <span style="text-align:right;">{{ peso2(d.epay) }}<span v-if="d.epayCount" style="color:#5d6470; font-size: 11px;"> ({{ d.epayCount }})</span></span>
              <span style="text-align:right; font-weight: 700;">{{ peso2(d.collected) }}</span>
              <span style="text-align:right; color:#aab0bb;">{{ d.expenses ? peso2(d.expenses) : "—" }}</span>
              <span style="text-align:right; color:#aab0bb;">{{ peso2(d.sales) }}</span>
              <span style="text-align:right;" :style="{ color: remitStatus(d).color }">{{ d.variance > 0 ? "+" : d.variance < 0 ? "−" : "" }}{{ peso2(Math.abs(d.variance)) }}</span>
              <span style="text-align:right; font-weight:600; font-size: 11.5px;" :style="{ color: remitStatus(d).color }">{{ remitStatus(d).text }}</span>
            </div>
          </div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr); gap: 18px; margin-bottom: 18px;" class="rs-mobile-stack">
        <!-- Denomination totals -->
        <div class="rs-card" style="padding: 0;">
          <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026;">Bills &amp; coins counted</div>
          <div v-for="d in data.remittance.denominations" :key="d.key" style="display:grid; grid-template-columns: 1fr 60px 1fr; gap: 8px; padding: 8px 18px; border-bottom: 1px solid #1c2026; font-size: 12.5px; font-variant-numeric: tabular-nums;" :style="{ color: d.count ? '#e6e8eb' : '#5d6470' }">
            <span>{{ d.label }} <span style="color:#5d6470; font-size: 11px;">{{ d.type }}</span></span>
            <span style="text-align:right;">× {{ d.count }}</span>
            <span style="text-align:right;">{{ peso2(d.amount) }}</span>
          </div>
        </div>

        <!-- Records -->
        <div class="rs-card" style="padding: 0;">
          <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026;">Cash remittance records</div>
          <div v-if="!data.remittance.records.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No remittances saved in this period.</div>
          <div v-for="x in data.remittance.records" :key="x.id" style="border-bottom: 1px solid #1c2026;">
            <button type="button" @click="expandedRemit = expandedRemit === x.id ? null : x.id" :aria-expanded="expandedRemit === x.id"
              style="all: unset; box-sizing: border-box; width: 100%; cursor: pointer; display:flex; align-items:center; gap: 10px; padding: 11px 18px;">
              <div style="flex: 1; min-width: 0;">
                <div style="font-size: 13px; font-weight: 600;">{{ x.businessDate }}</div>
                <div style="font-size: 11px; color: #7a8190;">{{ x.submittedBy }} · {{ gymDateTime(x.datetime) }}</div>
              </div>
              <span v-if="x.voidStatus === 'pending'" style="font-size: 10.5px; font-weight: 700; color:#f3c44b; background:#2a2414; padding: 3px 8px; border-radius: 999px;">Void pending</span>
              <span style="font-weight: 800; font-size: 13.5px; font-variant-numeric: tabular-nums;">{{ peso2(x.totalCash) }}</span>
              <span style="color:#5d6470; font-size: 10px;">{{ expandedRemit === x.id ? "▾" : "▸" }}</span>
            </button>
            <div v-if="expandedRemit === x.id" style="padding: 0 18px 12px;">
              <div v-for="d in x.denominations" :key="d.key" style="display:flex; justify-content:space-between; font-size: 12px; color:#aab0bb; padding: 2px 0; font-variant-numeric: tabular-nums;">
                <span>{{ peso2(d.value) }} {{ d.type }} × {{ d.count }}</span>
                <span>{{ peso2(Math.round(d.value * 100) * d.count / 100) }}</span>
              </div>
              <div style="font-size: 11.5px; color:#7a8190; margin-top: 4px;">Bills {{ peso2(x.billsTotal) }} · Coins {{ peso2(x.coinsTotal) }}</div>
              <div v-if="x.remarks" style="font-size: 12px; color:#aab0bb; margin-top: 4px;">Remarks: {{ x.remarks }}</div>
              <div v-if="x.voidStatus === 'pending'" style="font-size: 12px; color:#f3c44b; margin-top: 4px;">Void requested by {{ x.voidRequestedBy }} — {{ x.voidReason }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- E-payments -->
      <div style="display:grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.6fr); gap: 18px; margin-bottom: 18px;" class="rs-mobile-stack">
        <div class="rs-card" style="padding: 0;">
          <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026;">E-payments by channel</div>
          <div v-if="!data.remittance.epayByProvider.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No e-payments in this period.</div>
          <div v-for="x in data.remittance.epayByProvider" :key="x.key" style="padding: 10px 18px; border-bottom: 1px solid #1c2026;">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size: 12.5px; font-variant-numeric: tabular-nums;">
              <span style="display:flex; align-items:center; gap: 8px; font-weight: 600;">
                <span :style="{ width: '8px', height: '8px', borderRadius: '50%', background: epayColor(x.key), display: 'inline-block' }"></span>{{ x.label }}
              </span>
              <span>{{ peso2(x.amount) }}</span>
            </div>
            <div style="display:flex; align-items:center; gap: 8px; margin-top: 6px;">
              <div style="flex:1; height: 4px; background:#1c2026; border-radius: 2px; overflow:hidden;">
                <div :style="{ width: (data.remittance.totalEpayments ? (x.amount / data.remittance.totalEpayments) * 100 : 0) + '%', height: '100%', background: epayColor(x.key) }"></div>
              </div>
              <span style="font-size: 11px; color:#7a8190; min-width: 70px; text-align:right;">{{ x.count }} payment{{ x.count === 1 ? "" : "s" }}</span>
            </div>
          </div>
        </div>

        <div class="rs-card" style="padding: 0;">
          <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026;">E-payment records</div>
          <div v-if="!data.remittance.epayments.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No e-payments logged in this period.</div>
          <div v-for="x in data.remittance.epayments" :key="x.id" style="display:flex; gap: 10px; align-items:flex-start; padding: 10px 18px; border-bottom: 1px solid #1c2026;">
            <span :style="{ width: '8px', height: '8px', borderRadius: '50%', background: epayColor(x.provider), display: 'inline-block', marginTop: '6px', flexShrink: 0 }"></span>
            <div style="flex:1; min-width:0;">
              <div style="font-size: 13px; font-weight: 600;">{{ x.providerLabel }}<span v-if="x.payerName" style="font-weight:400; color:#aab0bb;"> · {{ x.payerName }}</span></div>
              <div style="font-size: 11.5px; color:#7a8190; word-break: break-word;">
                <span v-if="x.referenceNo">Ref {{ x.referenceNo }} · </span><span v-if="x.senderAccount">{{ x.senderAccount }} · </span>{{ x.businessDate }} {{ gymTime(x.datetime) }} · {{ x.recordedBy }}
              </div>
              <div v-if="x.notes" style="font-size: 11.5px; color:#aab0bb;">{{ x.notes }}</div>
              <div v-if="x.voidStatus === 'pending'" style="font-size: 11.5px; color:#f3c44b;">Void requested by {{ x.voidRequestedBy }} — {{ x.voidReason }}</div>
            </div>
            <span style="font-weight: 800; font-size: 13.5px; font-variant-numeric: tabular-nums;">{{ peso2(x.amount) }}</span>
          </div>
        </div>
      </div>

      <!-- Voided e-payments -->
      <div v-if="data.remittance.voidedEpayments.length" class="rs-card" style="padding: 0; margin-bottom: 18px;">
        <div style="padding: 12px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026; color: #e88;">Voided e-payments</div>
        <div v-for="x in data.remittance.voidedEpayments" :key="x.id" style="display:flex; gap: 10px; align-items:flex-start; padding: 10px 18px; border-bottom: 1px solid #1c2026;">
          <div style="flex:1; min-width:0;">
            <div style="font-size: 13px; font-weight: 600;">{{ x.providerLabel }} <span style="font-weight: 400; color:#7a8190; font-size: 11.5px;">· {{ x.businessDate }}<span v-if="x.referenceNo"> · Ref {{ x.referenceNo }}</span><span v-if="x.payerName"> · {{ x.payerName }}</span></span></div>
            <div v-if="x.voidReason" style="font-size: 11.5px; color: #7a8190;">Reason: {{ x.voidReason }}</div>
            <div style="font-size: 11px; color: #5d6470;">Approved by {{ x.voidReviewedBy || "super admin" }} · {{ gymDateTime(x.voidReviewedAt) }}</div>
          </div>
          <span style="font-size: 12.5px; color: #e88; text-decoration: line-through; font-variant-numeric: tabular-nums;">{{ peso2(x.amount) }}</span>
        </div>
      </div>

      <!-- Voided remittances -->
      <div class="rs-card" style="padding: 0;">
        <div style="padding: 12px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026; color: #e88;">Voided cash remittances</div>
        <div v-if="!data.remittance.voided.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No voided remittances in this period.</div>
        <div v-for="x in data.remittance.voided" :key="x.id" style="display:flex; gap: 10px; align-items:flex-start; padding: 10px 18px; border-bottom: 1px solid #1c2026;">
          <div style="flex:1; min-width:0;">
            <div style="font-size: 13px; font-weight: 600;">{{ x.businessDate }} <span style="font-weight: 400; color:#7a8190; font-size: 11.5px;">· saved by {{ x.submittedBy }}</span></div>
            <div v-if="x.voidReason" style="font-size: 11.5px; color: #7a8190;">Reason: {{ x.voidReason }}</div>
            <div style="font-size: 11px; color: #5d6470;">Approved by {{ x.voidReviewedBy || "super admin" }} · {{ gymDateTime(x.voidReviewedAt) }}</div>
          </div>
          <span style="font-size: 12.5px; color: #e88; text-decoration: line-through; font-variant-numeric: tabular-nums;">{{ peso2(x.totalCash) }}</span>
        </div>
      </div>
    </template>

    <!-- Expenses & cash on hand view -->
    <template v-else-if="data && !pending && view === 'expenses' && data.expenses">
      <p style="font-size: 12.5px; color: #5d6470; margin: -8px 0 16px;">
        Money paid out during the day, and how it balances against the cash counted. Only expenses paid from the drawer reduce expected cash on hand. Voided expenses are listed separately and excluded from totals.
        <NuxtLink to="/remittance?tab=expense" style="color:#5bb8f5; text-decoration:none; margin-left: 4px;">Log an expense →</NuxtLink>
      </p>

      <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 18px;" class="rs-remit-cards">
        <div class="rs-card" style="padding: 16px;">
          <div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Total expenses</div>
          <div style="font-size: 22px; font-weight: 800;">{{ peso2(data.expenses.total) }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">{{ data.expenses.count }} expense{{ data.expenses.count === 1 ? "" : "s" }}</div>
        </div>
        <div class="rs-card" style="padding: 16px;">
          <div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Paid from cash on hand</div>
          <div style="font-size: 22px; font-weight: 800;">{{ peso2(data.expenses.totalCash) }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">deducted from expected cash</div>
        </div>
        <div class="rs-card" style="padding: 16px;">
          <div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Not from drawer</div>
          <div style="font-size: 22px; font-weight: 800;">{{ peso2(data.expenses.totalOther) }}</div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">owner, bank or e-wallet</div>
        </div>
        <div class="rs-card" style="padding: 16px;" :style="{ borderColor: data.expenses.balance.counted ? '' : '#5a2424' }">
          <div style="font-size: 12px; color: #8a909b; margin-bottom: 10px;">Cash on hand</div>
          <div style="font-size: 22px; font-weight: 800;" :style="{ color: data.expenses.balance.counted ? diffColor(data.expenses.balance.difference) : '#7a8190' }">
            {{ data.expenses.balance.counted ? signedPeso(data.expenses.balance.difference) : "—" }}
          </div>
          <div style="font-size: 11px; color: #5d6470; margin-top: 4px;">{{ data.expenses.balance.counted ? diffText(data.expenses.balance.difference).toLowerCase() + " vs expected" : "no cash counted" }}</div>
        </div>
      </div>

      <div style="display:grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 18px; margin-bottom: 18px;" class="rs-mobile-stack">
        <!-- Balance waterfall -->
        <div class="rs-card">
          <div style="font-weight: 700; font-size: 13.5px; margin-bottom: 12px;">Cash on hand balance</div>
          <div style="font-variant-numeric: tabular-nums; font-size: 13px;">
            <div class="rs-bal-row"><span>Sales recorded in system</span><span>{{ peso2(data.expenses.balance.sales) }}</span></div>
            <div class="rs-bal-row"><span>Less e-payments received</span><span>−{{ peso2(data.expenses.balance.epayments) }}</span></div>
            <div class="rs-bal-row rs-bal-sub"><span>Cash sales</span><span>{{ peso2(data.expenses.balance.cashSales) }}</span></div>
            <div class="rs-bal-row"><span>Less expenses paid from cash</span><span style="color:#e88;">−{{ peso2(data.expenses.balance.expensesCash) }}</span></div>
            <div class="rs-bal-row rs-bal-sub"><span>Expected cash on hand</span><span>{{ peso2(data.expenses.balance.expectedCash) }}</span></div>
            <div class="rs-bal-row"><span>Cash counted</span><span style="color:#5bb8f5;">{{ peso2(data.expenses.balance.counted) }}</span></div>
            <div class="rs-bal-row rs-bal-sub" style="font-size: 14px;">
              <span>Difference</span>
              <span :style="{ color: diffColor(data.expenses.balance.difference) }">{{ diffText(data.expenses.balance.difference) }} {{ data.expenses.balance.difference !== 0 ? peso2(Math.abs(data.expenses.balance.difference)) : "" }}</span>
            </div>
          </div>
          <div v-if="data.expenses.balance.daysNotCounted" style="margin-top: 12px; background:#2a1414; border:1px solid #5a2424; color:#f3a8a8; border-radius: 8px; padding: 9px 12px; font-size: 12px;">
            {{ data.expenses.balance.daysNotCounted }} day{{ data.expenses.balance.daysNotCounted === 1 ? "" : "s" }} had sales or cash expenses but no cash count, so the period total will read short.
          </div>
        </div>

        <!-- By category -->
        <div class="rs-card" style="padding: 0;">
          <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026;">By category</div>
          <div v-if="!data.expenses.byCategory.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No expenses in this period.</div>
          <div v-for="c in data.expenses.byCategory" :key="c.key" style="padding: 10px 18px; border-bottom: 1px solid #1c2026;">
            <div style="display:flex; justify-content:space-between; align-items:center; font-size: 12.5px; font-variant-numeric: tabular-nums;">
              <span style="display:flex; align-items:center; gap: 8px; font-weight: 600;">
                <span :style="{ width: '8px', height: '8px', borderRadius: '50%', background: categoryColor(c.key), display: 'inline-block' }"></span>{{ c.label }}
              </span>
              <span>{{ peso2(c.amount) }}</span>
            </div>
            <div style="display:flex; align-items:center; gap: 8px; margin-top: 6px;">
              <div style="flex:1; height: 4px; background:#1c2026; border-radius: 2px; overflow:hidden;">
                <div :style="{ width: (data.expenses.total ? (c.amount / data.expenses.total) * 100 : 0) + '%', height: '100%', background: categoryColor(c.key) }"></div>
              </div>
              <span style="font-size: 11px; color:#7a8190; min-width: 70px; text-align:right;">{{ c.count }} expense{{ c.count === 1 ? "" : "s" }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- By day -->
      <div class="rs-card" style="padding: 0; margin-bottom: 18px;">
        <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026;">Daily cash balance</div>
        <div v-if="!data.expenses.byDay.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No activity in this period.</div>
        <div v-else class="rs-table-scroll">
          <div style="min-width: 860px;">
            <div style="display:grid; grid-template-columns: 1.1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr 0.9fr; gap: 8px; padding: 10px 18px; font-size: 11px; color: #5d6470; border-bottom: 1px solid #1c2026;">
              <span>Date</span><span style="text-align:right;">Sales</span><span style="text-align:right;">E-payments</span><span style="text-align:right;">Cash sales</span><span style="text-align:right;">Cash expenses</span><span style="text-align:right;">Expected cash</span><span style="text-align:right;">Counted</span><span style="text-align:right;">Difference</span><span style="text-align:right;">Status</span>
            </div>
            <div v-for="d in data.expenses.byDay" :key="d.date" style="display:grid; grid-template-columns: 1.1fr 1fr 1fr 1fr 1fr 1fr 1fr 1fr 0.9fr; gap: 8px; padding: 10px 18px; border-bottom: 1px solid #1c2026; font-size: 12.5px; font-variant-numeric: tabular-nums;">
              <span style="font-weight: 600;">{{ d.date }}</span>
              <span style="text-align:right; color:#aab0bb;">{{ peso2(d.sales) }}</span>
              <span style="text-align:right; color:#aab0bb;">{{ peso2(d.epay) }}</span>
              <span style="text-align:right;">{{ peso2(d.cashSales) }}</span>
              <span style="text-align:right;" :style="{ color: d.expensesCash ? '#e88' : '#5d6470' }">
                {{ d.expensesCash ? "−" + peso2(d.expensesCash) : "—" }}
                <span v-if="d.expensesOther" style="display:block; font-size: 10.5px; color:#5d6470;">+{{ peso2(d.expensesOther) }} not from drawer</span>
              </span>
              <span style="text-align:right; font-weight: 700;">{{ peso2(d.expectedCash) }}</span>
              <span style="text-align:right; color:#5bb8f5;">{{ d.counts ? peso2(d.counted) : "—" }}</span>
              <span style="text-align:right;" :style="{ color: balanceStatus(d).color }">{{ d.counts ? signedPeso(d.difference) : "—" }}</span>
              <span style="text-align:right; font-weight:600; font-size: 11.5px;" :style="{ color: balanceStatus(d).color }">{{ balanceStatus(d).text }}</span>
            </div>
          </div>
        </div>
      </div>

      <!-- Records -->
      <div class="rs-card" style="padding: 0; margin-bottom: 18px;">
        <div style="padding: 14px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026;">Expense records</div>
        <div v-if="!data.expenses.records.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No expenses logged in this period.</div>
        <div v-for="x in data.expenses.records" :key="x.id" style="display:flex; gap: 10px; align-items:flex-start; padding: 10px 18px; border-bottom: 1px solid #1c2026;">
          <span :style="{ width: '8px', height: '8px', borderRadius: '50%', background: categoryColor(x.category), display: 'inline-block', marginTop: '6px', flexShrink: 0 }"></span>
          <div style="flex:1; min-width:0;">
            <div style="font-size: 13px; font-weight: 600; word-break: break-word;">{{ x.description }} <span style="font-weight:400; color:#aab0bb;">· {{ x.categoryLabel }}</span></div>
            <div style="font-size: 11.5px; color:#7a8190; word-break: break-word;">
              <span v-if="x.paidTo">{{ x.paidTo }} · </span><span v-if="x.receiptNo">OR {{ x.receiptNo }} · </span>{{ x.businessDate }} {{ gymTime(x.datetime) }} · {{ x.recordedBy }}
            </div>
            <div style="font-size: 11px;" :style="{ color: x.paidFrom === 'cash' ? '#aab0bb' : '#5d6470' }">{{ x.paidFrom === "cash" ? "From cash on hand" : "Not from drawer" }}</div>
            <div v-if="x.voidStatus === 'pending'" style="font-size: 11.5px; color:#f3c44b;">Void requested by {{ x.voidRequestedBy }} — {{ x.voidReason }}</div>
          </div>
          <span style="font-weight: 800; font-size: 13.5px; font-variant-numeric: tabular-nums;">{{ peso2(x.amount) }}</span>
        </div>
      </div>

      <!-- Voided expenses -->
      <div class="rs-card" style="padding: 0;">
        <div style="padding: 12px 18px; font-weight: 700; font-size: 13.5px; border-bottom: 1px solid #1c2026; color: #e88;">Voided expenses</div>
        <div v-if="!data.expenses.voided.length" style="padding: 24px; text-align: center; color: #5d6470; font-size: 13px;">No voided expenses in this period.</div>
        <div v-for="x in data.expenses.voided" :key="x.id" style="display:flex; gap: 10px; align-items:flex-start; padding: 10px 18px; border-bottom: 1px solid #1c2026;">
          <div style="flex:1; min-width:0;">
            <div style="font-size: 13px; font-weight: 600;">{{ x.description }} <span style="font-weight: 400; color:#7a8190; font-size: 11.5px;">· {{ x.categoryLabel }} · {{ x.businessDate }}</span></div>
            <div v-if="x.voidReason" style="font-size: 11.5px; color: #7a8190;">Reason: {{ x.voidReason }}</div>
            <div style="font-size: 11px; color: #5d6470;">Approved by {{ x.voidReviewedBy || "super admin" }} · {{ gymDateTime(x.voidReviewedAt) }}</div>
          </div>
          <span style="font-size: 12.5px; color: #e88; text-decoration: line-through; font-variant-numeric: tabular-nums;">{{ peso2(x.amount) }}</span>
        </div>
      </div>
    </template>

    <!-- Registered members / member analytics view -->
    <template v-else-if="view === 'registered'">
      <!-- Filter bar -->
      <div style="display:flex; gap:8px; align-items:center; margin-bottom:14px; flex-wrap:wrap;">
        <select v-model.number="analyticsYear" class="rs-input" style="width:95px;">
          <option v-for="y in years()" :key="y" :value="y">{{ y }}</option>
        </select>
        <select v-model="analyticsMonth" class="rs-input" style="width:105px;">
          <option value="">All months</option>
          <option v-for="(m, i) in MONTHS.slice(1)" :key="i+1" :value="i+1">{{ m }}</option>
        </select>
        <input v-model="analyticsSearch" class="rs-input" style="width:170px;" placeholder="Search by name..." />
        <select v-model="analyticsTierFilter" class="rs-input" style="width:150px;">
          <option value="all">All tiers</option>
          <option value="elite">Elite (Rank S)</option>
          <option value="regular">Regular (Rank E–A)</option>
          <option value="walkin">Walk-In (Rank F)</option>
          <option value="none">No membership</option>
        </select>
        <select v-model="analyticsSort" class="rs-input" style="width:150px;">
          <option value="joinDate-desc">Newest first</option>
          <option value="joinDate-asc">Oldest first</option>
          <option value="name">Name A–Z</option>
          <option value="purchases">Most purchases</option>
          <option value="streak">Longest streak</option>
        </select>
        <span style="font-size:12px; color:#5d6470;">{{ filteredAnalytics.length }} member{{ filteredAnalytics.length === 1 ? '' : 's' }}</span>
      </div>

      <div v-if="analyticsPending" style="font-size:13px; color:#5d6470; padding:24px 0; text-align:center;">Loading...</div>
      <template v-else>
        <div class="rs-card" style="padding:0;">
        <div class="rs-analytics-table">
        <div style="min-width:720px;">
          <!-- Header -->
          <div style="display:grid; grid-template-columns:40px 1.4fr 1.8fr 80px 75px 55px 55px 65px; gap:8px; padding:10px 18px; font-size:11px; color:#5d6470; border-bottom:1px solid #1c2026;">
            <span>#</span><span>Member</span><span>Membership</span><span>Joined</span><span>Days reg.</span><span>Plans</span><span>Streak</span><span>Status</span>
          </div>
          <div v-if="!filteredAnalytics.length" style="padding:24px; text-align:center; color:#5d6470; font-size:13px;">No members found.</div>
          <template v-for="(m, idx) in filteredAnalytics" :key="m.id">
            <div style="display:grid; grid-template-columns:40px 1.4fr 1.8fr 80px 75px 55px 55px 65px; gap:8px; align-items:center; padding:10px 18px; border-bottom:1px solid #1c2026; cursor:pointer;"
              :style="{ background: expandedMember === m.id ? '#0d0f12' : '' }"
              @click="expandedMember = expandedMember === m.id ? null : m.id">
              <span style="font-size:11.5px; color:#5d6470; text-align:right;">{{ idx + 1 }}</span>
              <span style="font-size:13px; font-weight:600;">{{ m.name }}</span>
              <span style="font-size:11.5px; color:#aab0bb;">{{ membershipLabel(m) }}</span>
              <span style="font-size:12px; color:#aab0bb;">{{ m.joinDate }}</span>
              <span style="font-size:12px;">{{ m.daysRegistered }}d</span>
              <span style="font-size:12px; text-align:center;">{{ m.totalPurchases }}</span>
              <span style="font-size:12px; text-align:center;" :style="{ color: m.longestStreak >= 3 ? '#8ee0ab' : '' }">{{ m.longestStreak }}x</span>
              <span style="font-size:11px; font-weight:600;" :style="{ color: statusColor(m.membershipStatus) }">{{ m.membershipStatus }}</span>
            </div>
            <!-- Expanded: full purchase history -->
            <div v-if="expandedMember === m.id" style="padding:12px 18px 16px; background:#0d0f12; border-bottom:1px solid #1c2026;">
              <div style="font-size:12px; color:#5d6470; margin-bottom:8px;">
                Registered {{ m.daysRegistered }} days ago · {{ m.totalPurchases }} plan{{ m.totalPurchases === 1 ? '' : 's' }} purchased · Longest streak: {{ m.longestStreak }}x · Current streak: {{ m.currentStreak }}x
              </div>
              <div v-if="!m.purchases.length" style="font-size:12.5px; color:#5d6470;">No subscription purchases recorded.</div>
              <div v-else>
                <div style="display:grid; grid-template-columns:90px 1fr 80px; gap:6px; font-size:11px; color:#5d6470; margin-bottom:6px;">
                  <span>Date</span><span>Plan</span><span>Amount</span>
                </div>
                <div v-for="(p, i) in m.purchases" :key="i" style="display:grid; grid-template-columns:90px 1fr 80px; gap:6px; padding:5px 0; border-bottom:1px solid #1a1e24;">
                  <span style="font-size:12px; color:#aab0bb;">{{ p.date }}</span>
                  <span style="font-size:12px;">{{ p.plan }}</span>
                  <span style="font-size:12px; color:#5bb8f5;">₱{{ p.amount.toLocaleString() }}</span>
                </div>
              </div>
            </div>
          </template>
        </div>
        </div><!-- end rs-analytics-table -->
        </div><!-- end rs-card -->
      </template>
    </template>
    <!-- Pending receipt void requests - super admin only -->
    <div v-if="currentUser?.role === 'superadmin' && receiptVoidRequests?.length" class="rs-card" style="padding:0; margin-top:22px;">
      <div style="padding:12px 18px; font-weight:700; font-size:13.5px; border-bottom:1px solid #1c2026; color:#f3c44b;">
        Pending sales void requests ({{ receiptVoidRequests.length }})
      </div>
      <div v-for="r in receiptVoidRequests" :key="r.id" style="display:flex; align-items:center; gap:12px; padding:12px 18px; border-bottom:1px solid #1c2026;">
        <div style="flex:1;">
          <div style="font-size:13px; font-weight:600;">{{ r.name }}</div>
          <div style="font-size:11.5px; color:#aab0bb; margin-top:2px;">
            {{ kindLabel(r.kind) }} · ₱{{ r.total }} · Reason: {{ r.voidReason }} · Requested by {{ r.voidRequestedBy }}
          </div>
        </div>
        <button class="rs-btn-secondary" style="padding:5px 10px; font-size:12px; color:#8ee0ab; border-color:#245a34;" @click="reviewFor=r; rejectionReason=''">Review</button>
      </div>
    </div>

    <!-- Void request modal -->
    <div v-if="voidFor" style="position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:60;">
      <div style="width:420px;background:#13161b;border:1px solid #232730;border-radius:14px;padding:24px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div style="font-weight:800;font-size:16px;">Request void</div>
          <button @click="voidFor=null" style="background:transparent;border:none;color:#8a909b;cursor:pointer;">✕</button>
        </div>
        <div style="background:#1c2128;border-radius:8px;padding:12px;margin-bottom:14px;font-size:13px;">
          <div style="font-weight:600;margin-bottom:4px;">{{ voidFor.name }}</div>
          <div style="color:#aab0bb;font-size:12px;">
            {{ kindLabel(voidFor.kind) }} · ₱{{ (voidFor.amount || voidFor.total)?.toLocaleString() }}
          </div>
        </div>
        <p style="font-size:12.5px;color:#aab0bb;margin:0 0 14px;">This requires super admin approval before the sale is removed from reports.</p>
        <label style="font-size:12px;color:#9aa1ab;display:block;margin-bottom:6px;">Reason for void</label>
        <input v-model="voidReason" class="rs-input" placeholder="e.g. Wrong client, duplicate entry..." style="margin-bottom:10px;" />
        <div v-if="voidError" style="color:#e36b6b;font-size:12.5px;margin-bottom:10px;">{{ voidError }}</div>
        <div style="display:flex;gap:8px;">
          <button class="rs-btn-secondary" style="flex:1;justify-content:center;" @click="voidFor=null">Cancel</button>
          <button class="rs-btn-secondary" style="flex:1;justify-content:center;color:#e88;border-color:#5a2424;" :disabled="!voidReason" @click="submitReceiptVoid">Submit request</button>
        </div>
      </div>
    </div>

    <!-- Review void modal (super admin) -->
    <div v-if="reviewFor" style="position:fixed;inset:0;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;z-index:60;">
      <div style="width:420px;background:#13161b;border:1px solid #232730;border-radius:14px;padding:24px;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <div style="font-weight:800;font-size:16px;">Review void request</div>
          <button @click="reviewFor=null" style="background:transparent;border:none;color:#8a909b;cursor:pointer;">✕</button>
        </div>
        <div style="background:#1c2128;border-radius:8px;padding:12px;margin-bottom:14px;font-size:13px;">
          <div style="font-weight:600;margin-bottom:4px;">{{ reviewFor.name }}</div>
          <div style="color:#aab0bb;font-size:12px;">{{ kindLabel(reviewFor.kind) }} · ₱{{ reviewFor.total }}</div>
          <div style="color:#f3c44b;margin-top:8px;font-size:12px;">Void reason: "{{ reviewFor.voidReason }}"</div>
          <div style="color:#7a8190;margin-top:2px;font-size:11.5px;">Requested by {{ reviewFor.voidRequestedBy }}</div>
        </div>
        <p style="font-size:12.5px;color:#aab0bb;margin:0 0 14px;">
          <b>Approve</b> to permanently remove this sale from all reports.<br>
          <b>Reject</b> to keep it.
        </p>
        <label style="font-size:12px;color:#9aa1ab;display:block;margin-bottom:6px;">Rejection reason <span style="color:#5d6470;">(if rejecting)</span></label>
        <input v-model="rejectionReason" class="rs-input" placeholder="Optional" style="margin-bottom:14px;" />
        <div style="display:flex;gap:8px;">
          <button class="rs-btn-secondary" style="flex:1;justify-content:center;" @click="reviewFor=null">Cancel</button>
          <button class="rs-btn-secondary" style="flex:1;justify-content:center;color:#e88;border-color:#5a2424;" @click="reviewReceiptVoid('reject')">Reject</button>
          <button class="rs-btn-primary" style="flex:1;justify-content:center;" @click="reviewReceiptVoid('approve')">Approve void</button>
        </div>
      </div>
    </div>

  </div>
</template>

<style scoped>
.rs-att-row {
  display: grid;
  grid-template-columns: 100px minmax(120px, 1fr) 90px 80px 190px;
  gap: 14px;
  align-items: center;
  padding: 10px 18px;
  border-bottom: 1px solid #1c2026;
}
.rs-bal-row { display: flex; justify-content: space-between; gap: 10px; color: #aab0bb; padding: 4px 0; }
.rs-bal-sub { border-top: 1px solid #1f242c; margin: 2px 0; padding-top: 8px; color: #e6e8eb; font-weight: 700; }
@media (max-width: 768px) {
  /* Summary bar: 2 cols on mobile */
  [style*="--rs-cols: 5"] {
    grid-template-columns: repeat(2, 1fr) !important;
  }
  /* Period buttons wrap */
  .rs-period-bar { flex-wrap: wrap; }
  .rs-remit-cards { grid-template-columns: repeat(2, 1fr) !important; }
  /* Member analytics table scroll */
  .rs-analytics-table { overflow-x: auto; }
  .rs-analytics-table > div { min-width: 600px; }
}
</style>
