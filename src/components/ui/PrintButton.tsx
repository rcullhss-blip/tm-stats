'use client'

export default function PrintButton({ label = 'Print or save as PDF' }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="no-print px-4 rounded-lg text-sm font-medium"
      style={{ backgroundColor: '#1A1D27', color: '#F0F0F0', border: '1px solid #2E3247', minHeight: '44px' }}
    >
      {label}
    </button>
  )
}
