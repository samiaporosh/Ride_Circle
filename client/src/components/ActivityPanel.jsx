import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const COMPLAINT_BADGE = {
  open: 'bg-[#FEF3C7] text-[#A16207]',
  under_review: 'bg-[#E0F2FE] text-[#0369A1]',
  resolved: 'bg-[#E5EFEA] text-[#154233]',
  dismissed: 'bg-[#EFECE4] text-[#52615A]',
};

export default function ActivityPanel() {
  const [subTab, setSubTab] = useState('notifications'); // notifications | preferences | complaints | safety
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [prefs, setPrefs] = useState({
    booking_updates: 1,
    verification_updates: 1,
    ride_reminders: 1,
    complaint_updates: 1,
    admin_announcements: 1,
  });
  const [complaints, setComplaints] = useState([]);
  const [complaintForm, setComplaintForm] = useState({
    category: 'Behavior / Safety',
    description: '',
    ride_post_id: '',
    reported_user_id: '',
    attachment_url: '',
  });
  const [contacts, setContacts] = useState([]);
  const [contactForm, setContactForm] = useState({ contact_name: '', relationship: '', phone: '' });
  const [places, setPlaces] = useState([]);
  const [placeForm, setPlaceForm] = useState({ label: '', address: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadNotifications() {
    const data = await apiFetch('/community/notifications');
    setNotifications(data.notifications || []);
    setUnreadCount(data.unread_count || 0);
  }

  async function loadActive(tab = subTab) {
    setError('');
    try {
      if (tab === 'notifications') {
        await loadNotifications();
      } else if (tab === 'preferences') {
        const data = await apiFetch('/community/notification-preferences');
        setPrefs(data.preferences);
      } else if (tab === 'complaints') {
        const data = await apiFetch('/community/complaints/me');
        setComplaints(data.complaints || []);
      } else if (tab === 'safety') {
        const [cData, pData] = await Promise.all([
          apiFetch('/community/emergency-contacts'),
          apiFetch('/community/saved-places'),
        ]);
        setContacts(cData.contacts || []);
        setPlaces(pData.places || []);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    loadActive(subTab);
  }, [subTab]);

  async function markRead(id) {
    setError('');
    try {
      await apiFetch(`/community/notifications/${id}/read`, { method: 'PATCH' });
      await loadNotifications();
    } catch (err) {
      setError(err.message);
    }
  }

  async function markAllRead() {
    setError('');
    try {
      await apiFetch('/community/notifications/read-all', { method: 'PATCH' });
      await loadNotifications();
    } catch (err) {
      setError(err.message);
    }
  }

  async function savePrefs(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiFetch('/community/notification-preferences', {
        method: 'PUT',
        body: JSON.stringify(prefs),
      });
      setNotice(res.message);
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitComplaint(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await apiFetch('/community/complaints', {
        method: 'POST',
        body: JSON.stringify(complaintForm),
      });
      setNotice(res.message);
      setComplaintForm({
        category: 'Behavior / Safety',
        description: '',
        ride_post_id: '',
        reported_user_id: '',
        attachment_url: '',
      });
      await loadActive('complaints');
    } catch (err) {
      setError(err.message);
    }
  }

  async function addContact(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/community/emergency-contacts', {
        method: 'POST',
        body: JSON.stringify(contactForm),
      });
      setContactForm({ contact_name: '', relationship: '', phone: '' });
      setNotice('Emergency contact added.');
      await loadActive('safety');
    } catch (err) {
      setError(err.message);
    }
  }

  async function deleteContact(id) {
    await apiFetch(`/community/emergency-contacts/${id}`, { method: 'DELETE' });
    await loadActive('safety');
  }

  async function addPlace(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiFetch('/community/saved-places', {
        method: 'POST',
        body: JSON.stringify(placeForm),
      });
      setPlaceForm({ label: '', address: '' });
      setNotice('Saved place added.');
      await loadActive('safety');
    } catch (err) {
      setError(err.message);
    }
  }

  async function deletePlace(id) {
    await apiFetch(`/community/saved-places/${id}`, { method: 'DELETE' });
    await loadActive('safety');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECE9DF]">
        <div className="flex flex-wrap gap-1 bg-[#EFECE4] p-1 rounded-xl text-xs font-semibold">
          {[
            { key: 'notifications', label: unreadCount ? `Alerts (${unreadCount})` : 'Alerts' },
            { key: 'preferences', label: 'Preferences' },
            { key: 'complaints', label: 'Complaints' },
            { key: 'safety', label: 'Places & Emergency' },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setSubTab(t.key);
                setNotice('');
                setError('');
              }}
              className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
                subTab === t.key ? 'bg-white text-[#16221D] shadow-sm' : 'text-[#52615A]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {subTab === 'notifications' && unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="text-xs font-semibold text-[#154233] hover:underline cursor-pointer"
          >
            Mark all as read
          </button>
        )}
      </div>

      {error && (
        <div className="bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl p-3">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-[#E5EFEA] border border-[#C3D8CD] text-[#154233] text-xs font-medium rounded-xl p-3">
          {notice}
        </div>
      )}

      {/* Notifications */}
      {subTab === 'notifications' &&
        (notifications.length === 0 ? (
          <div className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-10 text-center text-sm text-[#52615A]">
            You have no notifications yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`border rounded-2xl p-4 text-xs flex flex-wrap justify-between items-start gap-3 ${
                  n.is_read
                    ? 'border-[#E2DFD5] bg-white'
                    : 'border-[#C3D8CD] bg-[#FAFBF9]'
                }`}
              >
                <div className="space-y-1 flex-1 min-w-52">
                  <div className="flex items-center gap-2">
                    {!n.is_read && <span className="w-2 h-2 rounded-full bg-[#154233]" />}
                    <p className="font-bold text-[#16221D] text-sm">{n.title}</p>
                    <span className="px-2 py-0.5 rounded-full bg-[#EFECE4] text-[#52615A] text-[10px] uppercase font-semibold">
                      {n.type}
                    </span>
                  </div>
                  <p className="text-[#52615A]">{n.message}</p>
                  <p className="text-[11px] text-[#78847D] tabular">
                    {new Date(n.created_at).toLocaleString()}
                  </p>
                </div>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => markRead(n.id)}
                    className="rc-btn-secondary py-1 px-2.5 text-xs"
                  >
                    Mark read
                  </button>
                )}
              </div>
            ))}
          </div>
        ))}

      {/* Notification Preferences */}
      {subTab === 'preferences' && (
        <form onSubmit={savePrefs} className="max-w-lg space-y-4">
          <div className="border border-[#E2DFD5] rounded-2xl divide-y divide-[#ECE9DF] bg-white">
            {[
              { key: 'booking_updates', label: 'Booking requests & updates' },
              { key: 'verification_updates', label: 'Student, driver & vehicle approvals' },
              { key: 'ride_reminders', label: 'Ride departure reminders' },
              { key: 'complaint_updates', label: 'Complaint resolution updates' },
              { key: 'admin_announcements', label: 'Campus admin announcements' },
            ].map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between gap-4 p-4 text-sm text-[#16221D] cursor-pointer"
              >
                <span className="font-medium">{item.label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs[item.key])}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, [item.key]: e.target.checked ? 1 : 0 }))
                  }
                  className="w-4 h-4 accent-[#154233] cursor-pointer"
                />
              </label>
            ))}
          </div>
          <button type="submit" className="rc-btn-primary">
            Save Preferences
          </button>
        </form>
      )}

      {/* Complaints */}
      {subTab === 'complaints' && (
        <div className="space-y-6">
          <form
            onSubmit={submitComplaint}
            className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-4 space-y-3"
          >
            <h3 className="text-sm font-bold text-[#16221D]">Submit a complaint or report</h3>
            <div className="grid sm:grid-cols-3 gap-3">
              <select
                value={complaintForm.category}
                onChange={(e) => setComplaintForm((p) => ({ ...p, category: e.target.value }))}
                className="rc-input bg-white"
              >
                <option>Behavior / Safety</option>
                <option>Late / No-show</option>
                <option>Fare Dispute</option>
                <option>Vehicle Issue</option>
                <option>Other</option>
              </select>
              <input
                type="number"
                value={complaintForm.ride_post_id}
                onChange={(e) => setComplaintForm((p) => ({ ...p, ride_post_id: e.target.value }))}
                placeholder="Ride Post ID (optional)"
                className="rc-input tabular"
              />
              <input
                type="number"
                value={complaintForm.reported_user_id}
                onChange={(e) =>
                  setComplaintForm((p) => ({ ...p, reported_user_id: e.target.value }))
                }
                placeholder="Reported User ID (optional)"
                className="rc-input tabular"
              />
            </div>
            <textarea
              rows={3}
              required
              value={complaintForm.description}
              onChange={(e) => setComplaintForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Describe what happened..."
              className="rc-input"
            />
            <input
              type="url"
              value={complaintForm.attachment_url}
              onChange={(e) => setComplaintForm((p) => ({ ...p, attachment_url: e.target.value }))}
              placeholder="Supporting attachment URL (optional)"
              className="rc-input"
            />
            <button type="submit" className="rc-btn-primary">
              Submit Complaint
            </button>
          </form>

          {complaints.length > 0 && (
            <div className="space-y-3">
              {complaints.map((c) => (
                <div key={c.id} className="border border-[#E2DFD5] rounded-2xl p-4 text-xs space-y-1.5 bg-white">
                  <div className="flex justify-between items-start gap-2">
                    <p className="font-bold text-[#16221D] text-sm">
                      #{c.id} · {c.category}
                    </p>
                    <span
                      className={`px-2.5 py-0.5 rounded-full uppercase font-semibold text-[11px] ${
                        COMPLAINT_BADGE[c.status] || 'bg-[#EFECE4]'
                      }`}
                    >
                      {c.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[#52615A]">{c.description}</p>
                  {c.attachments?.map((a) => (
                    <a
                      key={a.id}
                      href={a.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#154233] font-semibold hover:underline block"
                    >
                      View attachment ↗
                    </a>
                  ))}
                  {c.admin_notes && (
                    <p className="bg-[#E5EFEA] text-[#154233] rounded-lg px-3 py-2">
                      <strong>Admin note:</strong> {c.admin_notes}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Saved Places & Emergency Contacts */}
      {subTab === 'safety' && (
        <div className="grid md:grid-cols-2 gap-6">
          {/* Saved Places */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#16221D]">Saved places</h3>
            <form onSubmit={addPlace} className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-4 space-y-2.5">
              <input
                value={placeForm.label}
                onChange={(e) => setPlaceForm((p) => ({ ...p, label: e.target.value }))}
                placeholder="Label (e.g. Home, Campus Gate)"
                required
                className="rc-input"
              />
              <input
                value={placeForm.address}
                onChange={(e) => setPlaceForm((p) => ({ ...p, address: e.target.value }))}
                placeholder="Address (e.g. Kandirpar, Cumilla)"
                required
                className="rc-input"
              />
              <button type="submit" className="rc-btn-primary py-2">
                Save Place
              </button>
            </form>
            <div className="space-y-2">
              {places.map((p) => (
                <div key={p.id} className="border border-[#E2DFD5] rounded-xl p-3 text-xs flex justify-between items-center gap-2">
                  <div>
                    <p className="font-bold text-[#16221D]">{p.label}</p>
                    <p className="text-[#52615A]">{p.address}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deletePlace(p.id)}
                    className="text-[#B91C1C] font-semibold hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Emergency Contacts */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#16221D]">Emergency contacts</h3>
            <form onSubmit={addContact} className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-4 space-y-2.5">
              <input
                value={contactForm.contact_name}
                onChange={(e) => setContactForm((p) => ({ ...p, contact_name: e.target.value }))}
                placeholder="Contact name"
                required
                className="rc-input"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  value={contactForm.relationship}
                  onChange={(e) =>
                    setContactForm((p) => ({ ...p, relationship: e.target.value }))
                  }
                  placeholder="Relationship (e.g. Father)"
                  required
                  className="rc-input"
                />
                <input
                  value={contactForm.phone}
                  onChange={(e) => setContactForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="Phone number"
                  required
                  className="rc-input tabular"
                />
              </div>
              <button type="submit" className="rc-btn-primary py-2">
                Add Contact
              </button>
            </form>
            <div className="space-y-2">
              {contacts.map((c) => (
                <div key={c.id} className="border border-[#E2DFD5] rounded-xl p-3 text-xs flex justify-between items-center gap-2">
                  <div>
                    <p className="font-bold text-[#16221D]">
                      {c.contact_name} <span className="font-normal text-[#78847D]">· {c.relationship}</span>
                    </p>
                    <p className="text-[#52615A] tabular">{c.phone}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteContact(c.id)}
                    className="text-[#B91C1C] font-semibold hover:underline cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}