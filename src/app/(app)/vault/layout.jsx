// src/app/(app)/vault/layout.jsx
import { VaultProvider } from "@/modules/vault/context/VaultContext";

export default function VaultLayout({ children }) {
  return (
    <VaultProvider>
      <div className="h-full w-full overflow-y-auto">{children}</div>
    </VaultProvider>
  );
}