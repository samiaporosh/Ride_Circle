import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const STATUS_BADGE = {
  pending: 'bg-amber-100 text-amber-800',
  accepted: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
  cancelled: 'bg-slate-200 text-slate-700',
  completed: 'bg-sky-100 text-sky-800',
};

export default function BookingsPanel({ refreshKey = 0 }) {
  const [view, setView] = useState('mine'); // 'mine' | 'incoming'
  const [bookings, setBookings] = useState([]);
  const [methods, setMethods] = useState([]);
  const [paymentsByBooking, setPaymentsByBooking] = useState({});
  const [givenRatingsByBooking, setGivenRatingsByBooking] = useState({});
  const [reasons, setReasons] = useState({});
  const [promoInputs, setPromoInputs] = useState({});
  const [methodInputs, setMethodInputs] = useState({});
  const [refundInputs, setRefundInputs] = useState({});
  const [ratingInputs, setRatingInputs] = useState({});
  const [openHistory, setOpenHistory] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadAll(activeView = view) {
    setLoading(true);
    setError('');
    try {
      const path = activeView === 'mine' ? '/bookings/me' : '/bookings/incoming';
      const [bData, mData, pData, rData] = await Promise.all([
        apiFetch(path),
        apiFetch('/payments/methods'),
        apiFetch('/payments/me'),
        apiFetch('/ratings/me'),
      ]);
      setBookings(bData.bookings || []);
      setMethods(mData.methods || []);

      const pMap = {};
      for (const p of pData.payments || []) {
        if (!pMap[p.booking_id] || p.status === 'paid') pMap[p.booking_id] = p;
      }
      setPaymentsByBooking(pMap);

      const rMap = {};
      for (const r of rData.given || []) rMap[r.booking_id] = r;
      setGivenRatingsByBooking(rMap);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll(view);
  }, [view, refreshKey]);

  async function handleAction(id, action) {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/bookings/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ action, reason: reasons[id] || '' }),
      });
      setReasons((p) => ({ ...p, [id]: '' }));
      await loadAll(view);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleApplyPromo(bookingId) {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch('/payments/apply-promo', {
        method: 'POST',
        body: JSON.stringify({ booking_id: bookingId, code: promoInputs[bookingId] || '' }),
      });
      setNotice(res.message);
      setPromoInputs((p) => ({ ...p, [bookingId]: '' }));
      await loadAll(view);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handlePay(bookingId) {
    setError('');
    setNotice('');
    const methodId = methodInputs[bookingId] || methods[0]?.id;
    try {
      const res = await apiFetch('/payments', {
        method: 'POST',
        body: JSON.stringify({ booking_id: bookingId, payment_method_id: Number(methodId) }),
      });
      setNotice(res.message);
      await loadAll(view);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRefund(paymentId) {
    setError('');
    setNotice('');
    try {
      const res = await apiFetch(`/payments/${paymentId}/refund`, {
        method: 'POST',
        body: JSON.stringify({ reason: refundInputs[paymentId] || '' }),
      });
      setNotice(res.message);
      setRefundInputs((p) => ({ ...p, [paymentId]: '' }));
      await loadAll(view);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleRate(bookingId) {
    setError('');
    setNotice('');
    const input = ratingInputs[bookingId] || { score: 5, review: '' };
    try {
      await apiFetch('/ratings', {
        method: 'POST',
        body: JSON.stringify({
          booking_id: bookingId,
          score: Number(input.score || 5),
          review: input.review || '',
        }),
      });
      setNotice('Thanks! Your rating has been saved.');
      await loadAll(view);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-1 bg-slate-100 p-1 rounded-lg text-xs font-medium w-fit">
        <button
          onClick={() => setView('mine')}
          className={`px-3 py-1.5 rounded-md cursor-pointer ${
            view === 'mine' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'
          }`}
        >
          My Bookings (Passenger)
        </button>
        <button
          onClick={() => setView('incoming')}
          className={`px-3 py-1.5 rounded-md cursor-pointer ${
            view === 'incoming' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'
          }`}
        >
          Incoming Requests (Driver)
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg p-3">
          {error}
        </div>
      )}
      {notice && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs rounded-lg p-3">
          {notice}
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-500">Loading bookings...</p>
      ) : bookings.length === 0 ? (
        <p className="text-xs text-slate-500">
          {view === 'mine'
            ? "You haven't booked any rides yet."
            : 'No incoming booking requests for your Driver Posts yet.'}
        </p>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => {
            const payment = paymentsByBooking[b.id];
            const myRating = givenRatingsByBooking[b.id];
            const rInput = ratingInputs[b.id] || { score: 5, review: '' };

            return (
              <div key={b.id} className="border border-slate-200 rounded-xl p-4 text-xs space-y-2.5 bg-white">
                <div className="flex flex-wrap justify-between items-start gap-2">
                  <div>
                    <p className="font-bold text-slate-900 text-sm">
                      {b.start_location} → {b.destination}
                    </p>
                    <p className="text-slate-600 mt-0.5">
                      {String(b.departure_date).slice(0, 10)} at {String(b.departure_time).slice(0, 5)} •{' '}
                      {b.vehicle_model} ({b.vehicle_type_name})
                    </p>
                    <p className="text-slate-600">
                      {view === 'mine'
                        ? `Driver: ${b.driver_name} (${b.driver_dept}) • ${b.driver_phone}`
                        : `Passenger: ${b.passenger_name} (${b.passenger_student_id}, ${b.passenger_dept}) • ${b.passenger_phone}`}
                    </p>
                  </div>

                  <div className="text-right">
                    <span className={`px-2.5 py-0.5 rounded-full uppercase font-semibold text-[10px] ${STATUS_BADGE[b.status] || 'bg-slate-100'}`}>
                      {b.status}
                    </span>
                    <p className="font-bold text-emerald-700 mt-1">
                      ৳{Number(b.final_fare).toFixed(0)} ({b.seats_booked} seat{b.seats_booked > 1 ? 's' : ''})
                    </p>
                    {Number(b.discount_amount) > 0 && (
                      <p className="text-[11px] text-emerald-600">
                        Saved ৳{Number(b.discount_amount).toFixed(0)}
                      </p>
                    )}
                  </div>
                </div>

                {b.passengers?.length > 0 && (
                  <div className="bg-slate-50 rounded-lg p-2.5 space-y-1">
                    <p className="font-semibold text-slate-700">Passengers on this booking:</p>
                    {b.passengers.map((p, i) => (
                      <p key={p.id} className="text-slate-600">
                        {i + 1}. {p.passenger_name}
                        {p.pickup_stop ? ` — pickup: ${p.pickup_stop}` : ''}
                      </p>
                    ))}
                  </div>
                )}

                {/* Passenger: Promo code & simulated payment */}
                {view === 'mine' && ['accepted', 'completed'].includes(b.status) && !payment && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={promoInputs[b.id] || ''}
                        onChange={(e) => setPromoInputs((p) => ({ ...p, [b.id]: e.target.value }))}
                        placeholder="Promo code (e.g. BAIUST10)"
                        className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      />
                      <button
                        onClick={() => handleApplyPromo(b.id)}
                        className="px-3 py-1.5 rounded border border-slate-300 bg-white font-semibold hover:bg-slate-100 cursor-pointer"
                      >
                        Apply Promo
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 items-center">
                      <select
                        value={methodInputs[b.id] || methods[0]?.id || ''}
                        onChange={(e) => setMethodInputs((p) => ({ ...p, [b.id]: e.target.value }))}
                        className="px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        {methods.map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                      <button
                        onClick={() => handlePay(b.id)}
                        className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                      >
                        Pay ৳{Number(b.final_fare).toFixed(0)} (Simulated)
                      </button>
                    </div>
                  </div>
                )}

                {/* Passenger: Paid summary + Refund request */}
                {view === 'mine' && payment && (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 space-y-2">
                    <p className="text-emerald-900 font-medium">
                      Paid ৳{Number(payment.amount).toFixed(0)} via {payment.method_name} • Ref: {payment.transaction_ref}
                      {payment.refund_status ? ` • Refund: ${payment.refund_status}` : ''}
                    </p>
                    {!payment.refund_status && (
                      <div className="flex flex-wrap gap-2">
                        <input
                          value={refundInputs[payment.id] || ''}
                          onChange={(e) => setRefundInputs((p) => ({ ...p, [payment.id]: e.target.value }))}
                          placeholder="Reason if requesting refund"
                          className="flex-1 min-w-[160px] px-2 py-1 border border-emerald-300 rounded bg-white"
                        />
                        <button
                          onClick={() => handleRefund(payment.id)}
                          className="px-2.5 py-1 rounded border border-emerald-600 text-emerald-800 font-semibold hover:bg-emerald-100 cursor-pointer"
                        >
                          Request Refund
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Completed booking: Rating & Review */}
                {b.status === 'completed' && (
                  myRating ? (
                    <div className="bg-sky-50 border border-sky-200 rounded-lg p-2.5 text-sky-900">
                      You rated this ride <strong>{'★'.repeat(myRating.score)}</strong> ({myRating.score}/5)
                      {myRating.review ? ` — "${myRating.review}"` : ''}
                    </div>
                  ) : (
                    <div className="bg-sky-50 border border-sky-200 rounded-lg p-3 space-y-2">
                      <p className="font-semibold text-sky-900">
                        Rate your {view === 'mine' ? 'driver' : 'passenger'}
                      </p>
                      <div className="flex flex-wrap gap-2 items-center">
                        <select
                          value={rInput.score}
                          onChange={(e) =>
                            setRatingInputs((p) => ({
                              ...p,
                              [b.id]: { ...rInput, score: Number(e.target.value) },
                            }))
                          }
                          className="px-2.5 py-1.5 border border-sky-300 rounded bg-white"
                        >
                          {[5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>{n} ★</option>
                          ))}
                        </select>
                        <input
                          value={rInput.review}
                          onChange={(e) =>
                            setRatingInputs((p) => ({
                              ...p,
                              [b.id]: { ...rInput, review: e.target.value },
                            }))
                          }
                          placeholder="Optional review"
                          className="flex-1 min-w-[160px] px-2.5 py-1.5 border border-sky-300 rounded bg-white"
                        />
                        <button
                          onClick={() => handleRate(b.id)}
                          className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-700 cursor-pointer"
                        >
                          Submit Rating
                        </button>
                      </div>
                    </div>
                  )
                )}

                {['pending', 'accepted'].includes(b.status) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      value={reasons[b.id] || ''}
                      onChange={(e) => setReasons((p) => ({ ...p, [b.id]: e.target.value }))}
                      placeholder="Optional note / reason"
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                    {view === 'incoming' && b.status === 'pending' && (
                      <>
                        <button
                          onClick={() => handleAction(b.id, 'accept')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                        >
                          Accept
                        </button>
                        <button
                          onClick={() => handleAction(b.id, 'reject')}
                          className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-700 cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {view === 'incoming' && b.status === 'accepted' && (
                      <button
                        onClick={() => handleAction(b.id, 'complete')}
                        className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-semibold hover:bg-sky-700 cursor-pointer"
                      >
                        Mark Completed
                      </button>
                    )}
                    <button
                      onClick={() => handleAction(b.id, 'cancel')}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <button
                  onClick={() => setOpenHistory((p) => ({ ...p, [b.id]: !p[b.id] }))}
                  className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                >
                  {openHistory[b.id] ? 'Hide history' : `View status history (${b.history?.length || 0})`}
                </button>

                {openHistory[b.id] && (
                  <div className="border-t border-slate-100 pt-2 space-y-1 text-slate-600">
                    {(b.history || []).map((h) => (
                      <p key={h.id}>
                        <strong>{h.old_status ? `${h.old_status} → ` : ''}{h.new_status}</strong>
                        {h.changed_by_name ? ` by ${h.changed_by_name}` : ''}
                        {h.reason ? ` — "${h.reason}"` : ''}
                      </p>
                    ))}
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