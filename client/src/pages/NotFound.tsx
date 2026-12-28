import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Home, Search } from "lucide-react";
import Button from "../components/ui/Button";
import Card from "../components/ui/Card";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-bg flex items-center justify-center px-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="w-full max-w-md"
      >
        <Card className="p-12 text-center">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-7xl font-display font-bold text-teal mb-4"
          >
            404
          </motion.div>

          <h1 className="font-display font-bold text-2xl text-navy mb-3">Page not found</h1>
          <p className="text-navy-soft mb-8">
            The page you're looking for doesn't exist or has been moved.
          </p>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/">
              <Button>
                <Home size={16} className="inline mr-2" />
                Back to home
              </Button>
            </Link>
            <Link to="/tenancies">
              <Button variant="secondary">
                <Search size={16} className="inline mr-2" />
                My tenancies
              </Button>
            </Link>
          </div>
        </Card>
      </motion.div>
    </div>
  );
}
