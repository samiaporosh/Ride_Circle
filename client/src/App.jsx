import { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { auth } from './firebase';
import { apiFetch } from './api';
import StudentVerificationCard from './components/StudentVerificationCard';
import AdminStudentVerifications from './components/AdminStudentVerifications';
import DriverVehiclePanel from './components/DriverVehiclePanel';
import AdminDriverPanel from './components/AdminDriverPanel';
import CreateRidePanel from './components/CreateRidePanel';
import RideFeedPanel from './components/RideFeedPanel';
import BookingsPanel from './components/BookingsPanel';

const EMPTY_FORM = {
  full_name: '',
  student_id: '',
  department_id: '',
  batch: '',
  phone: '',
  email: '',
  password: '',
};

export default function App() {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState(EMPTY_FORM);
  const [departments, setDepartments] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const isRegisteringRef = useRef(false);
  const [tab, setTab] = useState('verification'); // 'rides' | 'create' | 'drivers' | 'verification'
  const [rideRefreshKey, setRideRefreshKey] = useState(0);
const [bookingRefreshKey, setBookingRefreshKey] = useState(0);

  useEffect(() => {
    apiFetch('/departments')
      .then((data) => setDepartments(data.departments || []))
      .catch(() => setError('Could not load departments from server.'));
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (isRegisteringRef.current) return;
      if (!fbUser) {
        setProfile(null);
        setLoadingAuth(false);
        return;
      }
      try {
        const token = await fbUser.getIdToken();
        const data = await apiFetch('/auth/me', {}, token);
        setProfile(data.user);
      } catch (err) {
        setProfile(null);
        setError(err.message);
      } finally {
        setLoadingAuth(false);
      }
    });
    return unsubscribe;
  }, []);

  function updateField(e) {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      await signInWithEmailAndPassword(auth, form.email.trim(), form.password);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRegister(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    isRegisteringRef.current = true;
    let cred = null;
    try {
      cred = await createUserWithEmailAndPassword(auth, form.email.trim(), form.password);
      const token = await cred.user.getIdToken();
      const data = await apiFetch(
        '/auth/register',
        {
          method: 'POST',
          body: JSON.stringify({
            student_id: form.student_id,
            full_name: form.full_name,
            department_id: form.department_id,
            batch: form.batch,
            phone: form.phone,
          }),
        },
        token
      );
      setProfile(data.user);
      setForm(EMPTY_FORM);
    } catch (err) {
      if (cred?.user) {
        await cred.user.delete().catch(() => {});
      }
      setError(err.message);
    } finally {
      isRegisteringRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleForgotPassword() {
    setError('');
    setMessage('');
    if (!form.email.trim()) {
      setError('Enter your email first, then click Forgot password.');
      return;
    }
    try {
      await sendPasswordResetEmail(auth, form.email.trim());
      setMessage('Password reset link sent to your email.');
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleLogout() {
    setError('');
    setMessage('');
    await signOut(auth);
    setProfile(null);
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-slate-600">
        Loading RideCircle...
      </div>
    );
  }

  // Signed-in view
  if (profile) {
    const badgeColor =
      profile.verification_status === 'approved'
        ? 'bg-emerald-100 text-emerald-800'
        : profile.verification_status === 'rejected'
        ? 'bg-red-100 text-red-800'
        : 'bg-amber-100 text-amber-800';

    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-4xl bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">RideCircle</h1>
              <p className="text-xs text-slate-500">Share the Ride. Connect the Campus.</p>
            </div>
            <span className={`px-3 py-1 rounded-full text-xs font-semibold uppercase ${badgeColor}`}>
              {profile.verification_status || 'pending'}
            </span>
          </div>

          <div className="border-t border-slate-100 pt-4 space-y-2 text-sm text-slate-700">
            <p><span className="font-medium">Name:</span> {profile.full_name}</p>
            <p><span className="font-medium">Student ID:</span> {profile.student_id}</p>
            <p><span className="font-medium">Department:</span> {profile.department_code} — {profile.department_name}</p>
            <p><span className="font-medium">Batch:</span> {profile.batch}</p>
            <p><span className="font-medium">Phone:</span> {profile.phone}</p>
            <p><span className="font-medium">Email:</span> {profile.email}</p>
            <p><span className="font-medium">Account Role:</span> {profile.role}</p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 bg-slate-100 p-1 rounded-lg text-xs font-medium gap-1">
            {[
              { key: 'rides', label: 'Find Rides' },
              { key: 'create', label: 'Post a Ride' },
              { key: 'drivers', label: 'Drivers & Vehicles' },
              {
                key: 'verification',
                label: profile.role === 'admin' ? 'Student Verifications' : 'Verification',
              },
            ].map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`py-2 rounded-md cursor-pointer ${
                  tab === t.key ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

       {tab === 'rides' && (
  <RideFeedPanel
    profile={profile}
    refreshKey={rideRefreshKey}
    onBooked={() => setBookingRefreshKey((k) => k + 1)}
  />
)}
{tab === 'bookings' && (
  <BookingsPanel refreshKey={bookingRefreshKey} />
)}
          {tab === 'create' && (
            <CreateRidePanel
              profile={profile}
              onCreated={() => {
                setRideRefreshKey((k) => k + 1);
                setTab('rides');
              }}
            />
          )}
          {tab === 'drivers' &&
            (profile.role === 'admin' ? (
              <AdminDriverPanel />
            ) : (
              <DriverVehiclePanel profile={profile} />
            ))}
          {tab === 'verification' &&
            (profile.role === 'admin' ? (
              <AdminStudentVerifications />
            ) : (
              <StudentVerificationCard profile={profile} />
            ))}

          <button
            onClick={handleLogout}
            className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
          >
            Log out
          </button>
        </div>
      </div>
    );
  }

  // Signed-out view (Login / Register)
  return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-5">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-slate-900">RideCircle</h1>
          <p className="text-sm text-slate-500 mt-1">Share the Ride. Connect the Campus.</p>
        </div>

        <div className="grid grid-cols-2 bg-slate-100 p-1 rounded-lg text-sm font-medium">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(''); setMessage(''); }}
            className={`py-2 rounded-md cursor-pointer ${mode === 'login' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
          >
            Log in
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(''); setMessage(''); }}
            className={`py-2 rounded-md cursor-pointer ${mode === 'register' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-500'}`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg p-3">
            {error}
          </div>
        )}
        {message && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm rounded-lg p-3">
            {message}
          </div>
        )}

        <form onSubmit={mode === 'login' ? handleLogin : handleRegister} className="space-y-3">
          {mode === 'register' && (
            <>
              <input
                name="full_name"
                value={form.full_name}
                onChange={updateField}
                placeholder="Full name"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  name="student_id"
                  value={form.student_id}
                  onChange={updateField}
                  placeholder="BAIUST Student ID"
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
                <input
                  name="batch"
                  value={form.batch}
                  onChange={updateField}
                  placeholder="Batch (e.g. 16th)"
                  required
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
                />
              </div>
              <select
                name="department_id"
                value={form.department_id}
                onChange={updateField}
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="">Select department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
              <input
                name="phone"
                value={form.phone}
                onChange={updateField}
                placeholder="Phone number"
                required
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </>
          )}

          <input
            type="email"
            name="email"
            value={form.email}
            onChange={updateField}
            placeholder="Email address"
            required
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />
          <input
            type="password"
            name="password"
            value={form.password}
            onChange={updateField}
            placeholder="Password (min 6 characters)"
            minLength={6}
            required
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
          />

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            {submitting
              ? 'Please wait...'
              : mode === 'login'
              ? 'Log in'
              : 'Create student account'}
          </button>

          {mode === 'login' && (
            <button
              type="button"
              onClick={handleForgotPassword}
              className="w-full text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Forgot password?
            </button>
          )}
        </form>
      </div>
    </div>
  );
}