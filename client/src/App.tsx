import { Routes, Route } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import RequireAuth from "./components/RequireAuth";
import AppLayout from "./components/AppLayout";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ForgotPassword from "./pages/ForgotPassword";
import Join from "./pages/Join";
import Tenancies from "./pages/Tenancies";
import TenancyNew from "./pages/TenancyNew";
import TenancyDetail from "./pages/TenancyDetail";
import Checklist from "./pages/Checklist";
import Review from "./pages/Review";
import MoveOut from "./pages/MoveOut";
import Compare from "./pages/Compare";
import Deductions from "./pages/Deductions";
import Settlement from "./pages/Settlement";
import Profile from "./pages/Profile";
import NoAccess from "./pages/NoAccess";
import NotFound from "./pages/NotFound";

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        {/* Public */}
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />

        {/* Signed-in area (sidebar + bottom tabs shell) */}
        <Route
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route path="/tenancies" element={<Tenancies />} />
          <Route path="/tenancies/new" element={<TenancyNew />} />
          <Route path="/tenancies/:id" element={<TenancyDetail />} />
          <Route path="/tenancies/:id/checklist" element={<Checklist />} />
          <Route path="/tenancies/:id/review" element={<Review />} />
          <Route path="/tenancies/:id/move-out" element={<MoveOut />} />
          <Route path="/tenancies/:id/compare" element={<Compare />} />
          <Route path="/tenancies/:id/deductions" element={<Deductions />} />
          <Route path="/tenancies/:id/settlement" element={<Settlement />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/no-access" element={<NoAccess />} />
        </Route>

        {/* Invite landing — needs a session, but renders full-screen */}
        <Route
          path="/join/:token"
          element={
            <RequireAuth>
              <Join />
            </RequireAuth>
          }
        />

        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  );
}
