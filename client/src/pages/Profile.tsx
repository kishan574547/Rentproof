import { useAuth } from "../auth/AuthContext";

export default function Profile() {
  const { user, logout } = useAuth();
  return (
    <div className="max-w-xl">
      <h1 className="font-display font-bold text-2xl text-navy mb-6">Profile</h1>
      <div className="bg-white rounded-2xl border border-navy/10 p-6 space-y-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70">Name</p>
          <p className="text-navy font-semibold mt-0.5">{user?.displayName ?? "—"}</p>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-navy-soft/70">Email</p>
          <p className="text-navy font-semibold mt-0.5">{user?.email ?? "—"}</p>
        </div>
        <p className="text-xs text-navy-soft/70 pt-2 border-t border-navy/10">
          RentProof never asks for ID documents, bank details, or government ID numbers.
        </p>
        <button
          onClick={logout}
          className="rounded-xl border border-coral/40 text-coral font-semibold px-4 py-2.5 text-sm hover:bg-coral-soft transition-colors"
        >
          Log out
        </button>
      </div>
    </div>
  );
}
