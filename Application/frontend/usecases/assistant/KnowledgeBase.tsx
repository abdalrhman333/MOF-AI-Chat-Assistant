"use client";

import { Icon } from "@/shared/components/Icon";
import { ErrorState, Loading } from "@/shared/components/States";
import { formatDate } from "@/shared/lib/display";
import {
  countByStatus,
  filterDocuments,
  paginate,
  showingSummary,
  statusOf,
  type KbFilter,
} from "./lib/display";
import { docTypeLabel, type TextKey } from "@/shared/lib/i18n";
import type { DocumentsPayload, Lang } from "@/shared/lib/types";

const FILTERS: KbFilter[] = ["all", "indexed", "processing", "failed"];

/** When the daily sync last succeeded — not when a document last changed.
 *  An unchanged project is still checked every day; its newest document date
 *  would make current data look weeks stale. Missing or unreadable is said as
 *  such, never shown as a date that is not true. */
function SyncCard({
  lang,
  t,
  lastSync,
}: {
  lang: Lang;
  t: (key: TextKey) => string;
  lastSync: string | null;
}) {
  const when = lastSync ? new Date(lastSync) : null;
  const valid = when && !Number.isNaN(when.getTime());
  return (
    <div className="synccard">
      <Icon name="sync" />
      <div>
        <small>{t("lastsync")}</small>
        <b>{valid ? formatDate(lang, when, true) : t("syncunknown")}</b>
      </div>
    </div>
  );
}

export function KnowledgeBase({
  lang,
  t,
  data,
  error,
  filter,
  query,
  page,
  onFilter,
  onQuery,
  onPage,
}: {
  lang: Lang;
  t: (key: TextKey) => string;
  data: DocumentsPayload | null;
  error: string | null;
  filter: KbFilter;
  query: string;
  page: number;
  onFilter: (next: KbFilter) => void;
  onQuery: (next: string) => void;
  onPage: (next: number) => void;
}) {
  if (error) {
    return (
      <div className="pane" id="kbView">
        {/* No retry button: the sub-link that opened this screen reloads
            it, and a 403 here has already ended the session. */}
        <ErrorState t={t} message={error} />
      </div>
    );
  }
  // Was a blank white pane while the documents were on their way, which
  // reads as "this project has nothing" rather than "wait".
  if (!data) {
    return (
      <div className="pane" id="kbView">
        <Loading t={t} />
      </div>
    );
  }

  const counts = countByStatus(data.documents);
  const rows = filterDocuments(lang, data.documents, filter, query);
  const { pages, start, shown, page: current } = paginate(rows, page);

  return (
    <div className="pane" id="kbView">
      <div className="kbtitle">
        <h1>{t("kbtitle")}</h1>
        <p>{t("kbsub")}</p>
      </div>

      <div className="kbbar">
        <div className="filters">
          {FILTERS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => {
                onFilter(key);
                onPage(0);
              }}
            >
              {`${t(key)} ${counts[key]}`}
            </button>
          ))}
        </div>
        {/* The card and the search box are one group, so a narrow screen
            moves them down together instead of separating them. */}
        <div className="kbtools">
          <SyncCard lang={lang} t={t} lastSync={data.last_sync} />
          <label className="searchbox">
            <Icon name="search" />
            <input
              type="search"
              placeholder={t("kbsearch")}
              value={query}
              onChange={(event) => {
                onQuery(event.target.value);
                onPage(0);
              }}
            />
          </label>
        </div>
      </div>

      <div className="tablecard">
        <table>
          <thead>
            <tr>
              <th>{t("docname")}</th>
              <th>{t("doctype")}</th>
              <th>{t("docstate")}</th>
            </tr>
          </thead>
          <tbody>
            {shown.length ? (
              shown.map((doc, i) => {
                const status = statusOf(doc);
                return (
                  <tr key={`${doc.filename}-${i}`}>
                    <td className="docname">{doc.filename}</td>
                    <td>{docTypeLabel(lang, doc.doc_type)}</td>
                    <td>
                      <span className={`status ${status}`}>{t(status)}</span>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td className="muted" colSpan={3}>
                  {t("kbnone")}
                </td>
              </tr>
            )}
          </tbody>
        </table>

        <div className="pager">
          <button
            type="button"
            title={t("prevpage")}
            aria-label={t("prevpage")}
            disabled={current === 0}
            onClick={() => onPage(current - 1)}
          >
            <Icon name="prev" flip />
          </button>
          <button
            type="button"
            title={t("nextpage")}
            aria-label={t("nextpage")}
            disabled={current >= pages - 1}
            onClick={() => onPage(current + 1)}
          >
            <Icon name="next" flip />
          </button>
          <span className="spacer" />
          <span>{showingSummary(lang, rows.length, start, shown.length)}</span>
        </div>
      </div>
    </div>
  );
}
