import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ShieldX, ArrowLeft } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";

export default function NoAccess() {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-6">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-md"
      >
        <Card className="p-12 text-center">
          <motion.div
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ delay: 0.2, type: "spring", stiffness: 200 }}
            className="w-20 h-20 rounded-full bg-coral-soft grid place-items-center mx-auto mb-6"
          >
            <ShieldX size={40} className="text-coral" />
          </motion.div>

          <h1 className="font-display font-bold text-2xl text-navy mb-3">No access</h1>
          <p className="text-navy-soft mb-8">
            This page belongs to a tenancy you're not part of. If you were invited, use the invite
            link you were sent.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/tenancies">
              <Button>
                <ArrowLeft size={16} className="inline mr-2" />
                Go to my tenancies
              </Button>
            </Link>
            <Link to="/">
              <Button variant="secondary">Back to home</Button>
            </Link>
          </div>
        </Card>
      </motion.div>
    </div>
  );
}
