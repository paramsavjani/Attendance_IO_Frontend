import { Moon } from "lucide-react";
import type { SleepWarning } from "@/hooks/useSleepReminder";

interface SleepReminderBannerProps {
  warning: SleepWarning;
}

export function SleepReminderBanner({ warning }: SleepReminderBannerProps) {
  return (
    <div className="mb-2 overflow-hidden rounded-xl border border-violet-200/60 bg-gradient-to-br from-violet-50 to-indigo-50 dark:border-violet-500/20 dark:from-violet-950/40 dark:to-indigo-950/30 shadow-sm">
      <div className="flex gap-2 px-3 py-2">
        <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-violet-100 dark:bg-violet-900/50">
          <Moon className="h-5 w-5 text-violet-600 dark:text-violet-400" />
        </div>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-sm font-semibold leading-tight text-violet-900 dark:text-violet-100">
            Only {warning.hours > 0
              ? `${warning.hours}h${warning.minutes > 0 ? ` ${warning.minutes}m` : ""}`
              : `${warning.minutes}m`}{" "}
            until first lecture
          </p>
          <p className="text-xs leading-snug text-violet-700/90 dark:text-violet-300/90 line-clamp-2">
            Less than your usual sleep. Rest up.
          </p>
        </div>
      </div>
    </div>
  );
}
