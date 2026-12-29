import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const STATUS_BADGE = {
  approved: 'bg-[#E5EFEA] text-[#154233]',
  pending: 'bg-[#FEF3C7] text-[#A16207]',
  rejected: 'bg-[#FEE2E2] text-[#B91C1C]',
};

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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECE9DF]">
        <p className="text-xs font-medium text-[#52615A] tabular">
          Showing {requests.length} {filter} request{requests.length === 1 ? '' : 's'}
        </p>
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
        <p className="text-sm text-[#52615A] py-8 text-center">Loading requests...</p>
      ) : requests.length === 0 ? (
        <div className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-10 text-center text-sm text-[#52615A]">
          No {filter} student verification requests.
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => (
            <div key={r.id} className="border border-[#E2DFD5] rounded-2xl p-5 text-xs space-y-3 bg-white">
              <div className="flex flex-wrap justify-between items-start gap-3">
                <div className="space-y-1">
                  <p className="font-bold text-[#16221D] text-sm">
                    {r.full_name} ({r.student_id})
                  </p>
                  <p className="text-[#52615A]">
                    {r.department_code} · Batch {r.batch} · <span className="tabular">{r.phone}</span>
                  </p>
                  <p className="text-[#52615A]">University email: {r.university_email}</p>
                  <a
                    href={r.id_card_doc_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[#154233] font-semibold hover:underline inline-block"
                  >
                    View BAIUST ID card ↗
                  </a>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full uppercase font-semibold text-[11px] ${
                    STATUS_BADGE[r.status] || 'bg-[#EFECE4] text-[#52615A]'
                  }`}
                >
                  {r.status}
                </span>
              </div>

              {r.rejection_reason && (
                <p className="text-[#B91C1C]">Rejection reason: {r.rejection_reason}</p>
              )}

              {r.status === 'pending' && (
                <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-[#ECE9DF]">
                  <input
                    value={reasons[r.id] || ''}
                    onChange={(e) => setReasons((p) => ({ ...p, [r.id]: e.target.value }))}
                    placeholder="Reason (required if rejecting)"
                    className="rc-input flex-1 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleReview(r.id, 'approve')}
                    className="rc-btn-primary py-1.5 px-4 text-xs"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReview(r.id, 'reject')}
                    className="rc-btn-secondary py-1.5 px-4 text-xs text-[#B91C1C]"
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