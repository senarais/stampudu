import { cn } from "@/lib/utils";

/** The Stampudu mark: a small stamp with a round postmark. Our own drawing. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <rect x="3" y="3" width="20" height="20" rx="1" fill="var(--blue)" />
        <g fill="var(--paper)">
          {[5, 9, 13, 17, 21].map((p) => (
            <g key={p}>
              <circle cx={p} cy="3" r="1.4" />
              <circle cx={p} cy="23" r="1.4" />
              <circle cx="3" cy={p} r="1.4" />
              <circle cx="23" cy={p} r="1.4" />
            </g>
          ))}
        </g>
        <circle cx="13" cy="13" r="5.2" fill="none" stroke="white" strokeWidth="1.6" />
        <path d="M10.6 13.2l1.7 1.7 3.2-3.4" fill="none" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span className="font-wide text-[19px] font-extrabold tracking-tight">Stampudu</span>
    </span>
  );
}
