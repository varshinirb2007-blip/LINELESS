import { useEffect, useState } from 'react'
import { sb, myTokens, cancelToken, releaseReservation } from './lib/lineless'

export default function Dashboard({ user }) {
  const [tk, setTk] = useState([]), [hist, setHist] = useState([]), [res, setRes] = useState([]), [rh, setRh] = useState([])
  const [notes, setNotes] = useState([]), [name, setName] = useState(''), [msg, setMsg] = useState('')
  const load = async () => {
    setTk((await myTokens()).data ?? [])
    setHist((await sb.from('tokens').select('label,status,created_at,establishments(name)').eq('user_id', user.id).not('status', 'in', '(waiting,serving)').order('created_at', { ascending: false }).limit(10)).data ?? [])
    const r = (await sb.from('parking_reservations').select('*, parking_slots(label), parking_facilities(name)').eq('user_id', user.id).order('created_at', { ascending: false }).limit(20)).data ?? []
    setRes(r.filter(x => x.status === 'active')); setRh(r.filter(x => x.status !== 'active'))
    setNotes((await sb.from('notifications').select('*').order('created_at', { ascending: false }).limit(8)).data ?? [])
  }
  useEffect(() => {
    load(); sb.from('profiles').select('display_name').eq('id', user.id).single().then(({ data }) => setName(data?.display_name ?? ''))
    const ch = sb.channel('dash-' + user.id)
    ;['tokens', 'parking_reservations', 'notifications'].forEach(t => ch.on('postgres_changes', { event: '*', schema: 'public', table: t }, load))
    ch.subscribe(); return () => sb.removeChannel(ch)
  }, [user.id])
  const save = async () => { const { error } = await sb.from('profiles').update({ display_name: name }).eq('id', user.id); setMsg(error ? error.message : 'Saved.') }
  const t = (d) => new Date(d).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })

  return (<section id="dashboard" className="border-b-2 border-ink py-16"><div className="max-w-6xl mx-auto px-5">
    <h2 className="h text-6xl md:text-8xl border-b-2 border-ink pb-3 mb-6">Your dashboard.</h2>
    <div className="grid md:grid-cols-2 gap-4">
      <div className="card"><h3 className="h text-2xl mb-2">Active tokens</h3>{tk.map(x => <p key={x.id} className="my-2"><b>{x.label}</b> · {x.establishment}<br /><span className="text-sm opacity-70">{x.ahead} ahead · about {x.est_wait_minutes} min · {x.status === 'serving' ? 'YOUR TURN' : 'waiting'}</span> <button className="btn btn-alt !py-0.5 ml-2" onClick={() => cancelToken(x.id)}>CANCEL</button></p>)}{!tk.length && <p className="opacity-70">None.</p>}</div>
      <div className="card"><h3 className="h text-2xl mb-2">Parking reservations</h3>{res.map(r => <p key={r.id} className="my-2">{r.parking_facilities?.name} · slot {r.parking_slots?.label} · {r.vehicle_type}<br /><span className="text-sm opacity-70">holds until {t(r.expires_at)}</span> <button className="btn btn-alt !py-0.5 ml-2" onClick={() => releaseReservation(r.id)}>RELEASE</button></p>)}{!res.length && <p className="opacity-70">None.</p>}</div>
      <div className="card"><h3 className="h text-2xl mb-2">Notifications</h3>{notes.map(n => <p key={n.id} className="my-1 text-sm"><span className="opacity-60">{t(n.created_at)}</span> {n.message}</p>)}{!notes.length && <p className="opacity-70">Nothing yet.</p>}</div>
      <div className="card"><h3 className="h text-2xl mb-2">Booking history</h3>{hist.map((x, i) => <p key={i} className="my-1 text-sm">{x.label} · {x.establishments?.name} · {x.status} · {t(x.created_at)}</p>)}
        {rh.map(r => <p key={r.id} className="my-1 text-sm">Parking {r.parking_facilities?.name} slot {r.parking_slots?.label} · {r.status}</p>)}{!hist.length && !rh.length && <p className="opacity-70">No past bookings.</p>}</div>
      <div className="card"><h3 className="h text-2xl mb-2">Profile settings</h3><label className="lbl">Display name<input className="inp" value={name} onChange={e => setName(e.target.value)} /></label>
        <p className="text-sm my-2 opacity-70">{user.email}</p><button className="btn" onClick={save}>SAVE</button> {msg && <span role="status" className="font-bold ml-2">{msg}</span>}</div>
    </div></div></section>)
}
