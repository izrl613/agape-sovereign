const ContextMenu: React.FC = () => {
  return (
    <div className="hidden-menu-container">
      <div className="hidden-menu" style={{ display: 'none', visibility: 'visible' }}>
        <h3 style={{ fontSize: '12px', marginBottom: '8px' }}>Finder Bar</h3>
        
        <button style={{ width: '100%', padding: '8px', background: '#1a1a1a', border: 'none', borderRadius: '4px' }}>
          Show Finder Bar
        </button>
        
        <button style={{ width: '100%', padding: '8px', background: '#1a1a1a', border: 'none', borderRadius: '4px' }}>
          Toggle Window Visibility
        </button>
        
        <div style={{ height: '1px', background: '#333', marginTop: '8px', marginBottom: '8px' }} />
        
        <button style={{ width: '100%', padding: '8px', background: '#1a1a1a', border: 'none', borderRadius: '4px' }}>
          📁 Open Folders
        </button>
        
        <button style={{ width: '100%', padding: '8px', background: '#1a1a1a', border: 'none', borderRadius: '4px' }}>
          ⬇️ Recent Downloads
        </button>
        
        <button style={{ width: '100%', padding: '8px', background: '#1a1a1a', border: 'none', borderRadius: '4px' }}>
          📄 Documents & Files
        </button>
        
        <div style={{ marginTop: '16px', fontSize: '12px', color: '#666' }}>
          Shortcuts Available
        </div>

        <button style={{ width: '100%', padding: '8px', background: '#1a1a1a', border: 'none', borderRadius: '4px' }}>
          ⚙️ System Settings
        </button>
        
        <button style={{ width: '100%', padding: '8px', background: '#1a1a1a', border: 'none', borderRadius: '4px' }}>
          ℹ️ About FinderBar
        </button>
      </div>
    </div>
  );
};

export default ContextMenu;