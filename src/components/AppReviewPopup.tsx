import { useEffect, useRef, useState } from "react";
import { Send, Star } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { trackAppEvent } from "@/contexts/AuthContext";
import { API_CONFIG, authenticatedFetch } from "@/lib/api";
import { useCloseOnBack } from "@/lib/backOverlay";
import { APP_REVIEW_TITLE } from "@/lib/feedback";
import { cn } from "@/lib/utils";

const MAX = 500;
const STARS = [1, 2, 3, 4, 5];
const STAR_WORDS = ["", "Bad", "Not great", "Okay", "Good", "Love it"];

/**
 * Overall review of the app: a few written words (required) plus optional stars. Sent as ordinary feedback (the
 * stars go in the title), so it lands on the admin's Feedback page and the reply reaches them in Your feedback.
 * Opened by ServerPopup for a popup whose primary action is "app_review".
 *
 * Without a `dismissLabel` the review is required: nothing closes it except sending. A "Later" button appears only
 * from the third time it's shown (`canPostpone`) or if sending fails, so nobody is locked out of the app; it asks
 * again on the next open.
 */
export function AppReviewPopup({
  open,
  title,
  subtitle,
  sendLabel,
  dismissLabel,
  canPostpone,
  onClose,
  onLater,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  sendLabel: string;
  /** Null makes the review required. */
  dismissLabel: string | null;
  /** Offers "Later" on a required review. */
  canPostpone: boolean;
  /** Called once it's sent or dismissed. */
  onClose: () => void;
  /** Called when they put off a required review; it should be asked again. */
  onLater: () => void;
}) {
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const tracked = useRef(false);
  const closeLabel = dismissLabel ?? (failed || canPostpone ? "Later" : null);
  const dismiss = () => {
    if (sending || !closeLabel) return;
    if (dismissLabel) onClose();
    else onLater();
  };
  useCloseOnBack(open, dismiss);

  useEffect(() => {
    if (!open || tracked.current) return;
    tracked.current = true;
    trackAppEvent("app_review_shown", {}).catch(() => undefined);
  }, [open]);

  const body = text.trim();
  const ready = body.length > 0;

  async function send() {
    if (!ready || sending) return;
    setSending(true);
    try {
      const response = await authenticatedFetch(API_CONFIG.ENDPOINTS.SUBMIT_FEEDBACK, {
        method: "POST",
        signal: AbortSignal.timeout?.(20000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "feedback",
          title: stars > 0 ? `${APP_REVIEW_TITLE}: ${stars}/5` : APP_REVIEW_TITLE,
          description: body,
        }),
      });
      if (!response.ok) throw new Error("not sent");
      toast.success("Thank you! Your review is sent.");
      onClose();
    } catch {
      setFailed(true);
      toast.error("Couldn't send it. Check your internet and try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && dismiss()}>
      <DialogContent
        className="glass-float max-h-[92svh] max-w-[92vw] gap-0 overflow-y-auto rounded-[28px] border p-0 sm:max-w-sm [&>button]:hidden"
        // Keep the keyboard down until they tap the box, and don't lose what they typed to a stray tap outside.
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <div className="px-5 pt-6 text-center">
          <DialogTitle className="text-[19px] font-semibold tracking-tight">{title}</DialogTitle>
          <DialogDescription className={subtitle ? "mx-auto mt-1.5 max-w-[32ch] text-[13px] leading-relaxed text-muted-foreground" : "sr-only"}>
            {subtitle ?? title}
          </DialogDescription>
        </div>

        <div role="radiogroup" aria-label="Stars" className="flex justify-center gap-1 px-5 pt-4">
          {STARS.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={stars === n}
              aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
              disabled={sending}
              onClick={() => setStars(stars === n ? 0 : n)}
              className="flex h-12 w-12 items-center justify-center transition-transform active:scale-90"
            >
              <Star className={cn("h-8 w-8 transition-colors", n <= stars ? "fill-amber-400 text-amber-400" : "text-white/25")} strokeWidth={1.6} />
            </button>
          ))}
        </div>
        <p className="h-5 text-center text-[12px] text-white/50" aria-live="polite">
          {STAR_WORDS[stars]}
        </p>

        <div className="px-5 pt-2">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MAX}
            rows={3}
            disabled={sending}
            required
            aria-label="Your review or suggestion"
            placeholder="What do you like? What should be better? Any new feature you want?"
            className="glass-input resize-none rounded-2xl text-[16px] leading-relaxed placeholder:text-[14px] placeholder:text-white/30"
          />
          {stars > 0 && !ready && (
            <p className="mt-1.5 text-center text-[12px] text-white/60" role="status">
              Write a few words to send your review.
            </p>
          )}
          {text.length > 400 && <p className="mt-1.5 text-right text-[11px] tabular-nums text-white/40">{text.length}/{MAX}</p>}
        </div>

        <div className="flex gap-2 px-5 pb-5 pt-4">
          {closeLabel && (
            <button
              type="button"
              onClick={dismiss}
              disabled={sending}
              className="min-h-[46px] flex-1 rounded-2xl text-[13.5px] text-white/55 active:bg-white/[0.05] disabled:opacity-50"
            >
              {closeLabel}
            </button>
          )}
          <button
            type="button"
            onClick={send}
            disabled={sending || !ready}
            className="glass-btn is-primary flex min-h-[46px] flex-[1.4] items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold text-primary-foreground active:scale-[0.99] disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
            {sending ? "Sending…" : sendLabel}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
