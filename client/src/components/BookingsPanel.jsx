import { useEffect, useState } from 'react';
import { apiFetch } from '../api';

const STATUS_BADGE = {
  pending: 'bg-[#FEF3C7] text-[#A16207]',
  accepted: 'bg-[#E5EFEA] text-[#154233]',
  rejected: 'bg-[#FEE2E2] text-[#B91C1C]',
  cancelled: 'bg-[#EFECE4] text-[#52615A]',
  completed: 'bg-[#E0F2FE] text-[#0369A1]',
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
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#ECE9DF]">
        <div className="flex gap-1 bg-[#EFECE4] p-1 rounded-xl text-xs font-semibold">
          <button
            type="button"
            onClick={() => setView('mine')}
            className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
              view === 'mine' ? 'bg-white text-[#16221D] shadow-sm' : 'text-[#52615A]'
            }`}
          >
            As Passenger
          </button>
          <button
            type="button"
            onClick={() => setView('incoming')}
            className={`px-3.5 py-1.5 rounded-lg transition cursor-pointer ${
              view === 'incoming' ? 'bg-white text-[#16221D] shadow-sm' : 'text-[#52615A]'
            }`}
          >
            Incoming (Driver)
          </button>
        </div>
        <span className="text-xs text-[#52615A] tabular">
          {bookings.length} {bookings.length === 1 ? 'booking' : 'bookings'}
        </span>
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

      {loading ? (
        <p className="text-sm text-[#52615A] py-8 text-center">Loading bookings...</p>
      ) : bookings.length === 0 ? (
        <div className="bg-[#F6F5F0] border border-[#E2DFD5] rounded-2xl p-10 text-center text-sm text-[#52615A]">
          {view === 'mine'
            ? "You haven't booked any rides yet."
            : 'No incoming booking requests for your Driver Posts yet.'}
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => {
            const payment = paymentsByBooking[b.id];
            const myRating = givenRatingsByBooking[b.id];
            const rInput = ratingInputs[b.id] || { score: 5, review: '' };

            return (
              <div key={b.id} className="border border-[#E2DFD5] rounded-2xl p-5 text-xs space-y-3.5 bg-white">
                <div className="flex flex-wrap justify-between items-start gap-3">
                  <div>
                    <h3 className="font-bold text-[#16221D] text-base rc-track">
                      {b.start_location} → {b.destination}
                    </h3>
                    <p className="text-[#52615A] mt-0.5 tabular">
                      {String(b.departure_date).slice(0, 10)} · {String(b.departure_time).slice(0, 5)} ·{' '}
                      {b.vehicle_model} ({b.vehicle_type_name})
                    </p>
                    <p className="text-[#52615A] mt-0.5">
                      {view === 'mine'
                        ? `Driver: ${b.driver_name} (${b.driver_dept}) · ${b.driver_phone}`
                        : `Passenger: ${b.passenger_name} (${b.passenger_student_id}, ${b.passenger_dept}) · ${b.passenger_phone}`}
                    </p>
                  </div>

                  <div className="text-right">
                    <span
                      className={`px-2.5 py-0.5 rounded-full uppercase font-semibold text-[11px] ${
                        STATUS_BADGE[b.status] || 'bg-[#EFECE4] text-[#52615A]'
                      }`}
                    >
                      {b.status}
                    </span>
                    <p className="font-bold text-[#154233] text-base mt-1 tabular">
                      ৳{Number(b.final_fare).toFixed(0)}{' '}
                      <span className="text-xs font-normal text-[#78847D]">
                        ({b.seats_booked} seat{b.seats_booked > 1 ? 's' : ''})
                      </span>
                    </p>
                    {Number(b.discount_amount) > 0 && (
                      <p className="text-[11px] text-[#154233]">
                        Saved ৳{Number(b.discount_amount).toFixed(0)}
                      </p>
                    )}
                  </div>
                </div>

                {b.passengers?.length > 0 && (
                  <div className="bg-[#F6F5F0] rounded-xl p-3 space-y-1">
                    <p className="font-semibold text-[#3C4B44]">Group passengers</p>
                    {b.passengers.map((p, i) => (
                      <p key={p.id} className="text-[#52615A]">
                        {i + 1}. {p.passenger_name}
                        {p.pickup_stop ? ` — pickup: ${p.pickup_stop}` : ''}
                      </p>
                    ))}
                  </div>
                )}

                {view === 'mine' && ['accepted', 'completed'].includes(b.status) && !payment && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#ECE9DF]">
                    <div className="flex items-center gap-2">
                      <input
                        value={promoInputs[b.id] || ''}
                        onChange={(e) => setPromoInputs((p) => ({ ...p, [b.id]: e.target.value }))}
                        placeholder="Promo (e.g. BAIUST10)"
                        className="rc-input w-40 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyPromo(b.id)}
                        className="rc-btn-secondary py-1.5 px-3 text-xs"
                      >
                        Apply Promo
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <select
                        value={methodInputs[b.id] || methods[0]?.id || ''}
                        onChange={(e) => setMethodInputs((p) => ({ ...p, [b.id]: e.target.value }))}
                        className="rc-input w-28 py-1.5 text-xs bg-white"
                      >
                        {methods.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => handlePay(b.id)}
                        className="rc-btn-primary py-1.5 px-3.5 text-xs"
                      >
                        Pay ৳{Number(b.final_fare).toFixed(0)}
                      </button>
                    </div>
                  </div>
                )}

                {view === 'mine' && payment && (
                  <div className="bg-[#E5EFEA] border border-[#C3D8CD] rounded-xl p-3 space-y-2">
                    <p className="text-[#154233] font-semibold">
                      Paid ৳{Number(payment.amount).toFixed(0)} via {payment.method_name} · Ref:{' '}
                      <span className="tabular">{payment.transaction_ref}</span>
                      {payment.refund_status ? ` · Refund: ${payment.refund_status}` : ''}
                    </p>
                    {!payment.refund_status && (
                      <div className="flex flex-wrap gap-2">
                        <input
                          value={refundInputs[payment.id] || ''}
                          onChange={(e) =>
                            setRefundInputs((p) => ({ ...p, [payment.id]: e.target.value }))
                          }
                          placeholder="Reason if requesting refund"
                          className="rc-input flex-1 min-w-[160px] py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleRefund(payment.id)}
                          className="rc-btn-secondary py-1.5 px-3 text-xs text-[#154233]"
                        >
                          Request Refund
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {b.status === 'completed' &&
                  (myRating ? (
                    <div className="bg-[#E0F2FE] border border-[#BAE6FD] rounded-xl p-3 text-[#0369A1]">
                      You rated this trip <strong>{'★'.repeat(myRating.score)}</strong> ({myRating.score}/5)
                      {myRating.review ? ` — "${myRating.review}"` : ''}
                    </div>
                  ) : (
                    <div className="bg-[#E0F2FE]/60 border border-[#BAE6FD] rounded-xl p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-[#0369A1]">
                          Rate your {view === 'mine' ? 'driver' : 'passenger'}
                        </p>
                        <div className="flex gap-1">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <button
                              key={n}
                              type="button"
                              onClick={() =>
                                setRatingInputs((p) => ({
                                  ...p,
                                  [b.id]: { ...rInput, score: n },
                                }))
                              }
                              className={`w-8 h-8 rounded-lg border font-bold cursor-pointer transition ${
                                rInput.score >= n
                                  ? 'bg-[#154233] text-white border-[#154233]'
                                  : 'bg-white text-[#52615A] border-[#C3D8CD]'
                              }`}
                            >
                              {n}★
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <input
                          value={rInput.review}
                          onChange={(e) =>
                            setRatingInputs((p) => ({
                              ...p,
                              [b.id]: { ...rInput, review: e.target.value },
                            }))
                          }
                          placeholder="Optional review"
                          className="rc-input flex-1 min-w-[160px] py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => handleRate(b.id)}
                          className="rc-btn-primary py-1.5 px-3.5 text-xs"
                        >
                          Submit Rating
                        </button>
                      </div>
                    </div>
                  ))}

                {['pending', 'accepted'].includes(b.status) && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#ECE9DF]">
                    <input
                      value={reasons[b.id] || ''}
                      onChange={(e) => setReasons((p) => ({ ...p, [b.id]: e.target.value }))}
                      placeholder="Optional note / reason"
                      className="rc-input flex-1 min-w-[160px] py-1.5 text-xs"
                    />
                    {view === 'incoming' && b.status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleAction(b.id, 'accept')}
                          className="rc-btn-primary py-1.5 px-3.5 text-xs"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAction(b.id, 'reject')}
                          className="rc-btn-secondary py-1.5 px-3 text-xs text-[#B91C1C]"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {view === 'incoming' && b.status === 'accepted' && (
                      <button
                        type="button"
                        onClick={() => handleAction(b.id, 'complete')}
                        className="px-3.5 py-1.5 rounded-lg bg-[#0369A1] text-white font-semibold text-xs hover:opacity-90 cursor-pointer"
                      >
                        Mark Completed
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleAction(b.id, 'cancel')}
                      className="rc-btn-secondary py-1.5 px-3 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setOpenHistory((p) => ({ ...p, [b.id]: !p[b.id] }))}
                  className="text-[#154233] font-semibold hover:underline cursor-pointer"
                >
                  {openHistory[b.id]
                    ? 'Hide status history'
                    : `View status history (${b.history?.length || 0})`}
                </button>

                {openHistory[b.id] && (
                  <div className="bg-[#F6F5F0] rounded-xl p-3 space-y-1 text-[#52615A]">
                    {(b.history || []).map((h) => (
                      <p key={h.id}>
                        <strong className="text-[#16221D]">
                          {h.old_status ? `${h.old_status} → ` : ''}
                          {h.new_status}
                        </strong>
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