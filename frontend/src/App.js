import "./App.css";
import { useEffect, lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, useLocation, Navigate } from "react-router-dom";
import { Toaster } from "./components/ui/sonner";
import { AuthProvider } from "./context/AuthContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import BookingPage from "./pages/BookingPage";
import Meta from "./components/Meta";

const Login = lazy(() => import("./pages/Login"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Clients = lazy(() => import("./pages/Clients"));
const Settings = lazy(() => import("./pages/Settings"));
const InvoicePage = lazy(() => import("./pages/InvoicePage"));
const Analytics = lazy(() => import("./pages/Analytics"));

// Fungsi pelacak otomatis perpindahan halaman untuk Google Analytics
function AnalyticsTracker() {
  const location = useLocation();
  useEffect(() => {
    if (typeof window !== "undefined" && window.gtag) {
      window.gtag("config", "G-JLNW7X43JF", {
        page_path: location.pathname + location.search,
      });
    }
  }, [location]);
  return null;
}

function AppRouter() {
  const location = useLocation();
  if (location.hash?.includes("session_id=")) {
    return (
      <Suspense fallback={<div className="flex h-screen items-center justify-center text-sm text-gray-500">Memuat autentikasi...</div>}>
        <AuthCallback />
      </Suspense>
    );
  }

  return (
    <>
      <AnalyticsTracker />
      <Suspense fallback={<div className="flex h-screen items-center justify-center text-sm text-gray-500">Memuat halaman...</div>}>
        <Routes>
          {/* 1. Klien tetap akses form booking utama di link utama */}
          <Route path="/" element={<BookingPage />} />
          
          {/* 2. Halaman Login */}
          <Route path="/login" element={<Login />} />
          
          {/* 3. Halaman Invoice */}
          <Route path="/invoice/:id" element={<InvoicePage />} />
          
          {/* 4. Area Dashboard & Manajemen */}
          <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
          <Route path="/clients" element={<ProtectedRoute><Clients /></ProtectedRoute>} />
          <Route path="/analytics" element={<ProtectedRoute><Analytics /></ProtectedRoute>} />
          <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
          
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}

export default function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <Meta /> 
        <AuthProvider>
          <AppRouter />
          <Toaster position="top-center" richColors />
        </AuthProvider>
      </BrowserRouter>
    </div>
  );
}
