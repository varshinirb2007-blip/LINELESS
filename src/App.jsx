import { useEffect, useState } from 'react'
import { sb, isAdmin, signOut } from './lib/lineless'
import Auth from './Auth'
import Queue from './Queue'
import Parking from './Parking'
import Admin from './Admin'
import Dashboard from './Dashboard'

function Strip() {
  const [n, setN] = useState(18)
  useEffect(() => { const i = setInterval(() => setN(x => x + 1), 2500); return () => clearInterval(i) }, [])
  return <div className="hidden md:flex flex-col gap-3 w-full" aria-hidden="true">{[0, 1, 2, 3, 4].map(i =>
    <div key={i} className={`border-2 border-ink px-5 py-4 h text-5xl flex justify-between items-center ${i ? '' : 'bg-ink text-cream'}`}>A{String(n + i).padStart(3, '0')}<span className="font-body text-xs font-extrabold tracking-widest">{i ? `+${i * 4} MIN` : 'NOW SERVING'}</span></div>)}
    <span className="text-[10px] font-extrabold tracking-widest">ILLUSTRATION: THE QUEUE MOVES, NOT YOU</span></div>
}

export default function App() {
  const [user, setUser] = useState(null), [admin, setAdmin] = useState(false), [login, setLogin] = useState(false)
  useEffect(() => {
    const load = async (s) => { setUser(s?.user ?? null); setAdmin(s?.user ? await isAdmin() : false) }
    sb.auth.getSession().then(({ data }) => load(data.session))
    const { data } = sb.auth.onAuthStateChange((_e, s) => setTimeout(() => load(s), 0))  // never await supabase calls inside this callback
    return () => data.subscription.unsubscribe()
  }, [])
  const ask = () => setLogin(true)
  return (<>
    <nav className="sticky top-0 z-20 bg-cream border-b-2 border-ink">
      <div className="max-w-6xl mx-auto px-5 h-14 flex items-center gap-5 overflow-x-auto whitespace-nowrap text-xs font-extrabold tracking-widest">
        <a href="#home" className="h text-2xl mr-auto">LINE<span className="text-or">LESS</span></a>
        <a href="#queue">QUEUE MANAGEMENT</a><a href="#parking">SMART PARKING</a><a href="#how">HOW IT WORKS</a>
        {user && <a href="#dashboard">DASHBOARD</a>}{admin && <a href="#admin">ADMIN</a>}
        {user ? <button className="btn" onClick={signOut}>LOG OUT</button> : <button className="btn" onClick={ask}>LOGIN / SIGN UP</button>}
      </div></nav>
    <header id="home" className="bg-or text-ink border-b-2 border-ink">
      <div className="max-w-6xl mx-auto px-5 py-14 grid md:grid-cols-[1.6fr_1fr] gap-10 items-end"><div>
        <span className="inline-block border-2 border-ink px-2 py-0.5 text-[11px] font-extrabold tracking-widest mb-4">THE FUTURE OF WAITING IS HERE.</span>
        <h1 className="h text-[clamp(52px,8.5vw,128px)]">Your time.<br />Your turn.<br />No queues.</h1>
        <p className="max-w-md text-lg font-semibold my-6">Skip the waiting. Book your token, track your position, and arrive exactly when you need to.</p>
        <a className="btn mr-2" href="#queue">GET YOUR TOKEN →</a><a className="btn btn-alt" href="#parking">FIND PARKING →</a>
      </div><Strip /></div></header>
    <Queue user={user} ask={ask} />
    <Parking user={user} ask={ask} />
    {user && <Dashboard user={user} />}
    <section id="how" className="border-b-2 border-ink py-16"><div className="max-w-6xl mx-auto px-5">
      <h2 className="h text-6xl md:text-8xl mb-8">How it works.</h2>
      <div className="grid md:grid-cols-3 border-2 border-ink">
        {[['01','Choose your destination','Find the service or establishment you need.'],['02','Get your digital token','Receive your token and track your live queue position.'],['03','Arrive at the right time','Get notified when your turn approaches. No physical queues.']].map(([n, t, d]) =>
          <div key={n} className="p-6 border-b-2 md:border-b-0 md:border-r-2 border-ink last:border-0"><b className="h text-6xl text-or">{n}</b><h3 className="h text-3xl my-2">{t}</h3>{d}</div>)}
      </div></div></section>
    {admin && <Admin user={user} />}
    <footer className="bg-ink text-cream py-12"><div className="max-w-6xl mx-auto px-5"><h2 className="h text-5xl md:text-7xl text-or">No lines. No waiting.<br />Just your time.</h2></div></footer>
    {login && <Auth onClose={() => setLogin(false)} />}
  </>)
}
