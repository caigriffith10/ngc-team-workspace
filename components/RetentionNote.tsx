import { REQUEST_RETENTION_DAYS } from "@/lib/service"

/** Disclaimer shown wherever requests are listed. */
export default function RetentionNote({ hours }: { hours?: boolean }) {
  return (
    <p className="muted retention">
      Reviewed requests (approved or denied) are cleared automatically {REQUEST_RETENTION_DAYS} days after they are reviewed. Waiting requests are never cleared.
      {hours && " Hours from an approved request stay in the total; only the request itself is removed."}
    </p>
  )
}
