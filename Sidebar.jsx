import React from 'react';

export default function Sidebar({ activePage, onSelectPage, isAdmin, open, onClose }) {
  const items = [
    { id: 'dashboard', icon: '📊', label: 'Dashboard' },
    { id: 'papers', icon: '📄', label: 'Manage Papers' },
  ];
  if (isAdmin) {
    items.push({ id: 'notices', icon: '📢', label: 'Notices' });
    items.push({ id: 'users', icon: '👥', label: 'User Management' });
  }

  return (
    <>
      <div
        className={`sidebar-backdrop ${open ? 'open' : ''}`}
        onClick={onClose}
      />
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        {items.map((item) => (
          <button
            type="button"
            key={item.id}
            className={`side-item ${activePage === item.id ? 'active' : ''}`}
            onClick={() => {
              onSelectPage(item.id);
              onClose();
            }}
          >
            <span className="icon">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </aside>
    </>
  );
}
