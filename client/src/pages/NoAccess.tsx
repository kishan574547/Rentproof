import { Link } from "react-router-dom";
import { ShieldX } from "lucide-react";

export default function NoAccess() {
  return (
    <main className="min-h-screen bg-bg flex items-center justify-center px-6">
      <div className="w-full max-w-sm text-center">
        <ShieldX size={40} className="mx-auto text-coral" />
        <h1 className="font-display font-bold text-2xl text-navy mt-4">No access</h1>
        <p className="text-navy-soft text-sm mt-2">
          This page belongs to a tenancy you're not part of. If you were invited, use the invite
          link you were sent.
        </p>
        <Link to="/tenancies" className="inline-block mt-6 text-teal font-semibold text-sm hover:underline">
          Go to my tenancies
        </Link>
      </div>
    </main>
  );
}
