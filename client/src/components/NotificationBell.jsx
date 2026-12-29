import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api';

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const boxRef = useRef(null);

  async function load() {
    try {
      const data = await apiFetch('/community/notifications');
      setNotifications(data.notifications || []);
      setUnreadCount(data.unread_count || 0);
    } catch {
      // ignore transient network errors on background poll
    }
  }

  useEffect(() => {
    load();
    const timer = setInterval(load, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    function handleOutside(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  async function markRead(id) {
    await apiFetch(`/community/notifications/${id}/read`, { method: 'PATCH' });
    await load();
  }

  async function markAllRead() {
    await apiFetch('/community/notifications/read-all', { method: 'PATCH' });
    await load();
  }

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) load();
        }}
        aria-label="Notifications"
        className="relative w-9 h-9 rounded-xl border border-[#E2DFD5] bg-white hover:bg-[#EFECE4] text-[#16221D] flex items-center justify-center transition cursor-pointer"
      >
        <svg
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-[#B91C1C] text-white text-[10px] font-bold flex items-center justify-center tabular">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="rc-card absolute right-0 mt-2 w-80 max-w-[90vw] p-3 z-50 space-y-2 fade-in">
          <div className="flex items-center justify-between px-1 pb-2 border-b border-[#ECE9DF]">
            <p className="text-xs font-bold text-[#16221D]">
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </p>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="text-[11px] font-semibold text-[#154233] hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-72 overflow-y-auto space-y-1.5">
            {notifications.length === 0 ? (
              <p className="text-xs text-[#52615A] text-center py-6">No notifications yet.</p>
            ) : (
              notifications.slice(0, 12).map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => !n.is_read && markRead(n.id)}
                  className={`w-full text-left p-2.5 rounded-xl text-xs space-y-0.5 transition cursor-pointer ${
                    n.is_read
                      ? 'bg-white hover:bg-[#F6F5F0]'
                      : 'bg-[#E5EFEA]/60 hover:bg-[#E5EFEA]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {!n.is_read && <span className="w-1.5 h-1.5 rounded-full bg-[#154233]" />}
                    <p className="font-semibold text-[#16221D] truncate">{n.title}</p>
                  </div>
                  <p className="text-[#52615A] leading-snug">{n.message}</p>
                  <p className="text-[10px] text-[#78847D] tabular">
                    {new Date(n.created_at).toLocaleString()}
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}