import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { RegisterPage } from "./pages/RegisterPage";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { AnalyzePage } from "./pages/AnalyzePage";
import { ConfigurePage } from "./pages/ConfigurePage";
import { ValidationResultsPage } from "./pages/ValidationResultsPage";
import { AnalyzeResultsPage } from "./pages/AnalyzeResultsPage";
import { ComparePage } from "./pages/ComparePage";
import { CompareResultsPage } from "./pages/CompareResultsPage";
import { ProcessingPage } from "./pages/ProcessingPage";
import { AlignConfigurePage } from "./pages/AlignConfigurePage";
import { AlignPreviewPage } from "./pages/AlignPreviewPage";
import { AlignResultPage } from "./pages/AlignResultPage";
import { RequireSession } from "./components/dashboard/RequireSession";

/**
 * Key Routes by pathname + location.key so each navigation remounts the active screen.
 * Same pathname with new history entry (e.g. preview with a new upload) must remount
 * to avoid stale React state. Also avoids motion/backdrop-heavy UIs sticking visually.
 */
function AppRoutes() {
  const location = useLocation();
  return (
    <Routes location={location} key={`${location.pathname}:${location.key}`}>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/dashboard"
        element={
          <RequireSession>
            <DashboardPage />
          </RequireSession>
        }
      />
      <Route
        path="/analyze"
        element={
          <RequireSession>
            <AnalyzePage />
          </RequireSession>
        }
      />
      <Route
        path="/configure"
        element={
          <RequireSession>
            <ConfigurePage />
          </RequireSession>
        }
      />
      <Route
        path="/results"
        element={
          <RequireSession>
            <ValidationResultsPage />
          </RequireSession>
        }
      />
      <Route
        path="/analyze/results"
        element={
          <RequireSession>
            <AnalyzeResultsPage />
          </RequireSession>
        }
      />
      <Route
        path="/compare"
        element={
          <RequireSession>
            <ComparePage />
          </RequireSession>
        }
      />
      <Route
        path="/compare/sync/configure"
        element={
          <RequireSession>
            <AlignConfigurePage />
          </RequireSession>
        }
      />
      <Route
        path="/compare/sync/preview"
        element={
          <RequireSession>
            <AlignPreviewPage />
          </RequireSession>
        }
      />
      <Route
        path="/compare/sync/result"
        element={
          <RequireSession>
            <AlignResultPage />
          </RequireSession>
        }
      />
      <Route
        path="/processing"
        element={
          <RequireSession>
            <ProcessingPage />
          </RequireSession>
        }
      />
      <Route
        path="/compare/results"
        element={
          <RequireSession>
            <CompareResultsPage />
          </RequireSession>
        }
      />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
