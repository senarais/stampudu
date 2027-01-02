"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonClass } from "@/components/ui/button";

/**
 * The "Open app" button in the header. Inside the app, the phone screen already holds the notification bell, so the
 * button only shows on wide screens (on phones, the app pages already have a back link).
 */
export function OpenAppLink() {
  const inApp = usePathname()?.startsWith("/app");
  return (
    <Link href="/app" className={buttonClass("primary", "sm", inApp ? "hidden whitespace-nowrap sm:inline-flex" : "whitespace-nowrap")}>
      Open app
    </Link>
  );
}
