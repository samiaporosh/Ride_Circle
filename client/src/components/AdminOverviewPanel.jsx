import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function AdminOverviewPanel() {
  const [subTab, setSubTab] = useState('overview'); // overview | users | complaints | finance | logs
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [complaints, setComplaints] = useState([]);
  const [notes, setNotes] = useState({});
  const [refunds, setRefunds] = useState([]);
  const [promotions, setPromotions] = useState([]);
  const [promoForm, setPromoForm] = useState({
    code: '',
    description: '',
    discount_type: 'percent',
    discount_value: 10,
    valid_from: '',
    valid_until: '',
    max_uses: 100,
  });
  const [logs, setLogs] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load(tab = subTab) {
    setError('');
    try {
      if (tab === 'overview') {
        const data = await apiFetch('/admin/overview');
        setStats(data.stats);
      } else if (tab === 'users') {
        const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
        const data = await apiFetch(`/admin/users${qs}`);
        setUsers(data.users || []);
      } else if (tab === 'complaints') {
        const data = await apiFetch('/admin/complaints');
        setComplaints(data.complaints || []);
      } else if (tab === 'finance') {
        const [rData, pData] = await Promise.all([
          apiFetch('/admin/refunds'),
          apiFetch('/admin/promotions'),
        ]);
        setRefunds(rData.refunds || []);
        setPromotions(pData.promotions || []);
      } else if (tab === 'logs') {
        const data = await apiFetch('/admin/audit-logs');
        setLogs(data.logs || []);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load(subTab);
  }, [subTab]);

  async function updateUserStatus(id, status) {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch(`/admin/users/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(res.message);
      await load('users');
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateComplaint(id, status) {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch(`/admin/complaints/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, admin_notes: notes[id] || '' }),
      });
      setNotice(res.message);
      await load('complaints');
    } catch (err) {
      setError(err.message);
    }
  }

  async function updateRefund(id, status) {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch(`/admin/refunds/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setNotice(res.message);
      await load('finance');
    } catch (err) {
      setError(err.message);
    }
  }

  async function createPromo(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const toSqlDate = (v) => (v ? v.replace('T', ' ') + (v.length === 16 ? ':00' : '') : '');
      const res = await apiFetch('/admin/promotions', {
        method: 'POST',
        body: JSON.stringify({
          ...promoForm,
          valid_from: toSqlDate(promoForm.valid_from),
          valid_until: toSqlDate(promoForm.valid_until),
        }),
      });
      setNotice(res.message);
      setPromoForm({
        code: '',
        description: '',
        discount_type: 'percent',
        discount_value: 10,
        valid_from: '',
        valid_until: '',
        max_uses: 100,
      });
      await load('finance');
    } catch (err) {
      setError(err.message);
    }
  }

  async function togglePromo(id) {
    await apiFetch(`/admin/promotions/${id}/toggle`, { method: 'PATCH' });
    await load('finance');
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-1 bg-[#EFECE4] p-1 rounded-xl text-xs font-semibold w-fit">
        {[
          { key: 'overview', label: 'Overview' },
          { key: 'users', label: 'Users' },
          { key: 'complaints', label: 'Complaints' },
          { key: 'finance', label: 'Refunds & Promos' },
          { key: 'logs', label: 'Audit Logs' },
        ].map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => {
              setSubTab(t.key);
              setError('');
              setNotice('');
            }}
            className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
              subTab === t.key ? 'bg-white text-[#16221D] shadow-sm' : 'text-[#52615A]'
            }`}
          >
            {t.label}
          </button>
        ))}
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

      {/* Overview Stats */}
      {subTab === 'overview' && stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3.5">
          {[
            { label: 'Total students', value: stats.total_students },
            { label: 'Verified students', value: stats.verified_students, accent: true },
            { label: 'Pending student IDs', value: stats.pending_student_verifications, warn: true },
            { label: 'Approved drivers', value: stats.approved_drivers, accent: true },
            { label: 'Pending driver reqs', value: stats.pending_driver_verifications, warn: true },
            { label: 'Vehicles (pending)', value: `${stats.total_vehicles} (${stats.pending_vehicles})` },
            { label: 'Total ride posts', value: stats.total_ride_posts },
            { label: 'Total bookings', value: stats.total_bookings },
            { label: 'Completed rides', value: stats.completed_rides, accent: true },
            { label: 'Cancelled rides', value: stats.cancelled_rides },
            { label: 'Open complaints', value: stats.pending_complaints, warn: true },
            { label: 'Pending refunds', value: stats.pending_refunds, warn: true },
          ].map((k) => (
            <div key={k.label} className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-4">
              <p className="text-xs text-[#78847D]">{k.label}</p>
              <p
                className={`text-2xl font-bold tabular mt-1 ${
                  k.accent
                    ? 'text-[#154233]'
                    : k.warn && Number(k.value) > 0
                    ? 'text-[#A16207]'
                    : 'text-[#16221D]'
                }`}
              >
                {k.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Users Management */}
      {subTab === 'users' && (
        <div className="space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              load('users');
            }}
            className="flex gap-2"
          >
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, student ID, or email"
              className="rc-input max-w-sm"
            />
            <button type="submit" className="rc-btn-primary py-2">
              Search
            </button>
          </form>

          <div className="space-y-2.5">
            {users.map((u) => (
              <div
                key={u.id}
                className="border border-[#E2DFD5] rounded-2xl p-4 text-xs flex flex-wrap justify-between items-center gap-3 bg-white"
              >
                <div>
                  <p className="font-bold text-[#16221D] text-sm">
                    {u.full_name || 'No profile'} ({u.student_id || '—'}) · {u.role}
                  </p>
                  <p className="text-[#52615A]">
                    {u.email} · {u.department_code || '—'} · Verified: {u.verification_status || '—'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EFECE4] text-[#16221D] uppercase font-semibold text-[11px]">
                    {u.status}
                  </span>
                  {u.role !== 'admin' && (
                    <>
                      {u.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => updateUserStatus(u.id, 'active')}
                          className="rc-btn-primary py-1 px-2.5 text-xs"
                        >
                          Activate
                        </button>
                      )}
                      {u.status !== 'suspended' && (
                        <button
                          type="button"
                          onClick={() => updateUserStatus(u.id, 'suspended')}
                          className="rc-btn-secondary py-1 px-2.5 text-xs text-[#A16207]"
                        >
                          Suspend
                        </button>
                      )}
                      {u.status !== 'deactivated' && (
                        <button
                          type="button"
                          onClick={() => updateUserStatus(u.id, 'deactivated')}
                          className="rc-btn-secondary py-1 px-2.5 text-xs text-[#B91C1C]"
                        >
                          Deactivate
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Complaints Review */}
      {subTab === 'complaints' &&
        (complaints.length === 0 ? (
          <p className="text-sm text-[#52615A] py-6 text-center">No complaints submitted yet.</p>
        ) : (
          <div className="space-y-3">
            {complaints.map((c) => (
              <div key={c.id} className="border border-[#E2DFD5] rounded-2xl p-4 text-xs space-y-2.5 bg-white">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <p className="font-bold text-[#16221D] text-sm">
                      #{c.id} · {c.category}
                    </p>
                    <p className="text-[#52615A]">
                      Reporter: {c.reporter_name} ({c.reporter_student_id})
                      {c.reported_name ? ` · Reported: ${c.reported_name}` : ''}
                    </p>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#EFECE4] uppercase font-semibold text-[11px]">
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
                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#ECE9DF]">
                  <input
                    value={notes[c.id] || ''}
                    onChange={(e) => setNotes((p) => ({ ...p, [c.id]: e.target.value }))}
                    placeholder="Admin action note"
                    className="rc-input flex-1 min-w-40 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => updateComplaint(c.id, 'under_review')}
                    className="rc-btn-secondary py-1.5 px-3 text-xs"
                  >
                    In Review
                  </button>
                  <button
                    type="button"
                    onClick={() => updateComplaint(c.id, 'resolved')}
                    className="rc-btn-primary py-1.5 px-3 text-xs"
                  >
                    Resolve
                  </button>
                  <button
                    type="button"
                    onClick={() => updateComplaint(c.id, 'dismissed')}
                    className="rc-btn-secondary py-1.5 px-3 text-xs text-[#B91C1C]"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}

      {/* Refunds & Promo Codes */}
      {subTab === 'finance' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-[#16221D]">Refund requests</h3>
            {refunds.length === 0 ? (
              <p className="text-xs text-[#52615A]">No refund requests.</p>
            ) : (
              refunds.map((rf) => (
                <div
                  key={rf.id}
                  className="border border-[#E2DFD5] rounded-2xl p-4 text-xs flex flex-wrap justify-between items-center gap-3 bg-white"
                >
                  <div>
                    <p className="font-bold text-[#16221D]">
                      {rf.passenger_name} ({rf.passenger_student_id}) · ৳{Number(rf.amount).toFixed(0)}
                    </p>
                    <p className="text-[#52615A]">
                      Ref: {rf.transaction_ref} · Reason: {rf.reason}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#EFECE4] uppercase font-semibold text-[11px]">
                      {rf.status}
                    </span>
                    {rf.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => updateRefund(rf.id, 'completed')}
                          className="rc-btn-primary py-1 px-2.5 text-xs"
                        >
                          Complete Refund
                        </button>
                        <button
                          type="button"
                          onClick={() => updateRefund(rf.id, 'rejected')}
                          className="rc-btn-secondary py-1 px-2.5 text-xs text-[#B91C1C]"
                        >
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3 border-t border-[#ECE9DF] pt-5">
            <h3 className="text-sm font-bold text-[#16221D]">Manage promo codes</h3>
            <form
              onSubmit={createPromo}
              className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-4 grid sm:grid-cols-3 gap-2.5"
            >
              <input
                value={promoForm.code}
                onChange={(e) => setPromoForm((p) => ({ ...p, code: e.target.value }))}
                placeholder="CODE (e.g. CAMPUS20)"
                required
                className="rc-input"
              />
              <select
                value={promoForm.discount_type}
                onChange={(e) => setPromoForm((p) => ({ ...p, discount_type: e.target.value }))}
                className="rc-input bg-white"
              >
                <option value="percent">Percent (%)</option>
                <option value="fixed">Fixed (৳)</option>
              </select>
              <input
                type="number"
                min="1"
                value={promoForm.discount_value}
                onChange={(e) => setPromoForm((p) => ({ ...p, discount_value: e.target.value }))}
                placeholder="Value"
                required
                className="rc-input tabular"
              />
              <input
                type="datetime-local"
                value={promoForm.valid_from}
                onChange={(e) => setPromoForm((p) => ({ ...p, valid_from: e.target.value }))}
                required
                className="rc-input"
              />
              <input
                type="datetime-local"
                value={promoForm.valid_until}
                onChange={(e) => setPromoForm((p) => ({ ...p, valid_until: e.target.value }))}
                required
                className="rc-input"
              />
              <input
                type="number"
                min="1"
                value={promoForm.max_uses}
                onChange={(e) => setPromoForm((p) => ({ ...p, max_uses: e.target.value }))}
                placeholder="Max uses"
                className="rc-input tabular"
              />
              <input
                value={promoForm.description}
                onChange={(e) => setPromoForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Description (optional)"
                className="rc-input sm:col-span-2"
              />
              <button type="submit" className="rc-btn-primary py-2">
                Create Promo
              </button>
            </form>

            <div className="space-y-2">
              {promotions.map((p) => (
                <div
                  key={p.id}
                  className="border border-[#E2DFD5] rounded-xl p-3 text-xs flex flex-wrap justify-between items-center gap-2 bg-white"
                >
                  <div>
                    <p className="font-bold text-[#16221D]">
                      {p.code} · {p.discount_type === 'percent' ? `${p.discount_value}% off` : `৳${p.discount_value} off`}
                    </p>
                    <p className="text-[#52615A] tabular">
                      Used {p.used_count}/{p.max_uses ?? '∞'} · Valid until {String(p.valid_until).slice(0, 10)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => togglePromo(p.id)}
                    className={`px-3 py-1 rounded-full font-semibold cursor-pointer ${
                      p.is_active
                        ? 'bg-[#E5EFEA] text-[#154233]'
                        : 'bg-[#EFECE4] text-[#52615A]'
                    }`}
                  >
                    {p.is_active ? 'Active' : 'Paused'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Audit Logs */}
      {subTab === 'logs' &&
        (logs.length === 0 ? (
          <p className="text-sm text-[#52615A] py-6 text-center">No audit logs yet.</p>
        ) : (
          <div className="border border-[#E2DFD5] rounded-2xl divide-y divide-[#ECE9DF] bg-white overflow-x-auto">
            {logs.map((l) => (
              <div key={l.id} className="p-3.5 text-xs flex flex-wrap justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#16221D]">
                    {l.action}{' '}
                    <span className="font-normal text-[#78847D]">
                      ({l.entity_type} #{l.entity_id})
                    </span>
                  </p>
                  <p className="text-[#52615A]">
                    By {l.actor_name || l.actor_email || 'System'}
                  </p>
                </div>
                <span className="text-[#78847D] tabular">
                  {new Date(l.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}