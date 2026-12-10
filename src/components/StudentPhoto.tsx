import { useCallback, useState, type ReactNode } from "react";
import { PhotoViewer } from "@/components/PhotoViewer";
import { trackAppEvent } from "@/contexts/AuthContext";
import { photoThumb } from "@/lib/photoUrl";
import { cn } from "@/lib/utils";

export interface PhotoPerson {
  /** Their student id when the list has it (the admin site counts photo views by it). */
  id?: string | null;
  name: string;
  rollNumber?: string | null;
  pictureUrl?: string | null;
}

/**
 * One full-screen photo viewer for a page's student list. Render `viewer` once, outside the rows, and call
 * `openPhoto` from them, so the photo stays up even if its row goes away.
 */
export function useStudentPhoto(source: string) {
  // The person is kept after closing, so the photo stays up while the viewer fades out
  const [person, setPerson] = useState<PhotoPerson | null>(null);
  const [open, setOpen] = useState(false);

  const openPhoto = useCallback(
    (p: PhotoPerson) => {
      (document.activeElement as HTMLElement | null)?.blur?.(); // puts the keyboard away
      setPerson(p);
      setOpen(true);
      trackAppEvent("profile_photo_view", { studentId: p.id ?? undefined, rollNumber: p.rollNumber, studentName: p.name, source }).catch(console.error);
    },
    [source],
  );

  const viewer = <PhotoViewer open={open} onOpenChange={setOpen} src={person?.pictureUrl} name={person?.name} subtitle={person?.rollNumber} />;
  return { openPhoto, viewer };
}

/** "Parva Deven Raval" → "PR" on a round chip. */
export function InitialsAvatar({ name, className }: { name: string; className?: string }) {
  const parts = name.trim().split(/\s+/);
  const text = ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
  return <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/[0.07] text-[12px] font-semibold text-white/75", className)}>{text || "?"}</span>;
}

/**
 * A student's photo in a list, opening full screen on tap. With no photo (or one that won't load) it shows
 * `fallback` (their initials by default) and isn't tappable. It is a button: keep it out of other buttons.
 */
export function StudentAvatar({ person, onOpen, className, fallback }: { person: PhotoPerson; onOpen: (p: PhotoPerson) => void; className?: string; fallback?: ReactNode }) {
  const [broken, setBroken] = useState<string | null>(null);
  const src = person.pictureUrl;
  if (!src || broken === src) return <>{fallback ?? <InitialsAvatar name={person.name} className={className} />}</>;
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onOpen(person)}
      aria-label={`View ${person.name}'s photo`}
      className={cn("relative z-10 h-9 w-9 shrink-0 touch-manipulation rounded-full bg-white/[0.07] transition-transform after:absolute after:-inset-1 active:scale-95", className)}
    >
      <img src={photoThumb(src)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setBroken(src)} className="h-full w-full rounded-full object-cover" />
    </button>
  );
}
