import { DOCUMENT_STATUS_LABELS } from "@/lib/labels";

const STYLES: Record<string, string> = {
  RECEIVED: "bg-google-yellow/15 text-[#b06000]",
  IN_PROGRESS: "bg-google-blue/15 text-google-blue",
  CLOSED: "bg-gray-100 text-gray-600",
  PENDING_VALIDATION: "bg-google-yellow/15 text-[#b06000]",
  PENDING_OPINION: "bg-google-blue/15 text-google-blue",
  DRAFT: "bg-gray-100 text-gray-700",
  IN_REVIEW: "bg-google-yellow/15 text-[#b06000]",
  RETURNED: "bg-google-red/10 text-google-red",
  APPROVED: "bg-google-green/15 text-[#1e7e3e]",
  SENT: "bg-google-green/15 text-[#1e7e3e]",
  PENDING: "bg-google-yellow/15 text-[#b06000]",
  REJECTED: "bg-google-red/10 text-google-red",
};

export default function DocumentStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${STYLES[status] ?? "bg-gray-100 text-gray-700"}`}
    >
      {DOCUMENT_STATUS_LABELS[status] ?? status}
    </span>
  );
}
