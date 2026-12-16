import { gapWarnings, sortByCarry, wedgeRows, type BagClub } from '@/lib/yardage-book'

/** Read only yardage book, for the coach's view of a player. */
export default function YardageBookTable({ clubs, updatedAt }: { clubs: BagClub[]; updatedAt: string | null }) {
  const bag = sortByCarry(clubs.filter(c => c.carry !== null))
  const wedges = wedgeRows(clubs).filter(c => c.half !== null || c.threeQuarter !== null)
  const warnings = gapWarnings(clubs)
  const mono = { fontFamily: 'var(--font-dm-mono)', color: '#F0F0F0' } as const
  const cols = { gridTemplateColumns: 'minmax(0, 1fr) 48px 48px 48px' } as const

  return (
    <div className="p-4 rounded-xl" style={{ backgroundColor: '#1A1D27', border: '1px solid #2E3247' }}>
      <div className="flex items-baseline justify-between mb-2">
        <p className="text-xs font-semibold uppercase tracking-widest" style={{ color: '#CC2222' }}>Yardage book</p>
        {updatedAt && <p className="text-xs" style={{ color: '#4A4D60' }}>Updated {new Date(updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>}
      </div>

      <div className="grid gap-2 text-xs pb-1" style={{ gridTemplateColumns: 'minmax(0, 1fr) 48px 48px', color: '#9A9DB0' }}>
        <span>Club</span><span className="text-right">Carry</span><span className="text-right">Total</span>
      </div>
      {bag.map(c => (
        <div key={c.name} className="py-1.5" style={{ borderTop: '1px solid #22263A' }}>
          <div className="grid gap-2 text-sm" style={{ gridTemplateColumns: 'minmax(0, 1fr) 48px 48px' }}>
            <span className="truncate" style={{ color: '#F0F0F0' }}>{c.name}</span>
            <span className="text-right font-medium" style={mono}>{c.carry}</span>
            <span className="text-right" style={{ ...mono, color: '#9A9DB0' }}>{c.total ?? ''}</span>
          </div>
          {c.note && <p className="text-xs" style={{ color: '#9A9DB0' }}>{c.note}</p>}
        </div>
      ))}

      {wedges.length > 0 && (
        <>
          <div className="grid gap-2 text-xs pb-1 mt-4" style={{ ...cols, color: '#9A9DB0' }}>
            <span>Wedge</span><span className="text-right">Half</span><span className="text-right">3/4</span><span className="text-right">Full</span>
          </div>
          {wedges.map(c => (
            <div key={c.name} className="grid gap-2 text-sm py-1.5" style={{ ...cols, borderTop: '1px solid #22263A' }}>
              <span className="truncate" style={{ color: '#F0F0F0' }}>{c.name}</span>
              <span className="text-right" style={mono}>{c.half ?? ''}</span>
              <span className="text-right" style={mono}>{c.threeQuarter ?? ''}</span>
              <span className="text-right" style={mono}>{c.carry ?? ''}</span>
            </div>
          ))}
        </>
      )}

      {warnings.length > 0 && (
        <ul className="mt-4 space-y-1">
          {warnings.map(g => <li key={`${g.longer}|${g.shorter}`} className="text-xs" style={{ color: '#F59E0B' }}>{g.message}</li>)}
        </ul>
      )}
    </div>
  )
}
