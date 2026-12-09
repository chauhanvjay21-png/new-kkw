import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { apiRequest } from './api/client';
import Footer from './components/Footer';
import LoginScreen from './components/LoginScreen';
import ManagePapers from './components/ManagePapers';
import Navbar from './components/Navbar';
import NoticesPage from './components/NoticesPage';
import PaperModal from './components/PaperModal';
import Sidebar from './components/Sidebar';
import Toast from './components/Toast';
import UsersPage from './components/UsersPage';
import { normalizeType } from './constants/courses';
import { AuthProvider, useAuth } from './context/AuthContext';

// Code-split Dashboard so Chart.js bundle loads only after authentication
const Dashboard = lazy(() => import('./components/Dashboard'));

function PortalShell() {
  const { user, logout } = useAuth();
  const [page, setPage] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [papers, setPapers] = useState([]);
  const [activePaperType, setActivePaperType] = useState('regular');
  const [editingPaper, setEditingPaper] = useState(null);
  const [paperModalOpen, setPaperModalOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3200);
  }, []);

  const loadPapers = useCallback(async () => {
    if (!user) return;
    try {
      const data = await apiRequest('/api/papers');
      setPapers((data.papers || []).map((p) => ({ ...p, type: normalizeType(p.type) })));
    } catch (err) {
      if (err.status === 401) {
        logout();
      } else {
        showToast(err.message, 'error');
      }
    }
  }, [user, logout, showToast]);

  useEffect(() => {
    if (user) {
      setPage('dashboard');
      loadPapers();
    } else {
      setPapers([]);
    }
  }, [user, loadPapers]);

  if (!user) {
    return (
      <>
        <LoginScreen />
        <Toast toast={toast} />
      </>
    );
  }

  const isAdmin = user.role === 'admin';

  return (
    <div className="app-shell">
      <Navbar onToggleSidebar={() => setSidebarOpen((o) => !o)} />

      <div className="app-body">
        <Sidebar
          activePage={page}
          onSelectPage={setPage}
          isAdmin={isAdmin}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />

        <main className="content-area">
          {page === 'dashboard' && (
            <Suspense fallback={<div className="panel">Loading analytics...</div>}>
              <Dashboard
                user={user}
                papers={papers}
                onAddPaper={() => {
                  setEditingPaper(null);
                  setPaperModalOpen(true);
                }}
                onToast={showToast}
              />
            </Suspense>
          )}

          {page === 'papers' && (
            <ManagePapers
              user={user}
              papers={papers}
              activeType={activePaperType}
              onChangeType={setActivePaperType}
              onRefresh={loadPapers}
              onAddPaper={() => {
                setEditingPaper(null);
                setPaperModalOpen(true);
              }}
              onEditPaper={(paper) => {
                setEditingPaper(paper);
                setPaperModalOpen(true);
              }}
              onToast={showToast}
            />
          )}

          {page === 'notices' && isAdmin && <NoticesPage onToast={showToast} />}
          {page === 'users' && isAdmin && <UsersPage currentUser={user} onToast={showToast} />}
        </main>
      </div>

      <Footer />

      {paperModalOpen && (
        <PaperModal
          paper={editingPaper}
          defaultType={activePaperType}
          onClose={() => setPaperModalOpen(false)}
          onSaved={(savedType) => {
            setActivePaperType(savedType);
            setPaperModalOpen(false);
            loadPapers();
          }}
          onToast={showToast}
        />
      )}

      <Toast toast={toast} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <PortalShell />
    </AuthProvider>
  );
}
