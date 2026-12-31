import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Home, LayoutList, PlusCircle, Bell, User as UserIcon, LogOut, Sparkles } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { api } from "../lib/api";
import ChatPanel, { useChatController } from "./ChatPanel";

/**
 * Shared shell for all signed-in pages:
 *  - Desktop & Tablet: Clean left navigation sidebar + sidebar AI Assistant trigger + bottom-right SaaS AI pill & right slide-over drawer
 *  - Phone: Top bar + bottom tabs + non-overlapping bottom-right AI Assistant button & sheet
 */
export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);

  const match = location.pathname.match(/^\/tenancies\/([^/]+)/);
  const activeTenancyId = match && match[1] !== "new" ? match[1] : undefined;
  const chatController = useChatController(activeTenancyId);

  const refreshUnread = () => {
    api<{ unreadCount?: number; notifications?: Array<{ read?: boolean }> }>("/notifications")
      .then((d) => {
        const count =
          typeof d.unreadCount === "number"
            ? d.unreadCount
            : (d.notifications ?? []).filter((n) => !n.read).length;
        setUnreadCount(count);
      })
      .catch(() => {});
  };

  useEffect(() => {
    refreshUnread();
    const onNotifUpdated = () => refreshUnread();
    window.addEventListener("rp:notifications-updated", onNotifUpdated);
    return () => window.removeEventListener("rp:notifications-updated", onNotifUpdated);
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const navItems = [
    { to: "/tenancies", label: "Dashboard", end: true, icon: LayoutList, badge: 0 },
    { to: "/tenancies/new", label: "New tenancy", end: true, icon: PlusCircle, badge: 0 },
    { to: "/notifications", label: "Notifications", end: true, icon: Bell, badge: unreadCount },
    { to: "/profile", label: "Profile", end: true, icon: UserIcon, badge: 0 },
  ];

  return (
    <div className="min-h-screen relative overflow-x-hidden">
      {/* Subtle animated ambient background orbs */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <div className="rp-ambient-orb-1 absolute -top-24 right-0 w-96 h-96 rounded-full bg-teal/8 blur-3xl" />
        <div className="rp-ambient-orb-2 absolute bottom-0 left-1/3 w-80 h-80 rounded-full bg-gold/8 blur-3xl" />
      </div>

      {/* Desktop Left Sidebar (lg+) */}
      <aside className="hidden lg:flex flex-col fixed inset-y-0 left-0 w-64 bg-white border-r border-navy/10 z-20">
        {/* Brand */}
        <div className="px-5 py-4 border-b border-navy/5">
          <Link to="/tenancies" className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold shadow-xs">
              R
            </span>
            <div>
              <span className="font-display font-bold text-lg text-navy block leading-none">RentProof</span>
              <span className="text-[10px] font-medium text-navy-soft/70">Deposit Evidence Suite</span>
            </div>
          </Link>
        </div>

        {/* Main Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Main navigation">
          {navItems.map(({ to, label, end, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all ${
                  isActive
                    ? "bg-teal-soft text-teal shadow-2xs"
                    : "text-navy-soft hover:bg-bg hover:text-navy"
                }`
              }
            >
              <Icon size={18} className="shrink-0" />
              <span className="truncate">{label}</span>
              {badge > 0 && (
                <span className="ml-auto rounded-full bg-coral text-white text-[10px] font-bold px-1.5 py-0.5">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Integrated AI Assistant Card + Account Footer */}
        <div className="p-3 border-t border-navy/5 space-y-2.5">
          <button
            type="button"
            onClick={() => setChatDrawerOpen(true)}
            className="w-full flex items-center gap-3 rounded-xl border border-navy/10 bg-gradient-to-r from-navy to-navy-soft text-white px-3.5 py-2.5 text-left shadow-xs hover:shadow-md transition-all group"
          >
            <span className="w-8 h-8 rounded-lg bg-white/10 text-gold grid place-items-center shrink-0 group-hover:scale-105 transition-transform">
              <Sparkles size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-semibold leading-tight">AI Assistant</span>
              <span className="block text-[10px] text-white/70 truncate">Ask about steps &amp; balance</span>
            </span>
          </button>

          <div className="px-3 py-2 rounded-xl bg-bg text-xs text-navy-soft border border-navy/5">
            <span className="block text-[10px] uppercase tracking-wider text-navy-soft/70 mb-0.5">Signed in as</span>
            <span className="font-semibold text-navy truncate block">{user?.displayName ?? user?.email}</span>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-coral hover:bg-coral-soft transition-colors"
          >
            <LogOut size={15} /> Log out
          </button>
        </div>
      </aside>

      {/* Tablet Sidebar (md to lg) */}
      <aside className="hidden md:flex lg:hidden flex-col fixed inset-y-0 left-0 w-52 bg-white border-r border-navy/10 z-20">
        <div className="p-3.5 border-b border-navy/5">
          <Link to="/tenancies" className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold text-sm">
              R
            </span>
            <span className="font-display font-bold text-base text-navy">RentProof</span>
          </Link>
        </div>
        <nav className="flex-1 p-2.5 space-y-1" aria-label="Main navigation">
          {navItems.map(({ to, label, end, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors ${
                  isActive ? "bg-teal-soft text-teal" : "text-navy-soft hover:bg-bg"
                }`
              }
            >
              <Icon size={16} className="shrink-0" />
              <span className="truncate">{label}</span>
              {badge > 0 && (
                <span className="ml-auto rounded-full bg-coral text-white text-[9px] font-bold px-1.5 py-0.5">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="p-2.5 border-t border-navy/5 space-y-2">
          <button
            type="button"
            onClick={() => setChatDrawerOpen(true)}
            className="w-full flex items-center gap-2 rounded-lg bg-navy text-white px-2.5 py-2 text-xs font-semibold hover:bg-navy-soft transition-colors"
          >
            <Sparkles size={14} className="text-gold shrink-0" />
            <span className="truncate">AI Assistant</span>
          </button>
          <div className="px-2.5 py-1.5 rounded-lg bg-bg text-[11px] text-navy-soft">
            <span className="font-semibold text-navy truncate block">{user?.displayName ?? user?.email}</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-coral hover:bg-coral-soft transition-colors"
          >
            <LogOut size={14} /> Log out
          </button>
        </div>
      </aside>

      {/* Desktop & Tablet Right-Side AI Assistant Drawer */}
      <div className="hidden md:block">
        <ChatPanel
          variant="drawer"
          tenancyId={activeTenancyId}
          controller={chatController}
          open={chatDrawerOpen}
          onClose={() => setChatDrawerOpen(false)}
        />
      </div>

      {/* Desktop & Tablet Clean Bottom-Right AI Assistant Pill (never overlaps left sidebar or content cards) */}
      {!chatDrawerOpen && (
        <button
          type="button"
          onClick={() => setChatDrawerOpen(true)}
          className="hidden md:inline-flex fixed bottom-5 right-6 z-30 items-center gap-2 rounded-full bg-navy text-white pl-3.5 pr-4 py-2.5 shadow-lg ring-1 ring-white/15 hover:bg-navy-soft hover:shadow-xl transition-all"
          aria-label="Open Chat Assistant"
        >
          <Sparkles size={16} className="text-gold shrink-0" />
          <span className="text-xs font-semibold tracking-wide">AI Assistant</span>
        </button>
      )}

      {/* Mobile Top Bar */}
      <header className="md:hidden sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-navy/10 px-4 py-3 flex items-center justify-between">
        <Link to="/tenancies" className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold text-sm">
            R
          </span>
          <span className="font-display font-bold text-navy">RentProof</span>
        </Link>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleLogout}
            className="text-xs font-semibold text-coral flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-coral-soft"
          >
            <LogOut size={15} /> Log out
          </button>
        </div>
      </header>

      {/* Mobile AI Assistant Button & Bottom Sheet */}
      <div className="md:hidden">
        <ChatPanel variant="mobile" tenancyId={activeTenancyId} controller={chatController} />
      </div>

      {/* Main Page Content */}
      <main className="md:ml-52 lg:ml-64 px-4 sm:px-8 py-6 pb-28 md:pb-16">
        <div className="max-w-5xl mx-auto">
          <Outlet />
        </div>
      </main>

      {/* Phone Bottom Tabs */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 backdrop-blur border-t border-navy/10 flex justify-around py-2 px-1"
      >
        {navItems.map(({ to, label, end, icon: Icon, badge }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `relative flex flex-col items-center gap-0.5 text-[10px] font-semibold px-2 py-1 rounded-lg ${
                isActive ? "text-teal" : "text-navy-soft"
              }`
            }
          >
            <div className="relative">
              <Icon size={19} />
              {badge > 0 && (
                <span className="absolute -top-1 -right-2 rounded-full bg-coral text-white text-[9px] font-bold px-1 leading-tight">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </div>
            <span className="truncate max-w-16">{label}</span>
          </NavLink>
        ))}
        <NavLink
          to="/"
          className="flex flex-col items-center gap-0.5 text-[10px] font-semibold px-2 py-1 rounded-lg text-navy-soft"
        >
          <Home size={19} />
          <span>Home</span>
        </NavLink>
      </nav>
    </div>
  );
}
