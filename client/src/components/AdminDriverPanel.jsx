import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const STATUS_BADGE = {
  approved: 'bg-[#E5EFEA] text-[#154233]',
  pending: 'bg-[#FEF3C7] text-[#A16207]',
  rejected: 'bg-[#FEE2E2] text-[#B91C1C]',
};

export default function AdminDriverPanel() {
  const [subTab, setSubTab] = useState('drivers'); // 'drivers' | 'vehicles'
  const [filter, setFilter] = useState('pending');
  const [items, setItems] = useState([]);
  const [reasons, setReasons] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const qs = filter === 'all' ? '' : `?status=${filter}`;
      if (subTab === 'drivers') {
        const data = await apiFetch(`/drivers/admin/verifications${qs}`);
        setItems(data.requests || []);
      } else {
        const data = await apiFetch(`/drivers/admin/vehicles${qs}`);
        setItems(data.vehicles || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [subTab, filter]);

  async function review(id, action) {
    setError('');
    try {
      const path =
        subTab === 'drivers'
          ? `/drivers/admin/verifications/${id}`
          : `/drivers/admin/vehicles/${id}`;
      await apiFetch(path, {
        method: 'PATCH',
        body: JSON.stringify({ action, rejection_reason: reasons[id] || '' }),
      });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECE9DF]">
        <div className="flex gap-1 bg-[#EFECE4] p-1 rounded-xl text-xs font-semibold">
          {['drivers', 'vehicles'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setSubTab(t)}
              className={`px-3.5 py-1.5 rounded-lg capitalize transition cursor-pointer ${
                subTab === t ? 'bg-white text-[#16221D] shadow-sm' : 'text-[#52615A]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex gap-1 bg-[#EFECE4] p-1 rounded-xl text-xs font-medium">
          {['pending', 'approved', 'rejected', 'all'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-2.5 py-1 rounded-lg capitalize transition cursor-pointer ${
                filter === tab ? 'bg-white text-[#16221D] font-semibold shadow-sm' : 'text-[#52615A]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl p-3">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[#52615A] py-8 text-center">Loading {subTab}...</p>
      ) : items.length === 0 ? (
        <div className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-10 text-center text-sm text-[#52615A]">
          No {filter} {subTab}.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const status = subTab === 'drivers' ? item.status : item.approval_status;
            return (
              <div key={item.id} className="border border-[#E2DFD5] rounded-2xl p-5 text-xs space-y-3 bg-white">
                <div className="flex flex-wrap justify-between items-start gap-3">
                  <div className="space-y-1">
                    <p className="font-bold text-[#16221D] text-sm">
                      {item.full_name} ({item.student_id}) — {item.department_code}
                    </p>
                    {subTab === 'drivers' ? (
                      <>
                        <p className="text-[#52615A] tabular">
                          License: {item.license_number} · Exp: {String(item.license_expiry).slice(0, 10)}
                        </p>
                        <a
                          href={item.license_doc_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#154233] font-semibold hover:underline inline-block"
                        >
                          View license document ↗
                        </a>
                      </>
                    ) : (
                      <>
                        <p className="text-[#52615A] tabular">
                          {item.model} ({item.vehicle_type_name}) · Reg: {item.registration_number} ·{' '}
                          {item.seat_capacity} seat{item.seat_capacity > 1 ? 's' : ''}
                        </p>
                        {item.documents?.map((d) => (
                          <a
                            key={d.id}
                            href={d.file_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#154233] font-semibold hover:underline block"
                          >
                            View {d.document_type} doc ↗
                          </a>
                        ))}
                      </>
                    )}
                  </div>

                  <span
                    className={`px-2.5 py-0.5 rounded-full uppercase font-semibold text-[11px] ${
                      STATUS_BADGE[status] || 'bg-[#EFECE4] text-[#52615A]'
                    }`}
                  >
                    {status}
                  </span>
                </div>

                {item.rejection_reason && (
                  <p className="text-[#B91C1C]">Rejection reason: {item.rejection_reason}</p>
                )}

                {status === 'pending' && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#ECE9DF]">
                    <input
                      value={reasons[item.id] || ''}
                      onChange={(e) => setReasons((p) => ({ ...p, [item.id]: e.target.value }))}
                      placeholder="Reason (required if rejecting)"
                      className="rc-input flex-1 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => review(item.id, 'approve')}
                      className="rc-btn-primary py-1.5 px-4 text-xs"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => review(item.id, 'reject')}
                      className="rc-btn-secondary py-1.5 px-4 text-xs text-[#B91C1C]"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}