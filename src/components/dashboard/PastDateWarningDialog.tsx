import { format } from "date-fns";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface PastDateWarningDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate: Date;
  onCancel: () => void;
  onConfirm: () => void;
}

export function PastDateWarningDialog({
  open,
  onOpenChange,
  selectedDate,
  onCancel,
  onConfirm,
}: PastDateWarningDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="glass-float max-w-[90vw] md:max-w-md rounded-xl">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-base">Update Past Attendance?</AlertDialogTitle>
          <AlertDialogDescription className="text-sm">
            You are about to update attendance for {format(selectedDate, "MMM d, yyyy")}.
            This will modify historical records.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel onClick={onCancel} className="glass-btn h-9 text-sm">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} className="glass-btn is-primary h-9 text-sm">
            Yes, Update
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
