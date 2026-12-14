import { useEffect, useRef, useState } from 'react'
import { sb, queueStats, takeToken, cancelToken, watchMyQueue, shouldNotify } from './lib/lineless'
const CATS = ['Hospitals','Restaurants','Banks','Government offices','Shopping centres','Salons','Other services']
const statusOf = (t) => t.status === 'serving' ? 'YOUR TURN' : t.ahead <= 3 ? 'ALMOST YOUR TURN' : 'WAITING'

export default function Queue({ user, ask }) {
  const [cat, setCat] = useState(CATS[0]), [all, setAll] = useState([]), [st, setSt] = useState({}), [q, setQ] = useState(''), [sel, setSel] = useState(null), [stats, setStats] = useState(null)
  const [svc, setSvc] = useState(''), [name, setName] = useState(''), [party, setParty] = useState(1)
  const [tokens, setTokens] = useState([]), [msg, setMsg] = useState(''), [alerts, setAlerts] = useState([]), seen = useRef(new Set())

  useEffect(() => {
    const loadSt = () => sb.from('queue_stats').select('*').then(({ data }) => setSt(Object.fromEntries((data ?? []).map(x => [x.establishment_id, +x.waiting]))))
    sb.from('establishments').select('*, services(id,name)').order('name').then(({ data }) => setAll(data ?? [])); loadSt()
    const ch = sb.channel('est-live').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'establishments' },
      p => { setAll(a => a.map(e => e.id === p.new.id ? { ...e, ...p.new } : e)); loadSt() }).subscribe()
    return () => sb.removeChannel(ch)
  }, [])
  const ests = all.filter(e => q ? (e.name + ' ' + (e.area ?? '')).toLowerCase().includes(q.toLowerCase()) : e.category === cat)
  useEffect(() => { if (!sel) return; setSvc(sel.services?.[0]?.id ?? ''); queueStats(sel.id).then(({ data }) => setStats(data)) }, [sel])
  useEffect(() => {
    if (!user) { setTokens([]); return }
    return watchMyQueue((ts) => { setTokens(ts)
      ts.forEach(t => { const m = shouldNotify(t, seen.current); if (m) setAlerts(a => [`${t.label}: ${m}`, ...a].slice(0, 3)) }) })
  }, [user])

  const book = async () => {
    if (!user) return ask()
    const { error } = await takeToken(sel.id, svc || null, party, name || null)
    setMsg(error ? error.message : 'Token issued. You can leave the line.')
    if (!error) queueStats(sel.id).then(({ data }) => setStats(data))
  }
  const open = (e) => e.is_open && !e.queue_paused
  const wait = stats && sel ? Math.ceil(stats.waiting * sel.avg_service_minutes / sel.counters) : null

  return (<section id="queue" className="border-b-2 border-ink py-16"><div className="max-w-6xl mx-auto px-5">
    <h2 className="h text-6xl md:text-8xl border-b-2 border-ink pb-3 mb-6">Wait less.<br />Do more.</h2>
    <p className="text-xs font-extrabold tracking-widest my-3">STEP 1 — SELECT A SERVICE</p>
    <div className="flex flex-wrap gap-2">{CATS.map(c => <button key={c} className="chip" aria-pressed={c === cat} onClick={() => { setCat(c); setSel(null); setQ('') }}>{c}</button>)}</div>
    <p className="text-xs font-extrabold tracking-widest mt-6 mb-3">STEP 2 — SELECT A LOCATION</p>
    <label className="lbl max-w-sm mb-3">Search or type a place name<input className="inp" value={q} onChange={e => setQ(e.target.value)} placeholder="e.g. Central, City General" /></label>
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {ests.map(e => <div key={e.id} className="card"><span className={`text-[11px] font-extrabold tracking-widest ${open(e) ? 'text-green-700' : 'text-red-700'}`}>● {!e.is_open ? 'CLOSED' : e.queue_paused ? 'QUEUE PAUSED' : 'ACCEPTING TOKENS'}</span>
        <h3 className="h text-2xl my-1">{e.name}</h3><p className="text-sm opacity-70">{e.area} · {st[e.id] ?? 0} waiting · ~{Math.ceil((st[e.id] ?? 0) * e.avg_service_minutes / e.counters)} min</p>
        <button className="btn mt-2" disabled={!open(e)} onClick={() => setSel(e)}>SELECT →</button></div>)}
      {!ests.length && <p>No establishments found. Admins can register one from the Admin console.</p>}
    </div>
    <p className="text-xs font-extrabold tracking-widest mt-6 mb-3">STEP 3 — GET A DIGITAL TOKEN</p>
    <div className="card">{!sel ? <p className="opacity-70">Select an establishment above.</p> : <>
      <h3 className="h text-3xl mb-3">{sel.name}</h3>
      <div className="grid sm:grid-cols-4 gap-3 items-end">
        <label className="lbl">Service<select className="inp" value={svc} onChange={e => setSvc(e.target.value)}>{sel.services?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="lbl">Name<input className="inp" value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="lbl">Party size<input className="inp" type="number" min="1" max="20" value={party} onChange={e => setParty(+e.target.value)} /></label>
        <button className="btn" onClick={book}>GENERATE TOKEN</button></div>
      {wait != null && <p className="mt-3 text-sm">{stats.waiting} waiting · estimated wait about <b>{wait} min</b>.</p>}
      {msg && <p role="status" className="mt-2 font-semibold">{msg}</p>}</>}</div>
    <p className="text-xs font-extrabold tracking-widest mt-6 mb-3">STEP 4 — LIVE QUEUE TRACKING</p>
    {alerts.map((a, i) => <p key={i} role="status" className="bg-or border-2 border-ink p-2 mb-2 font-bold">{a}</p>)}
    {!user ? <p>Log in to see your live tokens.</p> : !tokens.length ? <p className="opacity-70">No active token.</p> :
      tokens.map(t => <div key={t.id} className="bg-ink text-cream p-5 mb-3">
        <div className="flex justify-between flex-wrap gap-2"><b className="h text-2xl">{t.establishment}</b><span className="bg-cream text-ink px-2 font-extrabold text-xs py-1">{statusOf(t)}</span></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-3">
          {[['YOUR TOKEN', t.label], ['NOW SERVING', t.now_serving_label], ['PEOPLE AHEAD', t.ahead], ['ESTIMATED WAIT', t.est_wait_minutes + ' MIN']].map(([k, v]) =>
            <div key={k}><span className="text-[11px] font-extrabold tracking-widest opacity-70">{k}</span><b className="h block text-5xl">{v}</b></div>)}</div>
        <div className="h-3 border-2 border-cream my-4" role="progressbar" aria-valuenow={Math.max(5, 100 - t.ahead * 12)}><i className="block h-full bg-or transition-all" style={{ width: Math.max(5, 100 - t.ahead * 12) + '%' }} /></div>
        <button className="btn btn-alt !text-cream !border-cream" onClick={() => cancelToken(t.id)}>CANCEL TOKEN</button></div>)}
  </div></section>)
}
