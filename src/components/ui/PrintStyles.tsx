// Print rules shared by the game plan and the report: white paper, dark ink,
// no app chrome. Screen colours are inline styles, so print needs !important.
const CSS = `
.print-only { display: none; }
@media print {
  @page { size: A4 portrait; margin: 10mm; }
  html, body { background: #fff !important; }
  header, nav, .no-print { display: none !important; }
  .min-h-screen { background: #fff !important; min-height: 0 !important; }
  main { padding: 0 !important; }
  .print-only { display: block !important; }
  .print-sheet, .print-sheet * {
    color: #111 !important;
    background: transparent !important;
    border-color: #bbb !important;
    box-shadow: none !important;
  }
  .print-sheet .print-muted { color: #555 !important; }
  .print-sheet .avoid-break { break-inside: avoid; }
  .print-sheet { max-width: none !important; padding: 0 !important; }
  .print-sheet table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
  .print-sheet th, .print-sheet td { border-bottom: 1px solid #bbb; padding: 3px 4px; text-align: left; vertical-align: top; }
  .print-sheet th { font-weight: 600; }
}
`

export default function PrintStyles() {
  return <style dangerouslySetInnerHTML={{ __html: CSS }} />
}
