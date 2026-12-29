import { useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { apiFetch } from './api';
import StudentVerificationCard from './components/StudentVerificationCard';
import AdminStudentVerifications from './components/AdminStudentVerifications';
import DriverVehiclePanel from './components/DriverVehiclePanel';
import AdminDriverPanel from './components/AdminDriverPanel';
import CreateRidePanel from './components/CreateRidePanel';
import RideFeedPanel from './components/RideFeedPanel';
import BookingsPanel from './components/BookingsPanel';
import ActivityPanel from './components/ActivityPanel';
import AdminOverviewPanel from './components/AdminOverviewPanel';
import NotificationBell from './components/NotificationBell';

const EMPTY_FORM = {
  full_name: '',
  student_id: '',
  department_id: '',
  batch: '',
  phone: '',
  email: '',
  password: '',
};

function BrandMark({ size = 19 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="8" />
      <path d="M8 15c1.5-2.5 6.5-2.5 8 0" />
      <circle cx="9.5" cy="9.5" r="1.2" fill="currentColor" />
      <circle cx="14.5" cy="9.5" r="1.2" fill="currentColor" />
    </svg>
  );
}

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.72 1.22 9.22 3.6l6.9-6.9C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l8.03 6.23C12.5 13.72 17.77 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.59 28.55c-.48-1.45-.76-2.99-.76-4.55s.27-3.1.76-4.55l-8.03-6.23C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l8.03-6.23z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-8.03 6.23C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RC';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function App() {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState(EMPTY_FORM);
  const [departments, setDepartments] = useState([]);
  const [profile, setProfile] = useState(null);
  const [pendingGoogleUser, setPendingGoogleUser] = useState(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const isRegisteringRef = useRef(false);
  const [tab, setTab] = useState('rides');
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
        setPendingGoogleUser(null);
        setLoadingAuth(false);
        return;
      }
      try {
        const token = await fbUser.getIdToken();
        const data = await apiFetch('/auth/me', {}, token);
        const user = data.user;
        setProfile(user);
        setPendingGoogleUser(null);
        setError('');
        setTab(
          user.role === 'admin' || user.verification_status === 'approved'
            ? 'rides'
            : 'verification'
        );
      } catch (err) {
        setProfile(null);
        if (err.status === 404) {
          // Signed into Firebase (e.g. via Google) but needs a BAIUST profile in MySQL
          setPendingGoogleUser(fbUser);
          setForm((prev) => ({
            ...EMPTY_FORM,
            full_name: prev.full_name || fbUser.displayName || '',
            email: fbUser.email || '',
          }));
          setError('');
        } else {
          setPendingGoogleUser(null);
          setError(err.message);
        }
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

  async function handleGoogleSignIn() {
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      await signInWithPopup(auth, googleProvider);
      // onAuthStateChanged handles login OR prompts for BAIUST profile completion
    } catch (err) {
      if (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') {
        setError(err.message);
      }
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
      setTab('verification');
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

  async function handleCompleteGoogleProfile(e) {
    e.preventDefault();
    setError('');
    setMessage('');
    setSubmitting(true);
    try {
      const token = await pendingGoogleUser.getIdToken();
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
      setPendingGoogleUser(null);
      setTab('verification');
      setForm(EMPTY_FORM);
    } catch (err) {
      setError(err.message);
    } finally {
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
    setPendingGoogleUser(null);
    setForm(EMPTY_FORM);
  }

  if (loadingAuth) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[#F6F5F0] text-[#52615A]">
        <div className="w-10 h-10 rounded-xl bg-[#154233] text-white flex items-center justify-center">
          <BrandMark size={20} />
        </div>
        <p className="text-sm font-medium">Loading RideCircle...</p>
      </div>
    );
  }

  // Signed-in App Shell
  if (profile) {
    const isAdmin = profile.role === 'admin';
    const status = profile.verification_status || 'pending';
    const navItems = [
      { key: 'rides', label: 'Find Rides' },
      { key: 'create', label: 'Post a Ride' },
      { key: 'bookings', label: 'Bookings' },
      { key: 'drivers', label: 'Drivers & Vehicles' },
      { key: 'verification', label: isAdmin ? 'Verifications' : 'Profile' },
      { key: 'activity', label: isAdmin ? 'Admin' : 'Alerts & Safety' },
    ];

    const badgeClasses =
      status === 'approved'
        ? 'bg-[#E5EFEA] text-[#154233]'
        : status === 'rejected'
        ? 'bg-[#FEE2E2] text-[#B91C1C]'
        : 'bg-[#FEF3C7] text-[#A16207]';

    const pageTitles = {
      rides: {
        title: 'Find a campus ride',
        sub: 'Browse active rides shared by verified BAIUST students across Cumilla.',
      },
      create: {
        title: 'Post a ride',
        sub: 'Choose Passenger or Driver for this post—no separate account needed.',
      },
      bookings: {
        title: 'Bookings & trips',
        sub: 'Manage group seats, promo codes, simulated payments, and ratings.',
      },
      drivers: {
        title: isAdmin ? 'Admin: Drivers & vehicles' : 'Driver & vehicle eligibility',
        sub: isAdmin
          ? 'Review driving licences and vehicle documents before unlocking Driver Posts.'
          : 'Only approved drivers with approved vehicles can publish active Driver Posts.',
      },
      verification: {
        title: isAdmin ? 'Admin: Student verifications' : 'Student profile & verification',
        sub: isAdmin
          ? 'Verify BAIUST student ID cards before granting campus ride access.'
          : 'Your campus account details and verification status.',
      },
      activity: {
  title: isAdmin ? 'Admin overview & logs' : 'Alerts, complaints & safety',
  sub: isAdmin
    ? 'Monitor platform stats, users, complaints, refunds, promo codes, and audit logs.'
    : 'Notifications, complaint reports, saved places, and emergency contacts.',
},
    };

    return (
      <div className="min-h-screen flex flex-col bg-[#F6F5F0]">
        <header className="sticky top-0 z-30 bg-[#FFFFFF]/95 backdrop-blur border-b border-[#E2DFD5]">
          <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setTab('rides')}
              className="flex items-center gap-2.5 shrink-0 cursor-pointer text-left"
            >
              <div className="w-9 h-9 rounded-xl bg-[#154233] text-white flex items-center justify-center">
                <BrandMark size={19} />
              </div>
              <div className="leading-tight hidden sm:block">
                <p className="font-bold text-base text-[#16221D] rc-track">RideCircle</p>
                <p className="text-[11px] text-[#78847D]">BAIUST Campus</p>
              </div>
            </button>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1 bg-[#EFECE4] p-1 rounded-xl text-xs font-semibold"
            >
              {navItems.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`px-3.5 py-2 rounded-lg transition cursor-pointer whitespace-nowrap ${
                    tab === item.key
                      ? 'bg-white text-[#16221D] shadow-sm'
                      : 'text-[#52615A] hover:text-[#16221D]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="flex items-center gap-3 shrink-0">
              <NotificationBell />
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold uppercase ${badgeClasses}`}
              >
                {status === 'approved' ? 'Verified' : status}
              </span>
              <div className="flex items-center gap-2.5 pl-2 border-l border-[#E2DFD5]">
                <div className="w-8 h-8 rounded-full bg-[#154233] text-white text-xs font-bold flex items-center justify-center">
                  {getInitials(profile.full_name)}
                </div>
                <div className="hidden lg:block leading-tight text-xs">
                  <p className="font-semibold text-[#16221D]">{profile.full_name}</p>
                  <p className="text-[#78847D]">
                    {isAdmin ? 'Admin' : `${profile.department_code} · Batch ${profile.batch}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="text-xs font-medium text-[#52615A] hover:text-[#16221D] px-2.5 py-1.5 rounded-lg hover:bg-[#EFECE4] transition cursor-pointer"
                >
                  Log out
                </button>
              </div>
            </div>
          </div>

          <div className="md:hidden border-t border-[#ECE9DF] px-3 py-2 flex gap-1.5 overflow-x-auto no-scrollbar text-xs font-semibold">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`px-3 py-1.5 rounded-lg whitespace-nowrap cursor-pointer transition ${
                  tab === item.key
                    ? 'bg-[#154233] text-white'
                    : 'bg-[#EFECE4] text-[#52615A]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        <main className="max-w-6xl w-full mx-auto px-4 py-6 sm:py-8 space-y-6 flex-1 fade-in">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold rc-track text-[#16221D]">
                {pageTitles[tab].title}
              </h1>
              <p className="text-sm text-[#52615A] mt-1">{pageTitles[tab].sub}</p>
            </div>
            {tab === 'rides' && (
              <button
                type="button"
                onClick={() => setTab('create')}
                className="rc-btn-primary inline-flex items-center gap-1.5"
              >
                <span>+</span> Post a Ride
              </button>
            )}
          </div>

          {tab === 'verification' && !isAdmin && (
            <div className="rc-card p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#ECE9DF] pb-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-2xl bg-[#154233] text-white font-bold flex items-center justify-center text-base">
                    {getInitials(profile.full_name)}
                  </div>
                  <div>
                    <p className="font-bold text-lg text-[#16221D]">{profile.full_name}</p>
                    <p className="text-xs text-[#52615A]">
                      {profile.student_id} · {profile.department_code} — {profile.department_name}
                    </p>
                  </div>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-semibold uppercase ${badgeClasses}`}>
                  {status}
                </span>
              </div>
              <div className="grid sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="text-[#78847D]">Email</p>
                  <p className="font-semibold text-[#16221D] mt-0.5 break-all">{profile.email}</p>
                </div>
                <div>
                  <p className="text-[#78847D]">Batch</p>
                  <p className="font-semibold text-[#16221D] mt-0.5">{profile.batch}</p>
                </div>
                <div>
                  <p className="text-[#78847D]">Phone</p>
                  <p className="font-semibold text-[#16221D] mt-0.5 tabular">{profile.phone}</p>
                </div>
              </div>
            </div>
          )}

          <div className="rc-card p-5 sm:p-6">
            {tab === 'rides' && (
              <RideFeedPanel
                profile={profile}
                refreshKey={rideRefreshKey}
                onBooked={() => setBookingRefreshKey((k) => k + 1)}
              />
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
            {tab === 'bookings' && <BookingsPanel refreshKey={bookingRefreshKey} />}
            {tab === 'drivers' &&
              (isAdmin ? <AdminDriverPanel /> : <DriverVehiclePanel profile={profile} />)}
            {tab === 'verification' &&
              (isAdmin ? (
                <AdminStudentVerifications />
              ) : (
                <StudentVerificationCard profile={profile} />
              ))}
              {tab === 'activity' &&
  (isAdmin ? <AdminOverviewPanel /> : <ActivityPanel />)}
          </div>
        </main>

        <footer className="border-t border-[#E2DFD5] py-4 px-4 text-center text-xs text-[#78847D]">
          RideCircle · Share the Ride. Connect the Campus. · Exclusively for BAIUST
        </footer>
      </div>
    );
  }

  // Signed-out Split Login / Register / Complete Google Profile Page
  return (
    <main className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-4 sm:p-6">
      <div className="rc-card overflow-hidden grid lg:grid-cols-12 w-full max-w-5xl min-h-150 fade-in">
        {/* Left Transit Hero Panel */}
        <section className="lg:col-span-6 bg-[#154233] text-[#F4F6F4] p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
          <svg
            className="absolute -right-24 -top-24 w-96 h-96 opacity-[0.07] pointer-events-none"
            viewBox="0 0 200 200"
            fill="none"
            aria-hidden="true"
          >
            <circle cx="100" cy="100" r="88" stroke="#FFFFFF" strokeWidth="1.5" />
            <circle cx="100" cy="100" r="62" stroke="#FFFFFF" strokeWidth="1.5" />
            <circle cx="100" cy="100" r="36" stroke="#FFFFFF" strokeWidth="1.5" />
          </svg>

          <div className="relative z-10 flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F4F6F4] text-[#154233] flex items-center justify-center shadow-sm">
              <BrandMark size={22} />
            </div>
            <div>
              <p className="font-bold text-lg leading-tight rc-track">RideCircle</p>
              <p className="text-xs text-[#BDD1C7]">BAIUST Campus Ride-Sharing</p>
            </div>
          </div>

          <div className="relative z-10 my-8 lg:my-10 space-y-6">
            <div>
              <h1 className="text-3xl sm:text-4xl font-bold leading-[1.12] rc-track">
                Share the Ride.
                <br />
                Connect the Campus.
              </h1>
              <p className="mt-3 text-sm text-[#CBE0D5] max-w-md leading-relaxed">
                Verified BAIUST students travelling between Cumilla city and campus—ride as a
                passenger today, offer open seats tomorrow, all from one account.
              </p>
            </div>

            <div className="bg-[#1C513F] border border-[#2B6652] rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs text-[#BDD1C7] mb-3">
                <span className="font-medium">Popular morning corridor</span>
                <span className="tabular text-[#E5F0EA] font-semibold">~32 min</span>
              </div>
              <svg className="w-full h-14" viewBox="0 0 420 56" fill="none" aria-label="Kandirpar to BAIUST route">
                <path
                  d="M24 28 C110 28, 130 28, 210 28 C290 28, 310 28, 396 28"
                  stroke="#6FA38D"
                  strokeWidth="2.5"
                  strokeDasharray="5 6"
                />
                <circle cx="24" cy="28" r="6" fill="#F4F6F4" />
                <circle cx="148" cy="28" r="4.5" fill="#1C513F" stroke="#F4F6F4" strokeWidth="2" />
                <circle cx="272" cy="28" r="4.5" fill="#1C513F" stroke="#F4F6F4" strokeWidth="2" />
                <circle cx="396" cy="28" r="7" fill="#E6B35A" stroke="#F4F6F4" strokeWidth="2" />
                <text x="24" y="50" textAnchor="start" fill="#E9F2ED" fontSize="12" fontWeight="600">
                  Kandirpar
                </text>
                <text x="148" y="50" textAnchor="middle" fill="#C4D8CE" fontSize="12">
                  Tomsom Br.
                </text>
                <text x="272" y="50" textAnchor="middle" fill="#C4D8CE" fontSize="12">
                  Kotbari
                </text>
                <text x="396" y="50" textAnchor="end" fill="#F6DFB0" fontSize="12" fontWeight="600">
                  BAIUST
                </text>
              </svg>
            </div>
          </div>

          <div className="relative z-10 grid grid-cols-3 gap-4 border-t border-[#285E4B] pt-5 text-xs">
            <div>
              <p className="font-semibold text-[#F4F6F4]">Student-only</p>
              <p className="text-[#B8CDC2] mt-0.5">Admin-verified IDs</p>
            </div>
            <div>
              <p className="font-semibold text-[#F4F6F4]">Dual-role</p>
              <p className="text-[#B8CDC2] mt-0.5">Pick role per post</p>
            </div>
            <div>
              <p className="font-semibold text-[#F4F6F4]">Fair fares</p>
              <p className="text-[#B8CDC2] mt-0.5">Split seat costs</p>
            </div>
          </div>
        </section>

        {/* Right Form Panel */}
        <section className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center bg-white">
          <div className="max-w-sm w-full mx-auto space-y-5">
            {pendingGoogleUser ? (
              <>
                <div>
                  <h2 className="text-2xl font-bold rc-track text-[#16221D]">
                    Complete your BAIUST profile
                  </h2>
                  <p className="text-sm text-[#52615A] mt-1">
                    Signed in as <strong className="text-[#16221D]">{pendingGoogleUser.email}</strong>.
                    Add your student details once to finish setup.
                  </p>
                </div>

                {error && (
                  <div className="bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl p-3">
                    {error}
                  </div>
                )}

                <form onSubmit={handleCompleteGoogleProfile} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                      Full name
                    </label>
                    <input
                      name="full_name"
                      value={form.full_name}
                      onChange={updateField}
                      placeholder="e.g. Rakib Hasan"
                      required
                      className="rc-input"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                        Student ID
                      </label>
                      <input
                        name="student_id"
                        value={form.student_id}
                        onChange={updateField}
                        placeholder="1120106"
                        required
                        className="rc-input tabular"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                        Batch
                      </label>
                      <input
                        name="batch"
                        value={form.batch}
                        onChange={updateField}
                        placeholder="e.g. 20th"
                        required
                        className="rc-input"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                      Department
                    </label>
                    <select
                      name="department_id"
                      value={form.department_id}
                      onChange={updateField}
                      required
                      className="rc-input bg-white"
                    >
                      <option value="">Select department</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.code} — {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                      Phone number
                    </label>
                    <input
                      name="phone"
                      value={form.phone}
                      onChange={updateField}
                      placeholder="017XXXXXXXX"
                      required
                      className="rc-input tabular"
                    />
                  </div>

                  <button type="submit" disabled={submitting} className="w-full rc-btn-primary py-2.5 mt-1">
                    {submitting ? 'Saving...' : 'Finish Registration'}
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full rc-btn-secondary py-2 text-xs"
                  >
                    Use a different account
                  </button>
                </form>
              </>
            ) : (
              <>
                <div>
                  <h2 className="text-2xl font-bold rc-track text-[#16221D]">
                    {mode === 'login' ? 'Welcome back' : 'Create student account'}
                  </h2>
                  <p className="text-sm text-[#52615A] mt-1">
                    {mode === 'login'
                      ? 'Sign in with Google or your RideCircle account.'
                      : 'Register with Google or your BAIUST student details.'}
                  </p>
                </div>

                {/* Google Sign-In Button */}
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={submitting}
                  className="w-full flex items-center justify-center gap-2.5 bg-white border border-[#CEC9BA] hover:bg-[#F6F5F0] text-[#16221D] font-semibold text-sm py-2.5 rounded-xl transition cursor-pointer disabled:opacity-50"
                >
                  <GoogleIcon />
                  Continue with Google
                </button>

                <div className="flex items-center gap-3 text-xs text-[#78847D]">
                  <span className="flex-1 h-px bg-[#E2DFD5]" />
                  <span>or continue with email</span>
                  <span className="flex-1 h-px bg-[#E2DFD5]" />
                </div>

                <div className="grid grid-cols-2 bg-[#EFECE4] p-1 rounded-xl text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('login');
                      setError('');
                      setMessage('');
                    }}
                    className={`py-2 rounded-lg transition cursor-pointer ${
                      mode === 'login' ? 'bg-white text-[#16221D] shadow-sm' : 'text-[#52615A]'
                    }`}
                  >
                    Log in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('register');
                      setError('');
                      setMessage('');
                    }}
                    className={`py-2 rounded-lg transition cursor-pointer ${
                      mode === 'register' ? 'bg-white text-[#16221D] shadow-sm' : 'text-[#52615A]'
                    }`}
                  >
                    Register
                  </button>
                </div>

                {error && (
                  <div className="bg-[#FEE2E2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-xl p-3">
                    {error}
                  </div>
                )}
                {message && (
                  <div className="bg-[#E5EFEA] border border-[#C3D8CD] text-[#154233] text-xs rounded-xl p-3">
                    {message}
                  </div>
                )}

                <form
                  onSubmit={mode === 'login' ? handleLogin : handleRegister}
                  className="space-y-3"
                >
                  {mode === 'register' && (
                    <>
                      <div>
                        <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                          Full name
                        </label>
                        <input
                          name="full_name"
                          value={form.full_name}
                          onChange={updateField}
                          placeholder="e.g. Rakib Hasan"
                          required
                          className="rc-input"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                            Student ID
                          </label>
                          <input
                            name="student_id"
                            value={form.student_id}
                            onChange={updateField}
                            placeholder="1120106"
                            required
                            className="rc-input tabular"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                            Batch
                          </label>
                          <input
                            name="batch"
                            value={form.batch}
                            onChange={updateField}
                            placeholder="e.g. 20th"
                            required
                            className="rc-input"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                          Department
                        </label>
                        <select
                          name="department_id"
                          value={form.department_id}
                          onChange={updateField}
                          required
                          className="rc-input bg-white"
                        >
                          <option value="">Select department</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.code} — {d.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                          Phone number
                        </label>
                        <input
                          name="phone"
                          value={form.phone}
                          onChange={updateField}
                          placeholder="017XXXXXXXX"
                          required
                          className="rc-input tabular"
                        />
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-[#3C4B44] mb-1">
                      Email address
                    </label>
                    <input
                      type="email"
                      name="email"
                      value={form.email}
                      onChange={updateField}
                      placeholder="student@baiust.ac.bd"
                      required
                      className="rc-input"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-[#3C4B44]">Password</label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          className="text-xs font-medium text-[#154233] hover:underline cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      type="password"
                      name="password"
                      value={form.password}
                      onChange={updateField}
                      placeholder="Min 6 characters"
                      minLength={6}
                      required
                      className="rc-input"
                    />
                  </div>

                  <button type="submit" disabled={submitting} className="w-full rc-btn-primary py-2.5 mt-1">
                    {submitting
                      ? 'Please wait...'
                      : mode === 'login'
                      ? 'Log in to RideCircle'
                      : 'Create student account'}
                  </button>
                </form>

                <p className="text-xs text-[#78847D] text-center">
                  Exclusively for verified BAIUST students & authorized admins.
                </p>
              </>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}