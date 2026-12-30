import './index.css';

const FinderBar: React.FC = () => {
  return (
    <div className="finder-bar hidden">
      {/* Navigation */}
      <div className="nav-area">
        <span className="nav-icon" title="Home">🏠</span>
        <span className="nav-icon" title="Documents">📄</span>
        <span className="nav-icon" title="Downloads">⬇️</span>
      </div>
      
      {/* Hidden Context Menu */}
      <div className="hidden-menu-container">
        <div className="menu-area">
          <button className="window-toggle-btn">🔍</button>
          <button className="window-toggle-btn">ℹ️</button>
          <button className="window-toggle-btn">⚙️</button>
        </div>
      </div>

      {/* File System Icons */}
      <div className="nav-area">
        <span className="nav-icon" title="Files">📁</span>
        <span className="nav-icon" title="Folders">📂</span>
        <span className="nav-icon" title="Shortcuts">⬆️</span>
      </div>

      {/* Actions */}
      <div className="menu-area">
        <button className="window-toggle-btn">🔙</button>
        <button className="window-toggle-btn">➜️</button>
      </div>
    </div>
  );
};

export default FinderBar;