/** Catatan tiap putaran penjadwal, supaya halaman bisa menunjukkan kapan penerusan otomatis terakhir jalan. */
export type ReleaseRun = {
  ran_at: string;
  checked: number;
  released: number;
  tx_hash: string | null;
  error: string | null;
};

export interface ReleaseRunStore {
  record(run: ReleaseRun): Promise<void>;
  latest(): Promise<ReleaseRun | null>;
}

export class MemoryReleaseRunStore implements ReleaseRunStore {
  runs: ReleaseRun[] = [];
  async record(run: ReleaseRun) {
    this.runs.unshift(run);
  }
  async latest() {
    return this.runs[0] ?? null;
  }
}

/** Tabel stampudu.release_runs, hanya lewat service role (tidak ada policy untuk publik). */
export class SupabaseReleaseRunStore implements ReleaseRunStore {
  constructor(
    private url: string,
    private serviceKey: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  private headers(write = false): Record<string, string> {
    return {
      apikey: this.serviceKey,
      Authorization: `Bearer ${this.serviceKey}`,
      [write ? "Content-Profile" : "Accept-Profile"]: "stampudu",
      "Content-Type": "application/json",
    };
  }

  async record(run: ReleaseRun) {
    const res = await this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/release_runs`, {
      method: "POST",
      headers: { ...this.headers(true), Prefer: "return=minimal" },
      body: JSON.stringify(run),
    });
    if (!res.ok) throw new Error(`Supabase menolak menyimpan catatan penjadwal (status ${res.status})`);
  }

  async latest() {
    const res = await this.fetchImpl(
      `${this.url.replace(/\/$/, "")}/rest/v1/release_runs?select=ran_at,checked,released,tx_hash,error&order=ran_at.desc&limit=1`,
      { headers: this.headers(), cache: "no-store", signal: AbortSignal.timeout(4000) },
    );
    if (!res.ok) throw new Error(`Supabase menolak membaca catatan penjadwal (status ${res.status})`);
    const rows = (await res.json()) as ReleaseRun[];
    return rows[0] ?? null;
  }
}
