import { useEffect, useState, type CSSProperties } from "react";
import { Github, Loader2 } from "lucide-react";
import { API_CONFIG } from "@/lib/api";

const REPOS = ["paramsavjani/Attendance_IO_Frontend", "paramsavjani/Attendance_IO_Backend"];
// v3: the list now comes from our backend, with photos it caches (v2 lists pointed at GitHub's photo URLs)
const CACHE_KEY = "github_contributors_v3";
/** The backend refreshes from GitHub every 30 minutes; a phone reuses its copy for an hour. */
const CACHE_MS = 60 * 60 * 1000;

/** Claude's GitHub accounts: AI tooling, not people, so never listed as contributors. */
const HIDDEN_LOGINS = new Set(["claude", "claude[bot]", "claude-code", "claude-code[bot]", "claude-ai", "anthropic-claude"]);

export function isHiddenContributor(login: string): boolean {
  const name = login.toLowerCase();
  return HIDDEN_LOGINS.has(name) || name.startsWith("claude-") || name.includes("anthropic");
}

export interface CodeContributor {
  login: string;
  /** Our backend's cached copy of the photo. */
  avatarUrl: string;
  /** GitHub's own photo URL, used only if ours fails to load. */
  fallbackAvatarUrl: string;
  profileUrl: string;
  contributions: number;
}

interface BackendContributor {
  login: string;
  avatarPath: string;
  githubAvatarUrl: string;
  profileUrl: string;
  contributions: number;
}

interface GitHubContributor {
  login: string;
  avatar_url: string;
  html_url: string;
  type: string;
  contributions: number;
}

function readCache(): CodeContributor[] | null {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    return cached && Date.now() - cached.at < CACHE_MS && cached.people?.length > 0
      ? (cached.people as CodeContributor[]).filter((p) => !isHiddenContributor(p.login))
      : null;
  } catch {
    return null;
  }
}

/**
 * The list from our backend, which fetches it from GitHub and caches it with the photos: phones on one campus Wi-Fi
 * share GitHub's 60-calls-an-hour limit, so asking GitHub from every phone left the list and photos blank.
 */
async function fetchFromBackend(signal: AbortSignal): Promise<CodeContributor[]> {
  const res = await fetch(`${API_CONFIG.BASE_URL}/api/contributors/github`, { signal });
  if (!res.ok) throw new Error(`contributors ${res.status}`);
  const list = (await res.json()) as BackendContributor[];
  return list
    .filter((c) => !isHiddenContributor(c.login))
    .map((c) => ({
      login: c.login,
      avatarUrl: `${API_CONFIG.BASE_URL}${c.avatarPath}`,
      fallbackAvatarUrl: c.githubAvatarUrl,
      profileUrl: c.profileUrl,
      contributions: c.contributions,
    }));
}

/** Straight from GitHub, only if our backend can't be reached: everyone with commits in either repo, by login. */
async function fetchFromGitHub(signal: AbortSignal): Promise<CodeContributor[]> {
  const lists = await Promise.all(
    REPOS.map(async (repo) => {
      const res = await fetch(`https://api.github.com/repos/${repo}/contributors?per_page=100`, { signal });
      if (!res.ok) throw new Error(`github ${res.status}`);
      return (await res.json()) as GitHubContributor[];
    })
  );
  const byLogin = new Map<string, CodeContributor>();
  for (const c of lists.flat()) {
    if (c.type !== "User") continue; // dependabot and other bots
    if (isHiddenContributor(c.login)) continue;
    const seen = byLogin.get(c.login);
    if (seen) seen.contributions += c.contributions;
    else {
      const photo = `${c.avatar_url}${c.avatar_url.includes("?") ? "&" : "?"}s=160`;
      byLogin.set(c.login, { login: c.login, avatarUrl: photo, fallbackAvatarUrl: photo, profileUrl: c.html_url, contributions: c.contributions });
    }
  }
  return [...byLogin.values()].sort((a, b) => b.contributions - a.contributions);
}

async function fetchContributors(signal: AbortSignal): Promise<CodeContributor[]> {
  try {
    return await fetchFromBackend(signal);
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    return fetchFromGitHub(signal);
  }
}

/** A contributor's photo: our cached copy, then GitHub's if ours fails. */
export function ContributorAvatar({ person, className, style }: { person: CodeContributor; className?: string; style?: CSSProperties }) {
  return (
    <img
      src={person.avatarUrl}
      onError={(e) => {
        const img = e.currentTarget;
        if (person.fallbackAvatarUrl && img.src !== person.fallbackAvatarUrl) img.src = person.fallbackAvatarUrl;
      }}
      alt=""
      loading="lazy"
      style={style}
      className={className}
    />
  );
}

export const REPO_URL = `https://github.com/${REPOS[0]}`;

/** The contributor list: null while loading, empty when neither our backend nor GitHub could be reached. */
export function useGitHubContributors(): CodeContributor[] | null {
  const [people, setPeople] = useState<CodeContributor[] | null>(readCache);

  useEffect(() => {
    if (people) return;
    const controller = new AbortController();
    fetchContributors(controller.signal)
      .then((list) => {
        setPeople(list);
        if (list.length === 0) return; // never keep an empty list: try again next time
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), people: list }));
        } catch {
          // storage full or blocked: the list just loads again next time
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setPeople([]);
      });
    return () => controller.abort();
  }, [people]);

  return people;
}

/** Overlapping round photos of the first few contributors. */
export function ContributorFaces({ people, size = 28 }: { people: CodeContributor[]; size?: number }) {
  return (
    <span className="flex -space-x-2">
      {people.slice(0, 4).map((p) => (
        <ContributorAvatar
          key={p.login}
          person={p}
          style={{ width: size, height: size }}
          className="rounded-full border-2 border-background bg-muted object-cover"
        />
      ))}
    </span>
  );
}

/** Code contributors from GitHub; each one opens their GitHub profile. */
export function GitHubContributors() {
  const people = useGitHubContributors();

  if (people === null) {
    return (
      <div className="flex items-center justify-center py-2.5">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (people.length === 0) return null;

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5">
      <div className="mb-3.5 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold leading-tight text-foreground">Code contributors</p>
          <p className="text-[11px] text-muted-foreground">
            {people.length} {people.length === 1 ? "person" : "people"} · tap to open GitHub
          </p>
        </div>
        <a
          href={REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="flex shrink-0 items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-muted-foreground active:bg-white/[0.08]"
        >
          <Github className="h-3 w-3" /> Repo
        </a>
      </div>
      <div className="space-y-1">
        {people.map((p) => (
          <a
            key={p.login}
            href={p.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-xl px-1.5 py-1.5 transition-colors active:bg-white/[0.06] hover:bg-white/[0.04] touch-manipulation"
          >
            <ContributorAvatar person={p} className="h-9 w-9 shrink-0 rounded-full bg-muted object-cover" />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">@{p.login}</span>
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
              {p.contributions} {p.contributions === 1 ? "commit" : "commits"}
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
