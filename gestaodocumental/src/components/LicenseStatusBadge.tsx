import { LICENSE_STATUS_LABELS } from "@/lib/labels";

const STYLES: Record<string, string> = {
  PENDING: "bg-google-yellow/15 text-[#b06000]",
  APPROVED: "bg-google-blue/15 text-google-blue",
  REJECTED: "bg-google-red/10 text-google-red",
  GRANTED: "bg-google-green/15 text-[#1e7e3e]",
  REVOKED: "bg-gray-100 text-gray-600",
};

export default function LicenseStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${STYLES[status] ?? "bg-gray-100 text-gray-700"}`}
    >
      {LICENSE_STATUS_LABELS[status] ?? status}
    </span>
  );
}
