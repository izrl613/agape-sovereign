import React, { Suspense, lazy, useEffect, useState } from 'react';
import { SovereignProvider, useSovereign } from './context/SovereignContext';
import { HomePage } from './components/HomePage';
import { TriFoldAuthGateway, type AuthFold } from './components/TriFoldAuthGateway';
import { ZkFooter } from './components/ZkFooter';
import { DashboardView } from './components/DashboardView';
import { TopHeader } from './components/TopHeader';
import { LeftNav } from './components/LeftNav';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RecoveryCodeModal } from './components/RecoveryCodeModal';
import { LegalPage } from './components/LegalPage';
import { MODULE_CONFIGS } from './module-config';
import { AirGappedLockScreen } from './components/PanicLockdown';

const ArenaAlphaRoot = lazy(() => import('./alpha/ArenaAlphaRoot'));
const ModuleInterface = lazy(() => import('./components/ModuleInterface').then((m) => ({ default: m.ModuleInterface })));
const ArchitectAIView = lazy(() => import('./components/ArchitectAIView').then((m) => ({ default: m.ArchitectAIView })));
const DignityRectificationView = lazy(() => import('./components/DignityRectificationView').then((m) => ({ default: m.DignityRectificationView })));
const PipelineView = lazy(() => import('./components/PipelineView').then((m) => ({ default: m.PipelineView })));
const ReportView = lazy(() => import('./components/ReportView').then((m) => ({ default: m.ReportView })));
const AccountExplorerView = lazy(() => import('./components/AccountExplorerView').then((m) => ({ default: m.AccountExplorerView })));
const LiveOpsView = lazy(() => import('./components/LiveOpsView').then((m) => ({ default: m.LiveOpsView })));
const AdminPortal = lazy(() => import('./components/AdminPortal').then((m) => ({ default: m.AdminPortal })));
const ProfilePanel = lazy(() => import('./components/ProfilePanel').then((m) => ({ default: m.ProfilePanel })));
const ThreatRadarView = lazy(() => import('./components/ThreatRadarView').then((m) => ({ default: m.ThreatRadarView })));
const PrivacyCleanerView = lazy(() => import('./components/PrivacyCleanerView').then((m) => ({ default: m.PrivacyCleanerView })));
const EngineeringCenterView = lazy(() => import('./components/EngineeringCenterView').then((m) => ({ default: m.EngineeringCenterView })));
const PolicySchedulerPanel = lazy(() => import('./components/PolicySchedulerPanel').then((m) => ({ default: m.PolicySchedulerPanel })));

export type AppView = 'HOME' | 'LOGIN' | 'DASHBOARD' | 'LIVE_OPS' | 'THREAT_RADAR' | 'CLEANER' | 'POLICY' | 'MODULE' | 'ARCHITECT' | 'DIGNITY' | 'PIPELINE' | 'REPORT' | 'ACCOUNTS' | 'ENGINEERING' | 'ALPHA' | 'TERMS' | 'PRIVACY' | 'CONTACT';

function pathFor(view: AppView, moduleId: string | null): string {
  if (view === 'HOME') return '/';
  if (view === 'LOGIN') return '/login';
  if (view === 'ALPHA') return '/alpha';
  if (view === 'TERMS') return '/terms';
  if (view === 'PRIVACY') return '/privacy';
  if (view === 'CONTACT') return '/contact';
  if (view === 'MODULE' && moduleId) return `/dashboard/${moduleId}`;
  if (view === 'LIVE_OPS') return '/dashboard/live-ops';
  if (view === 'THREAT_RADAR') return '/dashboard/threat-radar';
  if (view === 'CLEANER') return '/dashboard/cleaner';
  if (view === 'POLICY') return '/dashboard/policy';
  if (view === 'ARCHITECT') return '/dashboard/architect';
  if (view === 'DIGNITY') return '/dashboard/dignity';
  if (view === 'PIPELINE') return '/dashboard/pipeline';
  if (view === 'REPORT') return '/dashboard/report';
  if (view === 'ACCOUNTS') return '/dashboard/accounts';
  if (view === 'ENGINEERING') return '/dashboard/engineering';
  return '/dashboard';
}

function viewFromPath(): { view: AppView; moduleId: string | null } {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/login') return { view: 'LOGIN', moduleId: null };
  if (path === '/alpha') return { view: 'ALPHA', moduleId: null };
  if (path === '/terms') return { view: 'TERMS', moduleId: null };
  if (path === '/privacy') return { view: 'PRIVACY', moduleId: null };
  if (path === '/contact') return { view: 'CONTACT', moduleId: null };
  const parts = path.split('/').filter(Boolean);
  if (parts[0] === 'dashboard') {
    if (parts[1] === 'live-ops') return { view: 'LIVE_OPS', moduleId: null };
    if (parts[1] === 'threat-radar') return { view: 'THREAT_RADAR', moduleId: null };
    if (parts[1] === 'cleaner') return { view: 'CLEANER', moduleId: null };
    if (parts[1] === 'policy') return { view: 'POLICY', moduleId: null };
    if (parts[1] === 'architect') return { view: 'ARCHITECT', moduleId: null };
    if (parts[1] === 'dignity') return { view: 'DIGNITY', moduleId: null };
    if (parts[1] === 'pipeline') return { view: 'PIPELINE', moduleId: null };
    if (parts[1] === 'report') return { view: 'REPORT', moduleId: null };
    if (parts[1] === 'accounts') return { view: 'ACCOUNTS', moduleId: null };
    if (parts[1] === 'engineering') return { view: 'ENGINEERING', moduleId: null };
    if (parts[1] && MODULE_CONFIGS[parts[1]]) return { view: 'MODULE', moduleId: parts[1] };
    return { view: 'DASHBOARD', moduleId: null };
  }
  return { view: 'HOME', moduleId: null };
}

const AppContent: React.FC = () => {
  const { user, authReady, airGapped, lockdownReceipt, sovereignId, receipts, collectedVectors, clearSession } = useSovereign();
  const initial = viewFromPath();
  const [view, setView] = useState<AppView>(initial.view);
  const [activeModule, setActiveModule] = useState<string | null>(initial.moduleId);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [loginFold, setLoginFold] = useState<AuthFold>('GOOGLE');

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
  // ISOLATED: simulated demo data only; never touches live enclave receipts.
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

  // Signed out views: Home Landing Page or Tri-Fold Login Portal
  if (!user) {
    if (view === 'LOGIN') {
      return (
        <TriFoldAuthGateway
          initialFold={loginFold}
          onSuccess={() => navigate('DASHBOARD')}
          onNavigateHome={() => navigate('HOME')}
        />
      );
    }
    return (
      <HomePage
        onBegin={() => {
          setLoginFold('GOOGLE');
          navigate('LOGIN');
        }}
        onLoginGoogle={() => {
          setLoginFold('GOOGLE');
          navigate('LOGIN');
        }}
        onLoginPasskey={() => {
          setLoginFold('PASSKEY');
          navigate('LOGIN');
        }}
        onLoginAnon={() => {
          setLoginFold('ANON');
          navigate('LOGIN');
        }}
        onOpenAlpha={() => navigate('ALPHA')}
      />
    );
  }

  // Signed in: Command Center / 16-Module Workspace / Architect AI / HDI / Pipeline / Report
  return (
    <div className="main-app">
      <TopHeader
        user={user}
        sovereignId={sovereignId}
        onLogout={() => {
          void clearSession();
          navigate('HOME');
        }}
        onOpenProfile={() => setShowProfile(true)}
        onOpenAdmin={() => setShowAdmin(true)}
        onOpenAlpha={() => navigate('ALPHA')}
      />
      <div className="app-body">
        <LeftNav
          activeView={view}
          activeModule={activeModule}
          collectedVectors={collectedVectors}
          onNavigate={(v) => navigate(v)}
          onSelectModule={(id) => navigate('MODULE', id)}
        />
        <main className="content-area">
          <Suspense fallback={<div style={{ color: '#00d4ff', fontFamily: "'Share Tech Mono', monospace", padding: 24 }}>LOADING ENCLAVE MODULE…</div>}>
            {(view === 'HOME' || view === 'DASHBOARD') && (
              <DashboardView
                receipts={receipts}
                sovereignId={sovereignId}
                onSelectModule={(id) => navigate('MODULE', id)}
                onOpenDignity={() => navigate('DIGNITY')}
                onOpenPipeline={() => navigate('PIPELINE')}
                onOpenThreatRadar={() => navigate('THREAT_RADAR')}
                onOpenCleaner={() => navigate('CLEANER')}
                onOpenAlpha={() => navigate('ALPHA')}
              />
            )}
            {view === 'MODULE' && activeModule && (
              <ModuleInterface
                key={activeModule}
                moduleId={activeModule}
                onBack={() => navigate('DASHBOARD')}
              />
            )}
            {view === 'ARCHITECT' && <ArchitectAIView />}
            {view === 'DIGNITY' && (
              <DignityRectificationView onSelectModule={(id) => navigate('MODULE', id)} />
            )}
            {view === 'PIPELINE' && (
              <PipelineView onOpenReport={() => navigate('REPORT')} />
            )}
            {view === 'LIVE_OPS' && <LiveOpsView />}
            {view === 'THREAT_RADAR' && (
              <ThreatRadarView onSelectModule={(id) => navigate('MODULE', id)} />
            )}
            {view === 'CLEANER' && (
              <PrivacyCleanerView onSelectModule={(id) => navigate('MODULE', id)} />
            )}
            {view === 'POLICY' && <PolicySchedulerPanel />}
            {view === 'REPORT' && <ReportView />}
            {view === 'ACCOUNTS' && <AccountExplorerView />}
            {view === 'ENGINEERING' && <EngineeringCenterView />}
          </Suspense>
        </main>
      </div>
      <ZkFooter pageId={view.toLowerCase()} />
      <RecoveryCodeModal />
      <Suspense fallback={null}>
        {user.isAdmin && (
          <AdminPortal
            open={showAdmin}
            onClose={() => setShowAdmin(false)}
            onOpenAlpha={() => navigate('ALPHA')}
          />
        )}
        <ProfilePanel
          open={showProfile}
          onClose={() => setShowProfile(false)}
          onSignOut={() => {
            setShowProfile(false);
            void clearSession();
            navigate('HOME');
          }}
          onOpenAlpha={() => navigate('ALPHA')}
        />
      </Suspense>
      <style>{`
        .main-app { display: flex; flex-direction: column; height: 100vh; background: #060c1a; color: #e8f4ff; font-family: 'Rajdhani', sans-serif; }
        .app-body { display: flex; flex: 1; overflow: hidden; }
        .content-area { flex: 1; padding: clamp(18px, 3vw, 38px); overflow-y: auto; background:
          radial-gradient(circle at 15% 0%, rgba(0,212,255,0.05), transparent 45%),
          radial-gradient(circle at 90% 100%, rgba(255,46,159,0.04), transparent 45%), #080f20; }
        @media (max-width: 820px) { .app-body { flex-direction: column; } .content-area { padding: 16px; } }
      `}</style>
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
