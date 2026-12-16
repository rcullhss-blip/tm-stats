import { SkelBar, SkelCard, SkelPage } from '@/components/ui/Skeleton'

export default function GamePlanLoading() {
  return (
    <SkelPage>
      <SkelBar w={200} h={28} className="mb-4" />
      <div className="flex gap-2 mb-6">
        {[0, 1].map((i) => (
          <SkelBar key={i} w={120} h={44} />
        ))}
      </div>
      {[0, 1, 2, 3].map((i) => (
        <SkelCard key={i}>
          <SkelBar w={140} h={14} className="mb-4" />
          <SkelBar w="100%" h={40} className="mb-3" />
          <SkelBar w="70%" h={14} />
        </SkelCard>
      ))}
    </SkelPage>
  )
}
