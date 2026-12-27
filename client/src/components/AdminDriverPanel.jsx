import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function AdminDriverPanel() {
  const [subTab, setSubTab] = useState('drivers'); // 'drivers' | 'vehicles'
  const [filter, setFilter] = useState('pending');
  const [items, setItems] = useState([]);
  const [reasons, setReasons] = useState({});
  const [error, setError] = useState('');

  async function load() {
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 bg-slate-100 p-1 rounded-lg text-xs font-medium">
          {['drivers', 'vehicles'].map((t) => (
            <button
              key={t}
              onClick={() => setSubTab(t)}
              className={`px-3 py-1 rounded capitalize cursor-pointer ${
                subTab === t ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
        <div className="flex gap-1 bg-slate-100 p-1 rounded-lg text-xs">
          {['pending', 'approved', 'rejected', 'all'].map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-2 py-1 rounded capitalize cursor-pointer ${
                filter === tab ? 'bg-white shadow-sm text-slate-900 font-medium' : 'text-slate-500'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg p-3">
          {error}
        </div>
      )}

      {items.length === 0 ? (
        <p className="text-xs text-slate-500">No {filter} {subTab}.</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const status = subTab === 'drivers' ? item.status : item.approval_status;
            return (
              <div key={item.id} className="border border-slate-200 rounded-xl p-3 text-xs space-y-2">
                <div className="flex justify-between gap-2">
                  <div>
                    <p className="font-semibold text-slate-900 text-sm">
                      {item.full_name} ({item.student_id}) — {item.department_code}
                    </p>
                    {subTab === 'drivers' ? (
                      <>
                        <p className="text-slate-600">
                          License: {item.license_number} • Exp: {String(item.license_expiry).slice(0, 10)}
                        </p>
                        <a
                          href={item.license_doc_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-700 hover:underline"
                        >
                          View license document
                        </a>
                      </>
                    ) : (
                      <>
                        <p className="text-slate-600">
                          {item.model} ({item.vehicle_type_name}) • Reg: {item.registration_number} • {item.seat_capacity} seat(s)
                        </p>
                        {item.documents?.map((d) => (
                          <a
                            key={d.id}
                            href={d.file_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-700 hover:underline block"
                          >
                            View {d.document_type} doc
                          </a>
                        ))}
                      </>
                    )}
                  </div>
                  <span className="px-2 py-0.5 h-fit rounded-full bg-slate-100 text-slate-700 uppercase font-semibold">
                    {status}
                  </span>
                </div>

                {item.rejection_reason && (
                  <p className="text-red-600">Reason: {item.rejection_reason}</p>
                )}

                {status === 'pending' && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      value={reasons[item.id] || ''}
                      onChange={(e) => setReasons((p) => ({ ...p, [item.id]: e.target.value }))}
                      placeholder="Reason (required if rejecting)"
                      className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                    <button
                      onClick={() => review(item.id, 'approve')}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => review(item.id, 'reject')}
                      className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 cursor-pointer"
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