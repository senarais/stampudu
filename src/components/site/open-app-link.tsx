"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonClass } from "@/components/ui/button";

/**
 * Tombol "Buka aplikasi" di kepala halaman. Di dalam aplikasi, layar HP sudah dipakai lonceng notifikasi, jadi tombolnya
 * hanya tampil di layar lebar (di HP, halaman aplikasi sudah punya tautan kembali).
 */
export function OpenAppLink() {
  const inApp = usePathname()?.startsWith("/app");
  return (
    <Link href="/app" className={buttonClass("primary", "sm", inApp ? "hidden whitespace-nowrap sm:inline-flex" : "whitespace-nowrap")}>
      Buka aplikasi
    </Link>
  );
}
