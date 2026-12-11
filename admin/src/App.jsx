import { Navigate, Route, Routes } from 'react-router-dom';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import Navbar from './Components/Navbar/Navbar';
import Sidebar from './Components/Sidebar/Sidebar';
import Dashboard from './Pages/Dashboard/Dashboard';
import Add from './Pages/Add/Add';
import List from './Pages/List/List';
import Orders from './Pages/Orders/Orders';
import Promos from './Pages/Promos/Promos';
import Login from './Pages/Login/Login';
import useAuth from './hooks/useAuth';

const App = () => {
  const { status } = useAuth();

  if (status === 'checking') {
    return (
      <div className="boot-screen">
        <div className="spinner" />
        <p>Checking your session...</p>
      </div>
    );
  }

  if (status !== 'authenticated') {
    return (
      <>
        <ToastContainer position="top-center" theme="colored" autoClose={4000} />
        <Login />
      </>
    );
  }

  return (
    <div className="admin-shell">
      <ToastContainer position="top-right" theme="colored" autoClose={4000} />
      <Navbar />
      <div className="app-content">
        <Sidebar />
        <main className="app-main">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/add" element={<Add />} />
            <Route path="/list" element={<List />} />
            <Route path="/orders" element={<Orders />} />
            <Route path="/promos" element={<Promos />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </div>
  );
};

export default App;
