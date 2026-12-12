import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import Layout from './components/Layout.jsx';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { LoginPage, RegisterPage } from './pages/AuthPages.jsx';
import HomePage from './pages/HomePage.jsx';
import { MatchDetailPage, MatchesPage, PostRequestPage } from './pages/MatchesFlowPages.jsx';
import { NotificationsPage, ProfilePage } from './pages/NotificationsAndProfilePages.jsx';
import PostCommutePage from './pages/PostCommutePage.jsx';
import { InboxPage, MyRidesPage, RideDetailPage } from './pages/RidesAndInboxPages.jsx';

const queryClient = new QueryClient();

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">Loading…</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route index element={<HomePage />} />
              <Route path="commutes/new" element={<PostCommutePage />} />
              <Route path="requests/new" element={<PostRequestPage />} />
              <Route path="requests/:requestId/matches" element={<MatchesPage />} />
              <Route path="requests/:requestId/matches/:commuteId" element={<MatchDetailPage />} />
              <Route path="inbox" element={<InboxPage />} />
              <Route path="rides" element={<MyRidesPage />} />
              <Route path="rides/:bookingId" element={<RideDetailPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
