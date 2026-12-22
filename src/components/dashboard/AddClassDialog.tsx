import { format } from "date-fns";
import { Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Subject } from "@/types/attendance";

interface AddClassDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate: Date;
  enrolledSubjects: Subject[];
  extraClassesForDate: string[];
  onAddClass: (subjectId: string) => void;
}

export function AddClassDialog({
  open,
  onOpenChange,
  selectedDate,
  enrolledSubjects,
  extraClassesForDate,
  onAddClass,
}: AddClassDialogProps) {
  const availableSubjects = enrolledSubjects.filter(
    (subject) => !extraClassesForDate.includes(subject.id),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[90vw] md:max-w-md rounded-xl">
        <DialogHeader>
          <DialogTitle className="text-base">Add a Class</DialogTitle>
          <DialogDescription className="text-sm">
            Select a subject to add an extra class for {format(selectedDate, "MMM d, yyyy")}.
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto space-y-2 py-4">
          {enrolledSubjects.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              No subjects enrolled. Please enroll in subjects first.
            </p>
          ) : availableSubjects.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              All subjects already have extra classes added for this date.
            </p>
          ) : (
            availableSubjects.map((subject) => (
              <button
                key={subject.id}
                onClick={() => onAddClass(subject.id)}
                className="w-full flex items-center gap-3 px-4 py-3 rounded-lg bg-secondary/50 hover:bg-secondary border border-border transition-all text-left"
              >
                <div
                  className="w-3 h-3 rounded-full flex-shrink-0"
                  style={{ backgroundColor: `hsl(${subject.color})` }}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{subject.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{subject.code}</p>
                </div>
                <Plus className="w-4 h-4 text-muted-foreground flex-shrink-0" />
              </button>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
