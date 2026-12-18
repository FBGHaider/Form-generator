import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { DEFAULT_VEHICLE_TYPE } from '../config'
import { db, type CarDetails } from '../lib/db'
import { dayKey, orUnknown, printTime, timeNow } from '../lib/format'
import { deleteVisit, endOfDayFor, signOut, undoSignOut, updateVisit } from '../lib/records'
import { DetailsFields } from './DetailsFields'
import { Sheet } from './Sheet'
import { errorText, useToast } from './Toast'

/** One row of the day: sign it out, correct it, or remove it. */
/** `onDone` is called after something was changed (signed out, edited, removed). */
export function VisitSheet({ id, onClose, onDone }: { id: number; onClose: () => void; onDone?: () => void }) {
  const notify = useToast()
  const visit = useLiveQuery(() => db.visits.get(id), [id])
  const savedCar = useLiveQuery(() => visit ? db.cars.get(visit.reg) : undefined, [visit?.reg])
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<(CarDetails & { timeIn: string; timeOut: string }) | null>(null)

  if (!visit) return <Sheet title="Vehicle" onClose={onClose}><p className="hint">Loading…</p></Sheet>

  const run = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn()
      notify(done)
      onDone?.()
      onClose()
    } catch (e) {
      notify(errorText(e), 'error')
    }
  }

  const startEdit = () => {
    setDraft({
      company: visit.company, toSee: visit.toSee,
      vehicleType: visit.vehicleType?.trim() || savedCar?.vehicleType?.trim() || (onSite ? DEFAULT_VEHICLE_TYPE : ''),
      vehicleMake: visit.vehicleMake?.trim() || savedCar?.vehicleMake?.trim(),
      timeIn: visit.timeIn, timeOut: visit.timeOut,
    })
    setEditing(true)
  }

  if (editing && draft) {
    return (
      <Sheet title={`Edit ${visit.reg}`} onClose={onClose}>
        <form onSubmit={(e) => { e.preventDefault(); void run(() => updateVisit(id, draft), 'Saved') }}>
          <DetailsFields value={draft} onChange={(d) => setDraft({ ...draft, ...d })} />
          <div className="row2">
            <label className="field">
              <span>Time in</span>
              <input type="time" value={draft.timeIn} onChange={(e) => setDraft({ ...draft, timeIn: e.target.value })} required />
            </label>
            <label className="field">
              <span>Time out</span>
              <input type="time" value={draft.timeOut} onChange={(e) => setDraft({ ...draft, timeOut: e.target.value })} />
            </label>
          </div>
          <p className="hint">Changes to company, destination, and vehicle details are saved to the master list too.</p>
          <button type="submit" className="btn primary block">Save changes</button>
          <button
            type="button"
            className="btn danger block"
            onClick={() => confirm(`Remove ${visit.reg} from this day's sheet?`) && void run(() => deleteVisit(id), `${visit.reg} removed`)}
          >
            Remove from sheet
          </button>
        </form>
      </Sheet>
    )
  }

  const onSite = visit.timeOut === ''
  const isPast = visit.day < dayKey()
  return (
    <Sheet title={visit.reg} onClose={onClose}>
      <div className="known">
        <div className="plate big">{visit.reg}</div>
        <div className="known-company">{orUnknown(visit.company)}</div>
        <div className="known-meta">To see {orUnknown(visit.toSee)}</div>
        {(visit.vehicleType || visit.vehicleMake) && (
          <div className="known-meta">{[visit.vehicleType, visit.vehicleMake].filter(Boolean).join(' · ')}</div>
        )}
        <div className="known-meta">
          In {printTime(visit.timeIn)}{onSite ? ' · on site now' : ` · out ${printTime(visit.timeOut)}`}
        </div>
      </div>
      {onSite && (
        <button type="button" className="btn primary block huge" onClick={() => {
          // On an earlier day "now" means nothing: close it at that day's end, like the rest of it.
          const end = endOfDayFor(visit.day)
          const t = isPast ? (visit.timeIn > end ? visit.timeIn : end) : timeNow()
          void run(() => signOut(id, t), `${visit.reg} signed out at ${printTime(t)}`)
        }}>
          {isPast ? `Sign out at ${endOfDayFor(visit.day)}` : 'Time out now'}
        </button>
      )}
      {!onSite && !isPast && (
        <button type="button" className="btn primary block huge" onClick={() =>
          void run(() => undoSignOut(id), `${visit.reg} is back on site`)}>
          Undo sign out — back on site
        </button>
      )}
      <button type="button" className="btn block" onClick={startEdit}>
        {onSite && (!visit.vehicleType?.trim() || !visit.vehicleMake?.trim()) ? 'Add vehicle details' : 'Edit / change times'}
      </button>
    </Sheet>
  )
}
