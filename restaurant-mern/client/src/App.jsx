import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import { homeFor, rolesFor } from './config/navigation.js';
import { useAuth } from './context/AuthContext.jsx';
import Billing from './pages/Billing.jsx';
import Cleaning from './pages/Cleaning.jsx';
import ComingSoon from './pages/ComingSoon.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Kitchen from './pages/Kitchen.jsx';
import Login from './pages/Login.jsx';
import Menu from './pages/Menu.jsx';
import MyShift from './pages/MyShift.jsx';
import OrderDetail from './pages/OrderDetail.jsx';
import Orders from './pages/Orders.jsx';
import Staff from './pages/Staff.jsx';
import Tables from './pages/Tables.jsx';

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={homeFor(user.role)} replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/" element={<HomeRedirect />} />

      <Route
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute roles={rolesFor('/dashboard')}>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tables"
          element={
            <ProtectedRoute roles={rolesFor('/tables')}>
              <Tables />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ProtectedRoute roles={rolesFor('/orders')}>
              <Orders />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders/:id"
          element={
            <ProtectedRoute roles={rolesFor('/orders')}>
              <OrderDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/kitchen"
          element={
            <ProtectedRoute roles={rolesFor('/kitchen')}>
              <Kitchen />
            </ProtectedRoute>
          }
        />
        <Route
          path="/billing"
          element={
            <ProtectedRoute roles={rolesFor('/billing')}>
              <Billing />
            </ProtectedRoute>
          }
        />
        <Route
          path="/cleaning"
          element={
            <ProtectedRoute roles={rolesFor('/cleaning')}>
              <Cleaning />
            </ProtectedRoute>
          }
        />
        <Route
          path="/menu"
          element={
            <ProtectedRoute roles={rolesFor('/menu')}>
              <Menu />
            </ProtectedRoute>
          }
        />
        <Route
          path="/staff"
          element={
            <ProtectedRoute roles={rolesFor('/staff')}>
              <Staff />
            </ProtectedRoute>
          }
        />
        <Route
          path="/analytics"
          element={
            <ProtectedRoute roles={rolesFor('/analytics')}>
              <ComingSoon />
            </ProtectedRoute>
          }
        />
        <Route
          path="/my-shift"
          element={
            <ProtectedRoute roles={rolesFor('/my-shift')}>
              <MyShift />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
