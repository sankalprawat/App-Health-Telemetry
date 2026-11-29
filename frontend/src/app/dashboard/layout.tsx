import type { Metadata } from "next";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { DashboardProvider } from "@/context/DashboardContext";

export const metadata: Metadata = {
  title: "Dashboard — AppHealthTele",
};

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <DashboardProvider>
      <DashboardShell>{children}</DashboardShell>
    </DashboardProvider>
  );
}
