import React, { useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { CommonsGridProvider, useCommonsGrid } from './context/CommonsGridContext';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { PermissionsManagerModal } from './components/PermissionsManagerModal';
import { LibraryOfThingsView } from './components/LibraryOfThingsView';
import { CrisisGridView } from './components/CrisisGridView';
import { AdminDashboardPage } from './pages/AdminDashboardPage';

const MainShell: React.FC = () => {
  const { mode, toastMessage } = useCommonsGrid();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [changePwOpen, setChangePwOpen] = useState(false);

  return (
    <div className={`w-full overflow-x-hidden ${mode === 'crisis' ? 'crisis-mode' : ''}`}>
      <Navbar
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenChangePassword={() => setChangePwOpen(true)}
      />

      <Routes>
        <Route
          path="/"
          element={
            mode === 'crisis' ? (
              <CrisisGridView />
            ) : (
              <LibraryOfThingsView onOpenAuth={() => setAuthModalOpen(true)} />
            )
          }
        />
        <Route
          path="/admin"
          element={<AdminDashboardPage onOpenChangePassword={() => setChangePwOpen(true)} />}
        />
      </Routes>

      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      <ChangePasswordModal open={changePwOpen} onClose={() => setChangePwOpen(false)} />
      <PermissionsManagerModal />

      {/* Live Toast Feedback */}
      {toastMessage && (
        <div className="fixed bottom-20 lg:bottom-6 right-4 z-50 max-w-sm bg-slate-900 border border-emerald-500/50 text-white text-xs font-semibold px-4 py-3 rounded-xl shadow-2xl">
          {toastMessage}
        </div>
      )}
    </div>
  );
};

export default function App() {
  return (
    <BrowserRouter>
      <CommonsGridProvider>
        <MainShell />
      </CommonsGridProvider>
    </BrowserRouter>
  );
}
