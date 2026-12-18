import { TO_SEE_OPTIONS, UNKNOWN } from '../config'
import type { CarDetails } from '../lib/db'

const vehicleTypes: readonly string[] = ['Car', 'HGV', 'Motorbike', 'Quad', 'Tractor', 'Van']

/** Company, destination, and vehicle details. */
export function DetailsFields({ value, onChange }: { value: CarDetails; onChange: (v: CarDetails) => void }) {
  const set = (k: keyof CarDetails) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value })
  const quick = (TO_SEE_OPTIONS as readonly string[]).includes(value.toSee)

  return (
    <>
      <label className="field">
        <span>Company</span>
        <input value={value.company} onChange={set('company')} autoCapitalize="words" autoComplete="off" placeholder={UNKNOWN} />
      </label>
      <div className="field">
        <span>To see</span>
        <div className="chips">
          {TO_SEE_OPTIONS.map((o) => (
            <button type="button" key={o} className={value.toSee === o ? 'chip on' : 'chip'} onClick={() => onChange({ ...value, toSee: o })}>
              {o}
            </button>
          ))}
        </div>
        <input
          value={quick ? '' : value.toSee}
          onChange={set('toSee')}
          autoCapitalize="words"
          autoComplete="off"
          placeholder="Someone else…"
          aria-label="To see, someone else"
        />
      </div>
      <VehicleFields value={value} onChange={onChange} />
      <p className="hint">Leave a box empty if you don't know it yet — it prints as {UNKNOWN}.</p>
    </>
  )
}

type VehicleDetails = Pick<CarDetails, 'vehicleType' | 'vehicleMake'>

export function VehicleFields<T extends VehicleDetails>({ value, onChange }: { value: T; onChange: (value: T) => void }) {
  return (
    <>
      <label className="field">
        <span>Vehicle type</span>
        <select value={value.vehicleType ?? ''} onChange={(e) => onChange({ ...value, vehicleType: e.target.value })}>
          <option value="">Unknown</option>
          {vehicleTypes.map((type) => (
            <option key={type}>{type}</option>
          ))}
          {value.vehicleType && !vehicleTypes.includes(value.vehicleType) && (
            <option>{value.vehicleType}</option>
          )}
        </select>
      </label>
      <label className="field">
        <span>DVLA make</span>
        <input value={value.vehicleMake ?? ''} onChange={(e) => onChange({ ...value, vehicleMake: e.target.value })} autoCapitalize="words" />
      </label>
    </>
  )
}
