import { useEffect, useState } from 'react'
import { Register, ParkingAdmin } from './AdminExtras'
import { sb, callNext, skipCurrent, issueWalkin, setPaused, setCounters, cancelToken } from './lib/lineless'

export default function Admin({ user }) {
  const [ests, setEsts] = useState([]), [id, setId] = useState(''), [toks, setToks] = useState([]), [msg, setMsg] = useState('')
  const e = ests.find(x => x.id === id)
  const loadE = async () => { const { data } = await sb.from('establishments').select('*').eq('owner_id', user.id); setEsts(data ?? []); if (!id && data?.[0]) setId(data[0].id) }
  const loadT = async () => { if (id) setToks((await sb.from('tokens').select('*').eq('establishment_id', id).in('status', ['waiting', 'serving']).order('seq')).data ?? []) }
  useEffect(() => { loadE() }, [])
  useEffect(() => {
    loadT(); if (!id) return
    const ch = sb.channel('admin-' + id).on('postgres_changes', { event: '*', schema: 'public', table: 'tokens', filter: `establishment_id=eq.${id}` }, () => { loadT(); loadE() }).subscribe()
    return () => sb.removeChannel(ch)
  }, [id])
  const run = async (p) => { const { error } = await p; setMsg(error?.message ?? ''); loadT(); loadE() }
  const waiting = toks.filter(t => t.status === 'waiting'), serving = toks.find(t => t.status === 'serving')
  const avgWait = e ? Math.ceil(waiting.length * e.avg_service_minutes / e.counters) : 0

  return (<section id="admin" className="border-b-2 border-ink py-16"><div className="max-w-6xl mx-auto px-5">
    <h2 className="h text-6xl md:text-8xl border-b-2 border-ink pb-3 mb-6">Admin console.</h2>
    {!e ? <p>No establishment owned by this account. Insert one (see seed.sql) or register it from the SQL editor.</p> : <>
      <label className="lbl max-w-sm">Establishment<select className="inp" value={id} onChange={ev => setId(ev.target.value)}>{ests.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      <div className="grid grid-cols-2 md:grid-cols-4 border-2 border-ink my-4 text-center">{[['NOW SERVING', serving?.label ?? '—'], ['WAITING', waiting.length], ['EST. WAIT', avgWait + ' MIN'], ['STATUS', e.queue_paused ? 'PAUSED' : 'RUNNING']].map(([k, v]) =>
        <div key={k} className="p-3 border-r-2 last:border-0 border-ink"><span className="block text-[11px] font-extrabold tracking-widest">{k}</span><b className="h text-4xl">{v}</b></div>)}</div>
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={() => run(callNext(id))}>CALL NEXT</button>
        <button className="btn btn-alt" onClick={() => run(skipCurrent(id))}>SKIP CURRENT</button>
        <button className="btn btn-alt" onClick={() => run(setPaused(id, !e.queue_paused))}>{e.queue_paused ? 'RESUME' : 'PAUSE'} QUEUE</button>
        <button className="btn btn-alt" onClick={() => run(issueWalkin(id, 'Walk-in'))}>+ WALK-IN TOKEN</button>
        <button className="btn btn-alt" onClick={() => run(setCounters(id, e.counters + 1))}>+ COUNTER ({e.counters})</button>
        <button className="btn btn-alt" disabled={e.counters < 2} onClick={() => run(setCounters(id, e.counters - 1))}>− COUNTER</button></div>
      {msg && <p role="alert" className="font-bold mt-2">{msg}</p>}
      <table className="w-full mt-5 text-sm"><tbody>{waiting.slice(0, 10).map(t => <tr key={t.id} className="border-b border-ink"><td className="py-2 font-bold">{t.label}</td><td>{t.guest_name ?? 'Customer'}</td><td className="text-right"><button className="btn btn-alt !py-0.5" onClick={() => run(cancelToken(t.id))}>CANCEL</button></td></tr>)}</tbody></table></>}
    <Register user={user} onDone={loadE} />
    <ParkingAdmin user={user} />
  </div></section>)
}
