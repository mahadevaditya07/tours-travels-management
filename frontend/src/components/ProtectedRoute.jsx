import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Loading from "./Loading";

export default function ProtectedRoute() {
  const { isAuthenticated, user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Loading text="Checking your session..." />;
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (location.pathname.startsWith('/admin') && user?.role !== 'admin') return <Navigate to="/dashboard" replace />;
  if (user?.role === 'admin' && !location.pathname.startsWith('/admin')) return <Navigate to="/admin" replace />;
  return <Outlet />;
}