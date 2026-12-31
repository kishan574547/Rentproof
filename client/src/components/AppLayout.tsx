import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { Home, LayoutList, PlusCircle, Bell, User as UserIcon, LogOut, MessageSquare } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { api } from "../lib/api";
import ChatPanel, { useChatController } from "./ChatPanel";

/**
 * Shared shell for all signed-in pages:
 *  - Desktop: Left side panel (one-column navigation + Chat drawer)
 *  - Phone: Top bar + bottom tabs + floating Chat Assistant button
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
      {/* Subtle animated ambient background orbs (disabled automatically under prefers-reduced-motion) */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <div className="rp-ambient-orb-1 absolute -top-24 right-0 w-96 h-96 rounded-full bg-teal/8 blur-3xl" />
        <div className="rp-ambient-orb-2 absolute bottom-0 left-1/3 w-80 h-80 rounded-full bg-gold/8 blur-3xl" />
      </div>

      {/* Desktop Left Side Panel (One-column navigation) */}
      <aside className="hidden lg:flex flex-col fixed inset-y-0 left-0 w-64 bg-white border-r border-navy/10 z-20">
        {/* Logo */}
        <div className="p-4 border-b border-navy/5">
          <Link to="/tenancies" className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold">
              R
            </span>
            <span className="font-display font-bold text-lg text-navy">RentProof</span>
          </Link>
        </div>

        {/* One-column navigation */}
        <nav className="flex-1 p-3 space-y-1" aria-label="Main navigation">
          {navItems.map(({ to, label, end, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                  isActive ? "bg-teal-soft text-teal" : "text-navy-soft hover:bg-bg"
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

        {/* User info and logout at bottom */}
        <div className="p-3 border-t border-navy/5 space-y-2">
          <div className="px-3 py-2 rounded-lg bg-bg text-xs text-navy-soft">
            <span className="block text-[10px] uppercase tracking-wide mb-0.5">Signed in as</span>
            <span className="font-semibold text-navy truncate block">{user?.displayName ?? user?.email}</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-coral hover:bg-coral-soft transition-colors"
          >
            <LogOut size={16} /> Log out
          </button>
        </div>
      </aside>

      {/* Tablet simplified sidebar (768-1023px) */}
      <aside className="hidden md:flex lg:hidden flex-col fixed inset-y-0 left-0 w-48 bg-white border-r border-navy/10 z-20">
        <div className="p-3 border-b border-navy/5">
          <Link to="/tenancies" className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold text-sm">
              R
            </span>
            <span className="font-display font-bold text-base text-navy">RentProof</span>
          </Link>
        </div>
        <nav className="flex-1 p-2 space-y-1" aria-label="Main navigation">
          {navItems.map(({ to, label, end, icon: Icon, badge }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `relative flex items-center gap-2 rounded-lg px-2 py-2 text-xs font-semibold transition-colors ${
                  isActive ? "bg-teal-soft text-teal" : "text-navy-soft hover:bg-bg"
                }`
              }
            >
              <Icon size={16} className="shrink-0" />
              <span className="truncate">{label}</span>
              {badge > 0 && (
                <span className="ml-auto rounded-full bg-coral text-white text-[9px] font-bold px-1 py-0.5">
                  {badge > 9 ? "9+" : badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="p-2 border-t border-navy/5 space-y-1">
          <div className="px-2 py-1.5 rounded-lg bg-bg text-[10px] text-navy-soft">
            <span className="font-semibold text-navy truncate block">{user?.displayName ?? user?.email}</span>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold text-coral hover:bg-coral-soft transition-colors"
          >
            <LogOut size={14} /> Log out
          </button>
        </div>
      </aside>

      {/* Desktop Chat Drawer (slides in from left beside menu) */}
      <div className="hidden lg:block">
        <ChatPanel variant="drawer" tenancyId={activeTenancyId} controller={chatController} open={chatDrawerOpen} onClose={() => setChatDrawerOpen(false)} />
      </div>

      {/* Tablet Chat Drawer */}
      <div className="hidden md:block lg:hidden">
        <ChatPanel variant="drawer" tenancyId={activeTenancyId} controller={chatController} open={chatDrawerOpen} onClose={() => setChatDrawerOpen(false)} />
      </div>

      {/* Desktop floating chat button */}
      <button
        type="button"
        onClick={() => setChatDrawerOpen(true)}
        className="hidden lg:flex fixed bottom-6 left-72 w-12 h-12 rounded-full bg-navy text-gold shadow-lg items-center justify-center z-30 border-2 border-gold/40 hover:scale-105 transition-transform"
        aria-label="Open Chat Assistant"
      >
        <MessageSquare size={20} />
      </button>

      {/* Tablet floating chat button */}
      <button
        type="button"
        onClick={() => setChatDrawerOpen(true)}
        className="hidden md:flex lg:hidden fixed bottom-6 left-56 w-11 h-11 rounded-full bg-navy text-gold shadow-lg items-center justify-center z-30 border-2 border-gold/40 hover:scale-105 transition-transform"
        aria-label="Open Chat Assistant"
      >
        <MessageSquare size={18} />
      </button>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-navy/10 px-4 py-3 flex items-center justify-between">
        <Link to="/tenancies" className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold text-sm">
            R
          </span>
          <span className="font-display font-bold text-navy">RentProof</span>
        </Link>
        <button
          type="button"
          onClick={handleLogout}
          className="text-xs font-semibold text-coral flex items-center gap-1 rounded-lg px-2.5 py-1.5 hover:bg-coral-soft"
        >
          <LogOut size={15} /> Log out
        </button>
      </header>

      {/* Mobile floating Chat Assistant button & bottom sheet */}
      <div className="md:hidden">
        <ChatPanel variant="mobile" tenancyId={activeTenancyId} controller={chatController} />
      </div>

      {/* Main page content - centered, max-width 1200px */}
      <main className="md:ml-48 lg:ml-64 px-4 sm:px-8 py-6 pb-24 md:pb-10 max-w-[1200px] mx-auto">
        <Outlet />
      </main>

      {/* Phone bottom tabs */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-navy/10 flex justify-around py-2 px-1"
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
