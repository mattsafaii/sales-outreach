import { Badge } from "@/client/components/ui/badge";
import { STAGE_LABELS } from "@/client/lib/format";

export function StageBadge({ stage }: { stage: keyof typeof STAGE_LABELS }) {
  const variant =
    stage === "unsubscribed" || stage === "not_interested"
      ? "secondary"
      : stage === "interested" || stage === "replied"
        ? "success"
        : stage === "contacted"
          ? "info"
          : "outline";
  return <Badge variant={variant}>{STAGE_LABELS[stage]}</Badge>;
}
