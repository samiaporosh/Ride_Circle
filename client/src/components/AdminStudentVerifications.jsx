import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

export default function AdminStudentVerifications() {
  const [filter, setFilter] = useState('pending');
  const [requests, setRequests] = useState([]);
  const [reasons, setReasons] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function loadRequests(statusFilter) {
    setLoading(true);
    setError('');
    try {
      const qs = statusFilter === 'all' ? '' : `?status=${statusFilter}`;
      const data = await apiFetch(`/verifications/admin/students${qs}`);
      setRequests(data.requests || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRequests(filter);
  }, [filter]);

  async function handleReview(id, action) {
    setError('');
    try {
      await apiFetch(`/verifications/admin/students/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action,
          rejection_reason: reasons[id] || '',
        }),
      });
      await loadRequests(filter);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="border-t border-slate-100 pt-4 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Admin: Student Verifications</h2>
        <div className="flex gap-1 bg-slate-100 p-1 rounded-lg text-xs">
          {['pending', 'approved', 'rejected', 'all'].map((tab) => (
            <button
              key={tab}
              onClick={() => setFilter(tab)}
              className={`px-2.5 py-1 rounded capitalize cursor-pointer ${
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

      {loading ? (
        <p className="text-xs text-slate-500">Loading requests...</p>
      ) : requests.length === 0 ? (
        <p className="text-xs text-slate-500">No {filter} requests.</p>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <div key={r.id} className="border border-slate-200 rounded-xl p-3 text-xs space-y-2">
              <div className="flex justify-between items-start gap-2">
                <div>
                  <p className="font-semibold text-slate-900 text-sm">
                    {r.full_name} ({r.student_id})
                  </p>
                  <p className="text-slate-600">
                    {r.department_code} • Batch {r.batch} • {r.phone}
                  </p>
                  <p className="text-slate-600">University email: {r.university_email}</p>
                  <a
                    href={r.id_card_doc_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-emerald-700 hover:underline break-all"
                  >
                    View ID card document
                  </a>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 uppercase font-semibold">
                  {r.status}
                </span>
              </div>

              {r.rejection_reason && (
                <p className="text-red-600">Rejection reason: {r.rejection_reason}</p>
              )}

              {r.status === 'pending' && (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    value={reasons[r.id] || ''}
                    onChange={(e) => setReasons((p) => ({ ...p, [r.id]: e.target.value }))}
                    placeholder="Reason (required if rejecting)"
                    className="flex-1 px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                  <button
                    onClick={() => handleReview(r.id, 'approve')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                  >
                    Approve
                  </button>
                  <button
                    onClick={() => handleReview(r.id, 'reject')}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 cursor-pointer"
                  >
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}