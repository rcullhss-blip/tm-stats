import { SkelBar, SkelCard, SkelPage } from '@/components/ui/Skeleton'

export default function ReportLoading() {
  return (
    <SkelPage>
      <SkelBar w={140} h={28} className="mb-4" />
      <div className="flex gap-2 mb-6">
        {[0, 1, 2, 3].map((i) => (
          <SkelBar key={i} w={76} h={44} />
        ))}
      </div>
      <SkelCard>
        <SkelBar w={140} h={14} className="mb-4" />
        <SkelBar w="100%" h={220} className="mb-3" />
        <SkelBar w="80%" h={14} />
      </SkelCard>
      <SkelCard>
        <SkelBar w={160} h={14} className="mb-4" />
        {[0, 1, 2, 3].map((i) => (
          <SkelBar key={i} w="100%" h={18} className="mb-3" />
        ))}
      </SkelCard>
    </SkelPage>
  )
}
