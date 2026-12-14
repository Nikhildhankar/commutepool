import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Component } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { LoginPage, RegisterPage } from './pages/AuthPages.jsx';
import HomePage from './pages/HomePage.jsx';
import LandingPage from './pages/LandingPage.jsx';
import { MatchDetailPage, MatchesPage, PostRequestPage } from './pages/MatchesFlowPages.jsx';
import { NotificationsPage, ProfilePage } from './pages/NotificationsAndProfilePages.jsx';
import PostCommutePage from './pages/PostCommutePage.jsx';
import { InboxPage, MyRidesPage, RideDetailPage } from './pages/RidesAndInboxPages.jsx';
import TrackLivePage from './pages/TrackLivePage.jsx';

const queryClient = new QueryClient();

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center bg-slate-50">
          <p className="text-base font-semibold text-slate-900">Something went wrong.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-3 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
          >
            Reload page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function RootGate() {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen bg-[#faf6ef] flex items-center justify-center text-sm text-[#475569]">Loading…</div>;
  }
  if (!user) {
    return <LandingPage />;
  }
  return <Layout />;
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen bg-[#faf6ef] flex items-center justify-center text-sm text-[#475569]">Loading…</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/track/:token" element={<TrackLivePage />} />
              <Route path="/" element={<RootGate />}>
                <Route index element={<HomePage />} />
                <Route path="commutes/new" element={<ProtectedRoute><PostCommutePage /></ProtectedRoute>} />
                <Route path="requests/new" element={<ProtectedRoute><PostRequestPage /></ProtectedRoute>} />
                <Route path="requests/:requestId/matches" element={<ProtectedRoute><MatchesPage /></ProtectedRoute>} />
                <Route path="requests/:requestId/matches/:commuteId" element={<ProtectedRoute><MatchDetailPage /></ProtectedRoute>} />
                <Route path="inbox" element={<ProtectedRoute><InboxPage /></ProtectedRoute>} />
                <Route path="rides" element={<ProtectedRoute><MyRidesPage /></ProtectedRoute>} />
                <Route path="rides/:bookingId" element={<ProtectedRoute><RideDetailPage /></ProtectedRoute>} />
                <Route path="notifications" element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>} />
                <Route path="profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
              </Route>
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
