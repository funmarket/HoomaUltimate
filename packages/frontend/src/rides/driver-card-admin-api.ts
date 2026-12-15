import type {
  RideDriverReportAdminPage,
  RideDriverDisplayReviewPage,
  RideDriverRegistrationSlot,
} from "@hooma/contracts/rides";
import { request, type HoomaTransport } from "../api";

export function createRideDriverCardAdminApi(transport: HoomaTransport) {
  const base = "/api/v1/admin/rides/driver-card";
  return {
    reports: (cursor?: string | null) => {
      const query = new URLSearchParams({ limit: "25" });
      if (cursor) query.set("cursor", cursor);
      return request<RideDriverReportAdminPage>(transport, `${base}/reports?${query}`);
    },
    reviewReport: (reportId: string) =>
      request<{ status: "REVIEWED" }>(
        transport,
        `${base}/reports/${encodeURIComponent(reportId)}/review`,
        { method: "POST" },
      ),
    displayReview: (cursor?: string | null) => {
      const query = new URLSearchParams({ limit: "25" });
      if (cursor) query.set("cursor", cursor);
      return request<RideDriverDisplayReviewPage>(transport, `${base}/display-review?${query}`);
    },
    evidenceUrl: (userId: string, slot: RideDriverRegistrationSlot, revision: string) =>
      `${base}/display-review/${encodeURIComponent(userId)}/evidence/${slot}?revision=${encodeURIComponent(revision)}`,
    approveDisplay: (
      userId: string,
      slot: Exclude<RideDriverRegistrationSlot, "PLATE">,
      reviewRevision: string,
      file: File,
    ) =>
      request(
        transport,
        `${base}/display-review/${encodeURIComponent(userId)}/${slot}/approve?revision=${encodeURIComponent(reviewRevision)}`,
        {
          method: "POST",
          headers: { "content-type": file.type || "application/octet-stream" },
          body: file,
        },
      ),
  };
}
