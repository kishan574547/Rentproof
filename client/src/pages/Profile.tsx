import { useAuth } from "../auth/AuthContext";
import { motion } from "framer-motion";
import { LogOut, User, Mail, Shield } from "lucide-react";
import InnerPageShell from "../components/ui/InnerPageShell";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";

export default function Profile() {
  const { user, logout } = useAuth();

  return (
    <InnerPageShell title="Profile" subtitle="Your account information and preferences.">
      <div className="max-w-xl space-y-6">
        {/* User info card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
        >
          <Card className="p-8">
            <div className="flex items-start gap-6 mb-6">
              <div className="w-20 h-20 rounded-full bg-gradient-to-br from-navy to-navy-soft grid place-items-center flex-shrink-0">
                <User size={36} className="text-gold" />
              </div>
              <div className="flex-1">
                <h2 className="font-display font-bold text-2xl text-navy mb-1">
                  {user?.displayName ?? "User"}
                </h2>
                <p className="text-navy-soft">{user?.email ?? "—"}</p>
              </div>
            </div>

            <div className="space-y-4 pt-6 border-t border-navy/10">
              <div className="flex items-center gap-3">
                <Mail size={18} className="text-teal" />
                <div>
                  <p className="text-xs text-navy-soft/70">Email</p>
                  <p className="font-semibold text-navy">{user?.email ?? "—"}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <Shield size={18} className="text-teal" />
                <div>
                  <p className="text-xs text-navy-soft/70">Privacy</p>
                  <p className="text-sm text-navy-soft">
                    RentProof never asks for ID documents, bank details, or government ID numbers.
                  </p>
                </div>
              </div>
            </div>
          </Card>
        </motion.div>

        {/* Actions */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
        >
          <Card className="p-6">
            <h3 className="font-display font-semibold text-navy mb-4">Account actions</h3>
            <Button variant="danger" onClick={logout}>
              <LogOut size={16} className="inline mr-2" />
              Log out
            </Button>
          </Card>
        </motion.div>
      </div>
    </InnerPageShell>
  );
}
