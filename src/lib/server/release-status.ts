import { readConfig } from "@/lib/config";
import { missingServerKeys } from "@/lib/server/real-context";
import { SupabaseReleaseRunStore, type ReleaseRun, type ReleaseRunStore } from "@/lib/server/release-runs";

export function releaseRunStore(): ReleaseRunStore | null {
  const url = readConfig().supabaseUrl;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return url && key ? new SupabaseReleaseRunStore(url, key) : null;
}

/** Nama ENV yang masih kosong untuk penerusan otomatis. Hanya nama, isinya tidak pernah dikirim. */
export function missingReleaseKeys(env: NodeJS.ProcessEnv = process.env): string[] {
  const missing = missingServerKeys(env);
  if ((env.CRON_SECRET?.trim().length ?? 0) < 16) missing.push("CRON_SECRET");
  return missing;
}

export type ReleaseStatus = { ready: boolean; missing: string[]; last_run: ReleaseRun | null };

export async function releaseStatus(): Promise<ReleaseStatus> {
  const missing = missingReleaseKeys();
  let last: ReleaseRun | null = null;
  const store = releaseRunStore();
  if (store) {
    try {
      last = await store.latest();
    } catch {
      last = null;
    }
  }
  return { ready: missing.length === 0, missing, last_run: last };
}
