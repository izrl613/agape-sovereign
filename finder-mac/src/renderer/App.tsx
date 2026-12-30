import { useState, useEffect } from 'react';
import './index.css';
import { FinderBar } from './components';

interface AppState {
  isHidden: boolean;
  isVisible: boolean;
  showContextMenu: boolean;
}

const App: React.FC = () => {
  const [state, setState] = useState<AppState>({
    isHidden: true,
    isVisible: false,
    showContextMenu: false,
  });

  // Handle keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey && e.shiftKey && e.key === 'f') {
        e.preventDefault();
        toggleBar();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const toggleBar = () => {
    setState(prev => ({
      ...prev,
      isVisible: !prev.isVisible,
    }));
  };

  return (
    <div id="root">
      {/* Hidden Finder Bar - Substage style */}
      {state.isVisible && (
        <FinderBar />
      )}

      {/* Context Menu on hover over menu area */}
      {state.showContextMenu && <ContextMenu />}
    </div>
  );
};

export default App;