import { useEffect, useState } from 'react'
import type { prepareVehicleLog } from '../lib/vehicleLog'
import { Sheet } from './Sheet'
import { errorText } from './Toast'

type PreparedLog = Awaited<ReturnType<typeof prepareVehicleLog>> & { url: string }

export function VehicleLogSheet({ days, onClose }: { days: string[]; onClose: () => void }) {
  const [log, setLog] = useState<PreparedLog | null>(null)
  const [error, setError] = useState('')
  const [sharing, setSharing] = useState(false)

  useEffect(() => {
    let cancelled = false
    let url: string | undefined

    void import('../lib/vehicleLog')
      .then(({ prepareVehicleLog }) => prepareVehicleLog(days))
      .then((prepared) => {
        if (cancelled) return
        url = URL.createObjectURL(prepared.file)
        setLog({ ...prepared, url })
      })
      .catch((e: unknown) => { if (!cancelled) setError(errorText(e)) })

    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [days])

  const shareWorkbook = async () => {
    if (!log || sharing) return
    setError('')
    setSharing(true)
    try {
      // The workbook is ready before this tap. iOS requires an active gesture
      // when opening the native share sheet with files.
      await navigator.share({ files: [log.file] })
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) {
        setError('Sharing could not open. Tap Download Excel, then share the workbook from Files.')
      }
    } finally {
      setSharing(false)
    }
  }

  const canShare = log && typeof navigator.share === 'function' && navigator.canShare?.({ files: [log.file] })

  return (
    <Sheet title="Export Excel log" onClose={onClose}>
      {!log && !error && <p role="status">Preparing your Excel workbook…</p>}
      {log && (
        <>
          <p>{log.visitCount} {log.visitCount === 1 ? 'visit' : 'visits'} from {days.length} {days.length === 1 ? 'day' : 'days'} in one Excel workbook.</p>
          <p className="hint">{log.file.name}</p>
          <div className="button-row">
            {canShare && <button className="btn primary" type="button" onClick={shareWorkbook} disabled={sharing}>Share Excel</button>}
            <a className={canShare ? 'btn download-link' : 'btn primary download-link'} href={log.url} download={log.file.name}>Download Excel</a>
          </div>
        </>
      )}
      {error && <p className="notice warn" role="alert">{error}</p>}
    </Sheet>
  )
}
