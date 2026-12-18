import React, { useState, useEffect, Suspense } from 'react';
import { SovereignProvider, useSovereign } from './context/SovereignContext';
import { HomePage, DashboardView } from './components/HomePage';
import { ArchitectAIView } from './components/ArchitectAIView';
import { DignityRectificationView } from './components/DignityRectificationView';
import { PipelineView } from './components/PipelineView';
import { ReportView } from './components/ReportView';
import { TopHeader } from './components/TopHeader';
import { LeftNav, AuthProvider } from './auth/authContext';
import { ZkFooter } from './components/ZkFooter';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MODULE_CONFIGS } from './module-config';

const AppContent: React.FC = () => {
  const { user, authReady, airGapped, lockdownReceipt, sovereignId, receipts, collectedVectors, clearSession } = useSovereign();
  const initial = viewFromPath();
  const [view, setView] = useState<AppView>(initial.view);
  const [activeModule, setActiveModule] = useState<string | null>(initial.moduleId);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  const navigate = (next: AppView, moduleId: string | null = null) => {
    setView(next);
    setActiveModule(moduleId);
    const path = pathFor(next, moduleId);
    if (window.location.pathname !== path) window.history.pushState({}, '', path);
  };

  useEffect(() => {
    const onPop = () => {
      const v = viewFromPath();
      setView(v.view);
      setActiveModule(v.moduleId);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user && window.location.pathname.startsWith('/dashboard')) {
      navigate('LOGIN');
    }
  }, [user, authReady]);

  if (airGapped) {
    return <AirGappedLockScreen receipt={lockdownReceipt} />;
  }

  // Legal / compliance pages (/terms, /privacy, /contact) — work signed in or out
  if (view === 'TERMS' || view === 'PRIVACY' || view === 'CONTACT') {
    return <LegalPage kind={view} onBack={() => navigate(user ? 'DASHBOARD' : 'HOME')} />;
  }

  // Standalone Arena Alpha sandbox route (/alpha) — works signed in or out.
  if (view === 'ALPHA') {
    return (
      <Suspense
        fallback={
          <div style={{ minHeight: '100vh', background: '#060c1a', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#00d4ff', fontFamily: "'Orbitron', monospace" }}>
            LOADING ARENA ALPHA SANDBOX…
          </div>
        }
      >
        <ArenaAlphaRoot onExit={() => navigate(user ? 'DASHBOARD' : 'HOME')} />
      </Suspense>
    );
  }

  // Only deep /dashboard routes need to wait for auth state resolution
  if (!authReady && window.location.pathname.startsWith('/dashboard')) {
    return (
      <div style={{ minHeight: '100vh', background: '#060c1a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: 54, height: 54, border: '3px solid rgba(0,212,255,0.2)', borderTopColor: '#00d4ff', borderRadius: '50%', animation: 'spin 0.9s linear infinite' }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  // Signed out views: Home Landing Page or Login Portal
  if (!user) {
    return (
      <HomePage
        onBegin={() => navigate('LOGIN')}
        onLoginGoogle={() => navigate('LOGIN')}
        onLoginPasskey={() => navigate('LOGIN')}
        onLoginAnon={() => navigate('LOGIN')}
        onOpenAlpha={() => navigate('ALPHA')}
      />
    );
  }

  // Signed in: Command Center / 16-Module Workspace / Architect AI / HDI / Pipeline / Report
  return (
    <div className="main-app">
      <TopHeader user={user} sovereignId={sovereignId} onLogout={() => { void clearSession(); navigate('HOME'); }} onOpenProfile={() => setShowProfile(true)} onOpenAdmin={() => setShowAdmin(true)} onOpenAlpha={() => navigate('ALPHA')} />
      <div className="app-body">
        <LeftNav activeView={view} activeModule={activeModule} collectedVectors={collectedVectors} onNavigate={(v) => navigate(v)} onSelectModule={(id) => navigate('MODULE', id)} />
        <main className="content-area">
          <Suspense fallback={<div style={{ color: '#00d4ff', fontFamily: "'Share Tech Mono', monospace", padding: 24 }}>LOADING ENCLAVE MODULE…</div>}>
            {(view === 'HOME' || view === 'DASHBOARD') && (
              <DashboardView receipts={receipts} sovereignId={sovereignId} onSelectModule={(id) => navigate('MODULE', id)} onOpenDignity={() => navigate('DIGNITY')} onOpenPipeline={() => navigate('PIPELINE')} onOpenAlpha={() => navigate('ALPHA')} />
            )}
            {view === 'MODULE' && activeModule && <ModuleInterface key={activeModule} moduleId={activeModule} onBack={() => navigate('DASHBOARD')} />}
            {view === 'ARCHITECT' && <ArchitectAIView userId={user?.id || ''} collectedVectors={collectedVectors} />}
            {view === 'DIGNITY' && (
              <DignityRectificationView onSelectModule={(id) => navigate('MODULE', id)} />
            )}
            {view === 'PIPELINE' && <PipelineView onOpenReport={() => navigate('REPORT')} />}
            {view === 'LIVE_OPS' && <LiveOpsView />}
            {view === 'THREAT_RADAR' && <ThreatRadarView />}
            {view === 'POLICY' && <PolicySchedulerPanel />}
            {view === 'REPORT' && <ReportView />}
            {view === 'ACCOUNTS' && <AccountExplorerView />}
          </Suspense>
        </main>
      </div>
      <ZkFooter pageId={view.toLowerCase()} />
      <RecoveryCodeModal />
      <Suspense fallback={null}>
        {user.isAdmin && (
          <AdminPortal open={showAdmin} onClose={() => setShowAdmin(false)} onOpenAlpha={() => navigate('ALPHA')} />
        )}
        <ProfilePanel open={showProfile} onClose={() => { setShowProfile(false); void clearSession(); navigate('HOME'); }} onOpenAlpha={() => navigate('ALPHA')} />}
      </Suspense>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <SovereignProvider>
        <AppContent />
      </SovereignProvider>
    </ErrorBoundary>
  );
}
