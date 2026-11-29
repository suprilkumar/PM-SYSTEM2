// src/app/(app)/vault/page.jsx
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { useVault } from "@/modules/vault/context/VaultContext";
import VaultItemList from "@/modules/vault/components/VaultItemList";

export default function VaultRoot() {
  const router = useRouter();
  const { isUnlocked } = useVault();
  const { data, isLoading } = useSWR("/api/vault/settings");

  useEffect(() => {
    if (isLoading) return;
    if (!data?.configured) router.replace("/vault/setup");
    else if (!isUnlocked) router.replace("/vault/unlock");
  }, [data, isLoading, isUnlocked, router]);

  if (isLoading || !isUnlocked) {
    return (
      <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-8">
        <p className="text-sm text-muted-foreground">Loading vault…</p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-8 md:py-8">
      <VaultItemList />
    </div>
  );
}