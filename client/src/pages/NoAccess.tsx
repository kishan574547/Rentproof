import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ShieldX, ArrowLeft } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";
import BackButton from "../components/BackButton";

export default function NoAccess() {
  return (
    <div className="py-10 px-4 flex flex-col items-center justify-center">
      <div className="w-full max-w-md">
        <BackButton fallback="/tenancies" />
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.3 }}
        >
          <Card className="p-10 text-center">
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ delay: 0.15, type: "spring", stiffness: 200 }}
              className="w-20 h-20 rounded-full bg-coral-soft grid place-items-center mx-auto mb-6"
            >
              <ShieldX size={40} className="text-coral" />
            </motion.div>

            <h1 className="font-display font-bold text-2xl text-navy mb-3">No access</h1>
            <p className="text-navy-soft mb-8 text-sm leading-relaxed">
              This page belongs to a tenancy you are not part of. If you were invited, open the single-use invite link
              you received.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Link to="/tenancies">
                <Button>
                  <ArrowLeft size={16} className="inline mr-2" />
                  My tenancies
                </Button>
              </Link>
              <Link to="/">
                <Button variant="secondary">Back to home</Button>
              </Link>
            </div>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
