<script setup>
const { user, logout } = useAuth();
const route = useRoute();

// Sub-settings pages — shown under Settings as child links
const settingsChildren = computed(() => {
  const base = [
    { to: "/membership-plans",  label: "Membership plans" },
    { to: "/services",          label: "Services" },
    { to: "/inventory",         label: "Inventory settings" },
    { to: "/thresholds",        label: "Rank thresholds" },
    { to: "/settings",          label: "Gym settings" },
    { to: "/receipt-settings",  label: "Receipt settings" },
  ];
  if (user.value?.role === "superadmin") {
    base.push({ to: "/clear-data", label: "Clear report data" });
  }
  return base;
});

const settingsChildPaths = computed(() =>
  settingsChildren.value.map((c) => c.to)
);
const settingsOpen = computed(() =>
  settingsChildPaths.value.includes(route.path)
);

const navByRole = {
  superadmin: [
    { to: "/",         label: "Dashboard" },
    { to: "/checkin",  label: "Check-in" },
    { to: "/pos",      label: "Point-of-Sale" },
    { to: "/members",  label: "Gym members" },
    { to: "/receipts", label: "Receipts" },
    { to: "/remittance", label: "Sales remittance" },
    { to: "/reports",  label: "Reports" },
    { to: "/monitor",  label: "Lobby monitor" },
    { to: "/membership-plans", label: "Settings", hasChildren: true },
    { to: "/users",    label: "User accounts" },
    { to: "/audit",    label: "Audit trail" },
    { to: "/loginlogs",    label: "Login logs" },
    { to: "/member-logs",  label: "Member check-in logs" },
    { to: "/account",      label: "My account" },
  ],
  admin: [
    { to: "/",         label: "Dashboard" },
    { to: "/checkin",  label: "Check-in" },
    { to: "/pos",      label: "Point-of-Sale" },
    { to: "/members",  label: "Gym members" },
    { to: "/receipts", label: "Receipts" },
    { to: "/remittance", label: "Sales remittance" },
    { to: "/reports",  label: "Reports" },
    { to: "/monitor",  label: "Lobby monitor" },
    { to: "/membership-plans", label: "Settings", hasChildren: true },
    { to: "/account",  label: "My account" },
  ],
  user: [
    { to: "/",         label: "Dashboard" },
    { to: "/checkin",  label: "Check-in" },
    { to: "/pos",      label: "Point-of-Sale" },
    { to: "/members",  label: "Gym members" },
    { to: "/receipts", label: "Receipts" },
    { to: "/remittance", label: "Sales remittance" },
    { to: "/reports",  label: "Reports" },
    { to: "/monitor",  label: "Lobby monitor" },
    { to: "/account",  label: "My account" },
  ],
  member: [{ to: "/profile", label: "My profile" }],
};

const nav = computed(() => navByRole[user.value?.role] || []);
const roleLabel = computed(() => ({ superadmin: "Super admin", admin: "Regular admin", user: "Normal user", member: "Gym member" }[user.value?.role]));
</script>

<template>
  <div style="width: 248px; background: #111419; border-right: 1px solid #1f242c; display: flex; flex-direction: column; padding: 24px 16px; min-height: 100vh;">
    <div style="display: flex; align-items: center; gap: 10px; padding: 0 8px 28px;">
      <img src="/logo.png" alt="Rank S logo" style="width: 40px; height: 40px; object-fit: contain;" />
      <div style="flex:1;">
        <div style="font-weight: 800; font-size: 17px; letter-spacing: 0.5px;">RANK S</div>
        <div style="font-size: 11px; color: #6b7280;">Fitness gym</div>
      </div>
    </div>

    <div style="flex: 1;">
      <template v-for="n in nav" :key="n.to">
        <!-- Nav item with children (Settings) -->
        <template v-if="n.hasChildren">
          <NuxtLink
            :to="n.to"
            style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; margin-bottom: 2px; border-radius: 8px; text-decoration: none; font-size: 13.5px;"
            :style="{ background: settingsOpen ? '#161b22' : 'transparent', color: settingsOpen ? '#5bb8f5' : '#aab0bb', fontWeight: settingsOpen ? 600 : 500 }"
          >
            {{ n.label }}
            <span style="margin-left: auto; font-size: 10px; color: #5d6470;">{{ settingsOpen ? '▾' : '▸' }}</span>
          </NuxtLink>
          <!-- Sub-items shown when settings is open -->
          <div v-if="settingsOpen" style="margin-bottom: 4px;">
            <NuxtLink
              v-for="c in settingsChildren" :key="c.to"
              :to="c.to"
              style="display: flex; align-items: center; padding: 8px 12px 8px 28px; margin-bottom: 2px; border-radius: 8px; text-decoration: none; font-size: 12.5px;"
              :style="{ background: route.path === c.to ? '#1c2128' : 'transparent', color: route.path === c.to ? '#5bb8f5' : route.path.includes('clear') && c.to === '/clear-data' ? '#e88' : '#7a8190', fontWeight: route.path === c.to ? 600 : 400 }"
            >
              <span v-if="c.to === '/clear-data'" style="color:#e88;">{{ c.label }}</span>
              <span v-else>{{ c.label }}</span>
            </NuxtLink>
          </div>
        </template>
        <!-- Regular nav item -->
        <NuxtLink
          v-else
          :to="n.to"
          style="display: flex; align-items: center; gap: 10px; padding: 10px 12px; margin-bottom: 4px; border-radius: 8px; text-decoration: none; font-size: 13.5px;"
          :style="{ background: route.path === n.to ? '#1c2128' : 'transparent', color: route.path === n.to ? '#5bb8f5' : '#aab0bb', fontWeight: route.path === n.to ? 600 : 500 }"
        >
          {{ n.label }}
        </NuxtLink>
      </template>
    </div>

    <div v-if="user?.role !== 'member'" style="border-top: 1px solid #1f242c; padding-top: 14px; margin-top: 14px;">
      <a href="/lobby" target="_blank" style="display: block; font-size: 11.5px; color: #5bb8f5; text-decoration: none; margin-bottom: 6px;">Open lobby display ↗</a>
      <a href="/kiosk" target="_blank" style="display: block; font-size: 11.5px; color: #5bb8f5; text-decoration: none; margin-bottom: 6px;">Open self-check-in kiosk ↗</a>
      <a href="/member-login" target="_blank" style="display: block; font-size: 11.5px; color: #5bb8f5; text-decoration: none; margin-bottom: 12px;">Open member account login ↗</a>
    </div>

    <div style="border-top: 1px solid #1f242c; padding-top: 14px; margin-top: 0;">
      <div style="font-size: 13px; font-weight: 600;">{{ user?.name }}</div>
      <div style="font-size: 11.5px; color: #6b7280; margin-bottom: 10px;">{{ roleLabel }}</div>
      <button @click="logout" style="font-size: 12.5px; color: #d4534f; background: transparent; border: 1px solid #2a2f38; border-radius: 7px; padding: 7px 10px; cursor: pointer; width: 100%;">
        Log out
      </button>
    </div>
  </div>
</template>
