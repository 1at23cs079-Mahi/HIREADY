import { Card } from "@/components/ui/card";

interface CaptionCardProps {
  caption: string;
}

const CaptionCard = ({ caption }: CaptionCardProps) => {
  if (!caption) return null;

  return (
    <Card className="mb-6 p-6 border-2 border-primary/20 bg-primary/5">
      <div className="flex items-start gap-3">
        <div className="w-2 h-2 rounded-full bg-primary mt-2 animate-pulse" />
        <p className="text-base text-foreground flex-1">{caption}</p>
      </div>
    </Card>
  );
};

export default CaptionCard;
