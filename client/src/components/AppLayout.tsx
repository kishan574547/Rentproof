import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { Home, LayoutList, PlusCircle, User as UserIcon, LogOut } from "lucide-react";
import { useAuth } from "../auth/AuthContext";

const navItems = [
  { to: "/tenancies", label: "My tenancies", icon: LayoutList },
  { to: "/tenancies/new", label: "New", icon: PlusCircle },
  { to: "/profile", label: "Profile", icon: UserIcon },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      {navItems.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
              isActive ? "bg-teal-soft text-teal" : "text-navy-soft hover:bg-bg"
            }`
          }
        >
          <Icon size={18} />
          {label}
        </NavLink>
      ))}
    </>
  );
}

/** Shared shell for all signed-in pages: sidebar (desktop) + bottom tabs (phone). */
export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-bg">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex flex-col fixed inset-y-0 left-0 w-60 bg-white border-r border-navy/10 p-5">
        <Link to="/tenancies" className="flex items-center gap-2 mb-8 px-2">
          <span className="w-8 h-8 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold">
            R
          </span>
          <span className="font-display font-bold text-lg text-navy">RentProof</span>
        </Link>
        <nav className="flex flex-col gap-1">
          <NavLinks />
        </nav>
        <div className="mt-auto">
          <p className="px-4 text-xs text-navy-soft/70 truncate">{user?.displayName ?? user?.email}</p>
          <button
            onClick={handleLogout}
            className="mt-2 flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-coral hover:bg-coral-soft transition-colors"
          >
            <LogOut size={18} /> Log out
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="md:hidden sticky top-0 z-10 bg-white/90 backdrop-blur border-b border-navy/10 px-4 py-3 flex items-center justify-between">
        <Link to="/tenancies" className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-navy text-gold grid place-items-center font-display font-bold text-sm">
            R
          </span>
          <span className="font-display font-bold text-navy">RentProof</span>
        </Link>
        <button
          onClick={handleLogout}
          className="text-sm font-semibold text-coral flex items-center gap-1"
        >
          <LogOut size={16} /> Log out
        </button>
      </header>

      {/* Content */}
      <main className="md:ml-60 px-4 sm:px-8 py-6 pb-24 md:pb-10 max-w-5xl">
        <Outlet />
      </main>

      {/* Mobile bottom tabs */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-10 bg-white border-t border-navy/10 flex justify-around py-2">
        {navItems.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 text-[11px] font-semibold px-3 py-1 rounded-lg ${
                isActive ? "text-teal" : "text-navy-soft"
              }`
            }
          >
            <Icon size={20} />
            {label}
          </NavLink>
        ))}
        <NavLink
          to="/"
          className="flex flex-col items-center gap-0.5 text-[11px] font-semibold px-3 py-1 rounded-lg text-navy-soft"
        >
          <Home size={20} />
          Home
        </NavLink>
      </nav>
    </div>
  );
}
