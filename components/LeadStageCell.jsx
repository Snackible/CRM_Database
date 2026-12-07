"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client-api";
import StageControl from "@/components/StageControl";

// Editable StageControl for server-rendered tables (Overview, Insights) that only pass
// a lead's id and current stage, not the save/refresh wiring LeadsList.jsx builds itself.
export default function LeadStageCell({ id, stage, size = "sm" }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  async function onChange(next) {
    setSaving(true);
    try {
      await api(`/api/clients/${id}`, { method: "PATCH", body: { leadStage: next || null } });
      router.refresh();
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
  }

  return <StageControl stage={stage} onChange={onChange} disabled={saving} size={size} />;
}
