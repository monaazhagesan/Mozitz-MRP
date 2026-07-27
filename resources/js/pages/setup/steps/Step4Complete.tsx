import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  onNext: () => void;
}

const Step4Complete = ({ onNext }: Props) => {
  return (
    <div className="flex flex-col items-center text-center gap-4 py-6">
      <CheckCircle2 className="h-14 w-14 text-success" />
      <div>
        <h2 className="text-lg font-semibold">Setup Completed Successfully</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Your company information, locations, and fiscal settings are all in place.
        </p>
      </div>
      <Button onClick={onNext}>Continue</Button>
    </div>
  );
};

export default Step4Complete;
