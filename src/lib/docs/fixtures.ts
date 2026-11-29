import { fullLedger } from "../settlement/fixtures";
import type { DocsBoard } from "./types";

// Dev-only sample boards (?docs=full|empty|error), same members as the settlement fixtures.
// Sample documents have no real file, so they show without a View link; uploads in this tab do work.

export function docsFixture(key: string): DocsBoard | null {
  const base = { householdName: fullLedger.householdName, members: fullLedger.members };

  const full: DocsBoard = {
    ...base,
    notes: [
      {
        id: "lease",
        title: "Lease and landlord",
        body: "Lease runs Aug 1, 2026 to Jul 31, 2027.\nLandlord: Dana Reyes, (555) 014-2290.\nMaintenance requests go through the tenant portal; emergencies call Dana directly.",
        createdBy: "you",
        createdAt: "2026-08-02T15:00:00Z",
        updatedAt: "2026-10-12T19:30:00Z",
      },
      {
        id: "wifi",
        title: "Wifi",
        body: "Network: maple-house\nThe password is on the router in the hall closet.",
        createdBy: "priya",
        createdAt: "2026-08-05T20:00:00Z",
        updatedAt: "2026-08-05T20:00:00Z",
      },
      { id: "quiet", title: "Quiet hours after 11pm on weeknights", body: "", createdBy: "devon", createdAt: "2026-09-01T12:00:00Z", updatedAt: "2026-09-01T12:00:00Z" },
    ],
    documents: [
      { id: "d1", title: "Signed lease 2026-27", path: "sample/lease.pdf", sizeBytes: 2_450_000, uploadedBy: "you", createdAt: "2026-08-02T15:05:00Z" },
      { id: "d2", title: "Renter's insurance policy", path: "sample/insurance.pdf", sizeBytes: 830_000, uploadedBy: "sam", createdAt: "2026-09-14T10:00:00Z" },
    ],
  };

  switch (key) {
    case "full":
      return full;
    case "empty":
      return { ...base, notes: [], documents: [] };
    case "error":
      // The files' links couldn't be made: the list still shows, with the reason.
      return { ...full, linkError: "Sample error: the storage service didn't answer." };
    default:
      return null;
  }
}
