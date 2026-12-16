'use client'

// Opens the browser's print box, where the coach can print or save as a PDF.
export default function PrintButton({ label = 'Print or save as PDF' }: { label?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="w-full rounded-xl text-sm font-semibold"
      style={{ backgroundColor: '#CC2222', color: '#F0F0F0', minHeight: '52px' }}
    >
      {label}
    </button>
  )
}
