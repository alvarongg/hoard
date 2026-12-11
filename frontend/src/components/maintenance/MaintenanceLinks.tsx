import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCanWrite } from "../../hooks/useCanWrite";
import { useMaintenanceLinks } from "../../hooks/useMaintenanceLinks";
import type { LinkKind, MaintenanceLink } from "../../types/maintenance";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { MutationError } from "../ui/MutationError";
import { Select } from "../ui/Select";
import { LinkAddForm } from "./LinkAddForm";
import { KIND_ICONS, kindOptions, linkLabel, providerLabel } from "./linkKinds";
import { YouTubeDialog } from "./YouTubeDialog";

interface MaintenanceLinksProps {
  scheduleId: string;
  links: MaintenanceLink[] | undefined;
}

/** "Links and manuals" of a task: open, play YouTube on demand, retag, delete, add. */
export function MaintenanceLinks({ scheduleId, links = [] }: MaintenanceLinksProps) {
  const { t } = useTranslation();
  const canWrite = useCanWrite();
  const { add, update, remove } = useMaintenanceLinks(scheduleId);
  const [playing, setPlaying] = useState<MaintenanceLink | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [filter, setFilter] = useState<LinkKind | "all">("all");
  const online = typeof navigator === "undefined" || navigator.onLine !== false;
  const shown = filter === "all" ? links : links.filter((l) => l.kind === filter);
  const kinds = [...new Set(links.map((l) => l.kind))];
  const filterOptions = [
    { value: "all", label: t("maintenance.links.all") },
    ...kindOptions(t).filter((o) => kinds.includes(o.value as LinkKind)),
  ];

  return (
    <section aria-label={t("maintenance.links.title")} className="mt-2 w-full rounded-md border border-border p-3">
      <h4 className="mb-2 text-sm font-semibold">{t("maintenance.links.title")}</h4>
      {kinds.length > 1 && (
        <Select
          label={t("maintenance.links.filter")}
          value={filter}
          options={filterOptions}
          onChange={(e) => setFilter(e.target.value as LinkKind | "all")}
        />
      )}
      {links.length === 0 && <p className="text-sm text-content-muted">{t("maintenance.links.none")}</p>}
      <ul className="flex flex-col gap-2">
        {shown.map((link) => {
          const Icon = KIND_ICONS[link.kind];
          return (
            <li key={link.id} className="flex flex-wrap items-center gap-2 text-sm">
              <Icon aria-hidden="true" className="h-4 w-4 shrink-0" />
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center break-all text-accent-fg underline sm:min-h-0"
              >
                {linkLabel(link)}
                <span className="sr-only"> ({t("maintenance.links.opensNewTab")})</span>
              </a>
              <Badge tone="neutral" label={providerLabel(link)} />
              {link.provider === "youtube" && link.videoId && online && (
                <Button type="button" variant="secondary" onClick={() => setPlaying(link)}>
                  {t("maintenance.links.watch")}
                </Button>
              )}
              {canWrite && (
                <>
                  <Select
                    label={t("maintenance.links.kind")}
                    aria-label={`${t("maintenance.links.kind")}: ${linkLabel(link)}`}
                    value={link.kind}
                    options={kindOptions(t)}
                    onChange={(e) => update.mutate({ id: link.id, kind: e.target.value as LinkKind })}
                  />
                  {confirming === link.id ? (
                    <>
                      <Button
                        requiresWrite
                        type="button"
                        variant="danger"
                        onClick={() => remove.mutate(link.id, { onSettled: () => setConfirming(null) })}
                      >
                        {t("maintenance.links.confirmDelete")}
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => setConfirming(null)}>
                        {t("common.cancel")}
                      </Button>
                    </>
                  ) : (
                    <Button
                      requiresWrite
                      type="button"
                      variant="secondary"
                      aria-label={t("maintenance.links.deleteNamed", { name: linkLabel(link) })}
                      onClick={() => setConfirming(link.id)}
                    >
                      {t("common.delete")}
                    </Button>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <MutationError error={add.error ?? update.error ?? remove.error} />
      {canWrite && (
        <div className="mt-3">
          <LinkAddForm onAdd={(data) => add.mutate(data)} isLoading={add.isPending} />
        </div>
      )}
      {playing?.videoId && (
        <YouTubeDialog
          videoId={playing.videoId}
          title={linkLabel(playing)}
          url={playing.url}
          onClose={() => setPlaying(null)}
        />
      )}
    </section>
  );
}
