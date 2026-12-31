import { Navigate } from "react-router-dom";
import { useAuth } from "../../elysium/context/ElysiumAuthContext";

export default function YousiumProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="yousium-protectedRoute-loading">Загрузка...</div>;
  }

  if (!user) {
    return <Navigate to="/yousium/login" replace />;
  }

  return children;
}
