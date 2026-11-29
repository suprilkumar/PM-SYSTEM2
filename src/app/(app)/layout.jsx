// src/app/(app)/layout.jsx
import { redirect } from "next/navigation";
import Sidebar from "@/components/layout/Sidebar";
import TopNav from "@/components/layout/TopNav";
import { getCurrentUser } from "@/core/auth/session";

export default async function AppLayout({ children }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

return (
    <div className="flex h-dvh overflow-hidden bg-background">
      <Sidebar />
      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        <TopNav />
        {/* pt-14 offsets the fixed nav; on mobile no bottom padding needed now */}
        <main className="min-h-0 flex-1 overflow-hidden pt-14">{children}</main>
      </div>
    </div>
  );
}