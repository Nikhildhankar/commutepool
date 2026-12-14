import { ArrowRight, Clock, Lock, MapPin, Phone, ShieldCheck, Users, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import BrandLogo from '../components/BrandLogo.jsx';
import { strings } from '../strings/en.js';

const MARQUEE_ITEMS = [
  'College & Office Carpools',
  'Route-Matched Daily Rides',
  'Zero Commission · Pay Directly',
  '~300 m Location Privacy Blur',
  'Meet on Route or Door Pickup',
  'Per-Date Seat Locking',
  'Open to Any Email',
];

const FEATURED_CORRIDOR = {
  route: 'Karve Nagar → Hinjewadi Ph 1',
  tag: 'Office',
  driver: 'Karan M. · White Hyundai i20',
  time: '08:45 · Mon–Fri',
  mode: 'Meet on route · Walk 320 m',
  share: '₹65',
  score: '92',
};

const COMPACT_CORRIDORS = [
  {
    route: 'NIT Raipur → Sector 6 Bhilai',
    tag: 'College',
    time: '08:30 · Mon–Sat',
    mode: 'Meet on route · Walk 250 m',
    share: '₹55',
    score: '89',
  },
  {
    route: 'Indiranagar → Bellandur',
    tag: 'Office',
    time: '09:10 · Mon–Fri',
    mode: 'Door pickup · 6 min detour',
    share: '₹70',
    score: '86',
  },
];

/** Public landing page with interactive route simulator, asymmetric bento, and privacy toggle. */
export default function LandingPage() {
  const [simMode, setSimMode] = useState('route');
  const [privacyAfter, setPrivacyAfter] = useState(false);

  const isRouteMode = simMode === 'route';

  return (
    <div className="min-h-screen bg-[#faf6ef] text-[#0f172a]">
      {/* Dark Atmospheric Hero Section */}
      <section className="hero-atmosphere text-white min-h-screen flex flex-col">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BrandLogo compact />
            <span className="text-lg font-extrabold tracking-tight text-white">CommutePool</span>
          </div>
          <nav className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-300">
            <a href="#corridors" className="hover:text-white transition-colors">Routes</a>
            <a href="#how-it-works" className="hover:text-white transition-colors">How it works</a>
            <a href="#privacy" className="hover:text-white transition-colors">Privacy</a>
            <a href="#cost-sharing" className="hover:text-white transition-colors">Cost sharing</a>
          </nav>
          <div className="flex items-center gap-2.5">
            <Link
              to="/login"
              className="rounded-lg border border-white/20 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-white/10 transition-colors"
            >
              {strings.auth.signIn}
            </Link>
            <Link
              to="/register"
              className="rounded-lg bg-[#f97316] px-3.5 py-1.5 text-xs font-bold text-[#0f172a] hover:bg-[#ea580c] transition-colors"
            >
              Sign up
            </Link>
          </div>
        </div>

        {/* Edge-faded left-to-right moving banner */}
        <div className="border-y border-white/10 bg-slate-950/45 py-2.5 overflow-hidden marquee-mask">
          <div className="animate-marquee-ltr flex items-center gap-8 text-[11px] font-mono font-medium tracking-wide text-slate-300 whitespace-nowrap">
            {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, i) => (
              <span key={i} className="inline-flex items-center gap-2.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#f97316]" />
                <span>{item}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Hero 2-column Grid */}
        <div className="flex-1 flex items-center">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 md:py-12 w-full grid gap-10 lg:grid-cols-[1.05fr_0.95fr] items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-[11px] font-mono font-semibold text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              Recurring carpools · India
            </span>

            <h1 className="mt-4 text-4xl sm:text-[3.25rem] font-extrabold tracking-tight leading-[1.05]">
              Same road.
              <br />
              Same time.
              <br />
              <span className="text-[#f97316]">Split the fuel.</span>
            </h1>

            <p className="mt-4 text-sm sm:text-base text-slate-300 max-w-lg leading-relaxed">
              CommutePool matches you with people already driving your daily corridor — for the whole week,
              not just one trip. Walk to a stop on their road, or get picked up at your door.
            </p>

            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-[#f97316] px-5 py-3 text-sm font-bold text-[#0f172a] hover:bg-[#ea580c] transition-colors"
              >
                Find a ride <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10 transition-colors"
              >
                Offer your seat <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="mt-8 pt-6 border-t border-white/10 grid grid-cols-3 gap-4 max-w-md">
              <div>
                <p className="text-lg font-extrabold font-mono text-white tabular-nums">~300 m</p>
                <p className="text-[11px] text-slate-400">Pre-accept blur</p>
              </div>
              <div>
                <p className="text-lg font-extrabold font-mono text-white tabular-nums">60 days</p>
                <p className="text-[11px] text-slate-400">Schedule horizon</p>
              </div>
              <div>
                <p className="text-lg font-extrabold font-mono text-[#f97316] tabular-nums">0%</p>
                <p className="text-[11px] text-slate-400">Platform fee</p>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Route & Match Simulator */}
          <div className="pixel-hover rounded-2xl border border-white/15 bg-slate-900/80 p-5 shadow-2xl backdrop-blur">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="inline-flex rounded-xl border border-white/15 bg-slate-950/60 p-0.5" role="group" aria-label="Simulate meeting mode">
                <button
                  type="button"
                  onClick={() => setSimMode('route')}
                  className={`px-3 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer ${
                    isRouteMode ? 'bg-[#047857] text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Meet on route
                </button>
                <button
                  type="button"
                  onClick={() => setSimMode('door')}
                  className={`px-3 py-1.5 rounded-[10px] text-xs font-bold transition-colors cursor-pointer ${
                    !isRouteMode ? 'bg-[#047857] text-white' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Door pickup
                </button>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 px-2.5 py-1 text-[11px] font-mono font-bold text-emerald-300 tabular-nums">
                {isRouteMode ? '92 MATCH' : '84 MATCH'}
              </span>
            </div>

            <svg viewBox="0 0 420 175" className="w-full h-44 rounded-xl bg-slate-950/60 border border-white/10" aria-hidden="true">
              {/* Street grid & park blocks */}
              <path d="M0 45 H420 M0 95 H420 M0 140 H420 M95 0 V175 M215 0 V175 M330 0 V175" stroke="#1e293b" strokeWidth="1" />
              <rect x="235" y="108" width="76" height="24" rx="6" fill="#064e3b" opacity="0.35" />
              <rect x="35" y="18" width="48" height="20" rx="5" fill="#1e293b" opacity="0.5" />

              {/* Driver main corridor */}
              <path
                d="M25 128 Q 160 118 235 74 T 395 32"
                stroke="#475569"
                strokeWidth="4"
                fill="none"
                strokeLinecap="round"
              />

              {isRouteMode ? (
                <>
                  {/* Matched shared segment */}
                  <path
                    d="M90 119 Q 175 102 235 74 T 355 40"
                    stroke="#10b981"
                    strokeWidth="4.5"
                    fill="none"
                    strokeLinecap="round"
                  />
                  {/* Moving car dot */}
                  <circle r="5.5" fill="#34d399" stroke="#ffffff" strokeWidth="2">
                    <animateMotion
                      dur="4s"
                      repeatCount="indefinite"
                      path="M90 119 Q 175 102 235 74 T 355 40"
                    />
                  </circle>
                  {/* Animated dashed walk */}
                  <path
                    d="M44 142 L 90 119"
                    stroke="#f97316"
                    strokeWidth="2.8"
                    strokeDasharray="4 4"
                    fill="none"
                    className="animate-dash-flow"
                  />
                  <circle cx="44" cy="142" r="6.5" fill="#0f172a" stroke="#ffffff" strokeWidth="2.5" />
                  <circle cx="90" cy="119" r="7" fill="#f97316" className="animate-pulse-ring" />
                  <circle cx="90" cy="119" r="5" fill="#f97316" />
                  <text x="16" y="128" fill="#cbd5e1" fontSize="10" fontWeight="600">You</text>
                  <text x="74" y="154" fill="#fdba74" fontSize="10.5" fontWeight="700">Walk 320 m to route</text>
                </>
              ) : (
                <>
                  {/* Door detour curve */}
                  <path
                    d="M25 128 Q 40 144 58 140 Q 135 112 235 74 T 355 40"
                    stroke="#10b981"
                    strokeWidth="4.5"
                    fill="none"
                    strokeLinecap="round"
                  />
                  <circle r="5.5" fill="#34d399" stroke="#ffffff" strokeWidth="2">
                    <animateMotion
                      dur="4.4s"
                      repeatCount="indefinite"
                      path="M25 128 Q 40 144 58 140 Q 135 112 235 74 T 355 40"
                    />
                  </circle>
                  <circle cx="58" cy="140" r="7" fill="#f97316" className="animate-pulse-ring" />
                  <circle cx="58" cy="140" r="5.5" fill="#f97316" stroke="#ffffff" strokeWidth="2" />
                  <text x="70" y="156" fill="#fdba74" fontSize="10.5" fontWeight="700">Driver detours 8 min to your door</text>
                </>
              )}

              {/* Drop-off pin */}
              <rect x="350" y="34" width="11" height="11" rx="2.5" fill="#ffffff" />
              <text x="304" y="24" fill="#e2e8f0" fontSize="10.5" fontWeight="600">Drop-off</text>
            </svg>

            <div className="mt-4 pt-3.5 border-t border-white/10 grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-base font-extrabold font-mono text-white tabular-nums">
                  {isRouteMode ? '0 min' : '8 min'}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Driver detour</p>
              </div>
              <div>
                <p className="text-base font-extrabold font-mono text-emerald-400 tabular-nums">
                  {isRouteMode ? '320 m' : '0 m'}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Rider walk</p>
              </div>
              <div>
                <p className="text-base font-extrabold font-mono text-[#f97316] tabular-nums">
                  {isRouteMode ? '₹65' : '₹70'}
                </p>
                <p className="text-[10px] uppercase tracking-wider text-slate-400">Est. share</p>
              </div>
            </div>
          </div>
          </div>
        </div>

        <div className="pb-5 text-center">
          <a
            href="#corridors"
            className="inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-400 hover:text-white transition-colors"
          >
            Scroll to explore ↓
          </a>
        </div>
      </section>

      {/* Asymmetric Example Corridors Bento */}
      <section id="corridors" className="max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#047857]">Example daily routes</p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#0f172a]">
              Built for recurring corridors
            </h2>
          </div>
          <Link to="/register" className="text-xs font-bold text-[#047857] hover:underline">
            Check your route →
          </Link>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Featured large corridor card */}
          <div className="card-editorial p-6 flex flex-col justify-between gap-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-emerald-100 text-emerald-800 px-3 py-0.5 text-xs font-bold">
                  {FEATURED_CORRIDOR.tag} · Featured match
                </span>
                <span className="rounded-full border border-[#047857] px-2.5 py-0.5 text-xs font-mono font-bold text-[#047857] tabular-nums">
                  {FEATURED_CORRIDOR.score} MATCH
                </span>
              </div>

              <h3 className="mt-4 text-xl font-extrabold text-[#0f172a]">{FEATURED_CORRIDOR.route}</h3>
              <p className="mt-1 text-xs text-[#475569]">{FEATURED_CORRIDOR.driver}</p>

              <div className="mt-4 space-y-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full border-2 border-[#0f172a] bg-white" />
                  <span className="font-semibold text-[#0f172a]">Karve Nagar</span>
                  <span className="text-[#475569]">· Walk 320 m to route</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#0f172a]" />
                  <span className="font-semibold text-[#0f172a]">Hinjewadi Phase 1</span>
                  <span className="text-[#475569]">· Approx. area until accepted</span>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#0f172a]/10 flex items-center justify-between">
              <span className="text-xs font-mono font-semibold text-[#475569]">{FEATURED_CORRIDOR.time}</span>
              <span className="text-xl font-extrabold font-mono text-[#0f172a] tabular-nums">
                {FEATURED_CORRIDOR.share}
              </span>
            </div>
          </div>

          {/* 2 stacked compact corridor cards */}
          <div className="grid gap-4">
            {COMPACT_CORRIDORS.map((c) => (
              <div key={c.route} className="card-editorial p-5 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-[#faf6ef] border border-[#0f172a]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#047857]">
                      {c.tag}
                    </span>
                    <p className="mt-2 text-base font-extrabold text-[#0f172a] flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-[#047857] shrink-0" />
                      {c.route}
                    </p>
                  </div>
                  <span className="text-lg font-extrabold font-mono text-[#0f172a] tabular-nums">
                    {c.share}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-[#475569]">
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Clock className="w-3.5 h-3.5" />
                    {c.time}
                  </span>
                  <span className="font-medium text-[#0f172a]">{c.mode}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Connected 01 -> 02 -> 03 How It Works Timeline */}
      <section id="how-it-works" className="max-w-6xl mx-auto px-4 sm:px-6 py-14">
        <p className="text-[11px] font-bold uppercase tracking-widest text-[#047857]">How it works</p>
        <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#0f172a]">
          Set it once. Ride all week.
        </h2>

        <div className="mt-8 relative grid gap-8 md:grid-cols-3">
          <div className="hidden md:block absolute top-5 left-8 right-8 h-px bg-[#0f172a]/15" aria-hidden="true" />
          {[
            {
              num: '01',
              title: 'Post your commute',
              body: 'Drivers add their route, days, departure time and max detour. Riders add pickup, drop-off, days, and max walking distance.',
            },
            {
              num: '02',
              title: 'See matches on your road',
              body: 'Every match gets a 0–100 score weighing detour, walking, and time difference, with a clear reason.',
            },
            {
              num: '03',
              title: 'Request dates, get a yes',
              body: 'Pick the dates you want. Drivers accept all, a subset, or decline. Seats lock per date so nobody is double booked.',
            },
          ].map((step) => (
            <div key={step.num} className="relative">
              <div className="w-10 h-10 rounded-full bg-[#0f172a] text-white font-mono text-xs font-bold flex items-center justify-center relative z-10">
                {step.num}
              </div>
              <h3 className="mt-4 text-lg font-extrabold text-[#0f172a]">{step.title}</h3>
              <p className="mt-1.5 text-sm text-[#475569] leading-relaxed">{step.body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Privacy Section */}
      <section id="privacy" className="bg-[#f3efe6] border-y border-[#0f172a]/10 py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid gap-8 md:grid-cols-2 items-center">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#047857]">Privacy by default</p>
            <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold text-[#0f172a]">
              Your address stays yours until you say yes
            </h2>
            <p className="mt-3 text-sm text-[#475569]">
              Before a request is accepted, both sides see only approximate areas. Exact points open up only for confirmed riders and drivers.
            </p>
            <ul className="mt-4 space-y-2 text-sm text-[#0f172a]">
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#047857] shrink-0" />
                Locations are blurred to roughly 300 m before acceptance.
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#047857] shrink-0" />
                First and last 500 m of a route are hidden.
              </li>
              <li className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#047857] shrink-0" />
                Phone number &amp; car plate hide again 24 hours after the ride.
              </li>
            </ul>
          </div>

          <div className="card-editorial p-5 space-y-4">
            <div className="grid grid-cols-2 rounded-xl border border-[#0f172a]/15 bg-[#faf6ef] p-0.5">
              <button
                type="button"
                onClick={() => setPrivacyAfter(false)}
                className={`py-2 rounded-[10px] text-xs font-bold cursor-pointer transition-colors ${
                  !privacyAfter ? 'bg-[#0f172a] text-white' : 'text-[#475569]'
                }`}
              >
                Before acceptance
              </button>
              <button
                type="button"
                onClick={() => setPrivacyAfter(true)}
                className={`py-2 rounded-[10px] text-xs font-bold cursor-pointer transition-colors ${
                  privacyAfter ? 'bg-[#047857] text-white' : 'text-[#475569]'
                }`}
              >
                After acceptance
              </button>
            </div>

            {!privacyAfter ? (
              <div className="rounded-xl bg-[#faf6ef] border border-dashed border-[#047857] p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-[#0f172a]">Karan M.</span>
                  <span className="text-xs font-semibold text-[#047857]">~300 m blurred zone</span>
                </div>
                <p className="text-xs text-[#475569]">White Hyundai i20 · Plate hidden</p>
                <p className="text-xs text-[#475569] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#047857]" />
                  Exact pickup pin &amp; phone hidden until accepted
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-emerald-50 border border-[#047857] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-extrabold text-[#0f172a]">Karan Mehta</span>
                  <span className="text-[11px] font-mono font-bold text-emerald-800">Visible 24h</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded-md bg-amber-50 border border-[#0f172a]/25 px-2 py-0.5 text-xs font-mono font-bold">
                    MH12 AB 1234
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-[#047857]">
                    <Phone className="w-3.5 h-3.5" />
                    +91 98765 43210
                  </span>
                </div>
                <p className="text-xs text-[#0f172a]">Exact gate pin &amp; coordinates unlocked.</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Cost sharing & Non-goals */}
      <section id="cost-sharing" className="max-w-6xl mx-auto px-4 sm:px-6 py-14 grid gap-6 md:grid-cols-2 items-start">
        <div className="card-editorial p-6">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#047857]">Cost sharing</p>
          <p className="mt-2 text-3xl font-extrabold font-mono text-[#0f172a] tabular-nums">
            ₹65 <span className="text-sm font-sans font-normal text-[#475569]">estimated share for a ride like this</span>
          </p>
          <p className="mt-2 text-sm text-[#475569]">
            The estimate comes from the shared distance, split equally between the people in the car. It is a guide, not a bill.
          </p>
          <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
            {strings.costDisclaimer}
          </div>
        </div>

        <div className="p-2">
          <h2 className="text-2xl font-extrabold text-[#0f172a]">What CommutePool is not</h2>
          <ul className="mt-4 space-y-2.5 text-sm text-[#0f172a]">
            <li className="flex items-center gap-2.5">
              <X className="w-4 h-4 text-rose-600 shrink-0" />
              No in-app payments, wallets or surge pricing.
            </li>
            <li className="flex items-center gap-2.5">
              <X className="w-4 h-4 text-rose-600 shrink-0" />
              No live GPS tracking of anyone.
            </li>
            <li className="flex items-center gap-2.5">
              <X className="w-4 h-4 text-rose-600 shrink-0" />
              No in-app chat. After acceptance you coordinate by phone.
            </li>
          </ul>
          <div className="mt-4 flex items-center gap-2 text-xs text-[#475569]">
            <Users className="w-4 h-4 text-[#047857] shrink-0" />
            <span>You can block or report anyone, and delete your account any time.</span>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <footer className="bg-[#0f172a] text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-extrabold">
              Your commute is <span className="text-[#f97316]">already someone else&apos;s.</span>
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              Open to any personal, college or work email. Takes a minute to set up.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/register"
              className="rounded-xl bg-[#f97316] px-5 py-2.5 text-xs font-bold text-[#0f172a] hover:bg-[#ea580c]"
            >
              Sign up
            </Link>
            <Link
              to="/login"
              className="rounded-xl border border-white/25 px-5 py-2.5 text-xs font-semibold text-white hover:bg-white/10"
            >
              Log in
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
