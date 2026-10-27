"use client";

import { Clapperboard, Play } from "lucide-react";
import { useState } from "react";
import { Card, Empty, ErrorText, PageHeader, Segmented, Spinner } from "@/components/ui";
import { useApi } from "@/lib/api-client";
import { formatDay } from "@/lib/format";
import type { MovieItem } from "@/lib/types";

type Filter = "all" | MovieItem["kind"];

const KIND_LABEL: Record<MovieItem["kind"], string> = { film: "Kino", serial: "Serial", cartoon: "Multfilm" };

function Poster({ src }: { src: string | null }) {
  // Ba'zi saytlar rasmni boshqa saytga bermaydi — unda bo'sh joy.
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded-lg bg-line">
        <Clapperboard className="size-6 text-hint" strokeWidth={1.5} aria-hidden />
      </div>
    );
  }
  return (
    // Posterlar tashqi saytlardan keladi, optimizatsiya shart emas.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="h-28 w-20 shrink-0 rounded-lg bg-line object-cover"
    />
  );
}

function MovieCard({ movie }: { movie: MovieItem }) {
  return (
    <Card className="flex gap-3 p-3">
      <Poster src={movie.poster} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div>
          <p className="line-clamp-2 font-medium leading-snug">{movie.title}</p>
          <p className="text-sm text-hint">
            {[KIND_LABEL[movie.kind], movie.year, formatDay(movie.publishedAt)].filter(Boolean).join(" · ")}
          </p>
        </div>
        {movie.summary && <p className="line-clamp-2 text-sm text-hint">{movie.summary}</p>}
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {movie.sources.map((s) => (
            <a
              key={s.link}
              href={s.link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-8 items-center gap-1 rounded-full bg-accent px-3 text-sm font-medium text-accent-fg active:opacity-70"
            >
              <Play className="size-3.5" fill="currentColor" strokeWidth={0} aria-hidden />
              {s.source}
            </a>
          ))}
        </div>
      </div>
    </Card>
  );
}

export default function KinoPage() {
  const { data, error, loading } = useApi<{ movies: MovieItem[] }>("/api/movies");
  const [filter, setFilter] = useState<Filter>("all");
  const list = (data?.movies ?? []).filter((m) => filter === "all" || m.kind === filter);

  return (
    <div className="space-y-4">
      <PageHeader title="Tarjima kinolar" subtitle="asilmedia, uzmovi, uzfilms, kinoxit · yangilari tepada" />
      <Segmented
        options={[
          { value: "all", label: "Hammasi" },
          { value: "film", label: "Kino" },
          { value: "serial", label: "Serial" },
          { value: "cartoon", label: "Multfilm" },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <ErrorText>{error}</ErrorText>
      {loading && !data ? (
        <Spinner />
      ) : list.length ? (
        <div className="space-y-2">
          {list.map((m) => (
            <MovieCard key={m.key} movie={m} />
          ))}
        </div>
      ) : (
        !error && <Empty>Hali kino yoʻq. Saytlar 10 daqiqada bir tekshiriladi.</Empty>
      )}
    </div>
  );
}
