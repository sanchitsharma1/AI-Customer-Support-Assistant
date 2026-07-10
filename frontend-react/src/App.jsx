import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import Navbar from './components/Navbar';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Chat from './pages/Chat';
import History from './pages/History';

const AppLoading = () => (
  <div className="app-loading">
    <div className="app-loading-spinner" />
  </div>
);

const PrivateRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <AppLoading />;
  return user ? children : <Navigate to="/login" />;
};

const PublicRoute = ({ children }) => {
  const { user, loading } = useAuth();
  if (loading) return <AppLoading />;
  return !user ? children : <Navigate to="/dashboard" />;
};

const AppRoutes = () => {
  const { user } = useAuth();
  const location = useLocation();
  const isChat = location.pathname.startsWith('/chat');

  return (
    <div className="page-wrapper" style={{ height: '100vh', overflow: 'hidden' }}>
      {user && <Navbar />}
      <div
        className={user && !isChat ? 'main-content' : ''}
        style={{ flex: 1, overflowY: isChat ? 'hidden' : 'auto', display: 'flex', flexDirection: 'column' }}
      >
        <Routes>
          <Route path="/login" element={<PublicRoute><Login /></PublicRoute>} />
          <Route path="/register" element={<PublicRoute><Register /></PublicRoute>} />
          <Route path="/dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
          <Route path="/chat/:company_id" element={<PrivateRoute><Chat /></PrivateRoute>} />
          <Route path="/history" element={<PrivateRoute><History /></PrivateRoute>} />
          <Route path="/" element={<Navigate to="/dashboard" />} />
        </Routes>
      </div>
    </div>
  );
};

function App() {
  return (
    <AuthProvider>
      <Router>
        <AppRoutes />
      </Router>
    </AuthProvider>
  );
}

export default App;