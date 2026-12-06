"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { saveDigitalPlaybillConfigPg } from "@/app/lib/db/digital-playbill-repo";
import {
  normalizeDigitalPlaybillConfig,
  type DigitalPlaybillConfig,
} from "@/app/lib/digital-playbill-helpers";

const saveDigitalPlaybillSchema = z.object({
  tenant: z.string().trim().min(1).max(80),
  productionId: z.number().int().positive(),
  config: z.object({
    directorsNote: z.string().max(4000).default(""),
    directorsNoteAuthor: z.string().max(160).default(""),
    acknowledgments: z.string().max(3500).default(""),
    sponsors: z.array(z.string().max(160)).max(50).default([]),
    runtimeNote: z.string().max(160).default(""),
    intermissionNote: z.string().max(180).default(""),
    castGroupingMode: z.enum(["tier", "billing", "alphabetical"]).default("tier"),
    visibility: z.object({
      showDirectorsNote: z.boolean(),
      showCastList: z.boolean(),
      showCastBios: z.boolean(),
      showHeadshots: z.boolean(),
      showCreativeTeam: z.boolean(),
      showMusicalNumbers: z.boolean(),
      showAcknowledgments: z.boolean(),
    }),
  }),
});

export interface SaveDigitalPlaybillResult {
  success: boolean;
  config?: DigitalPlaybillConfig;
  error?: string;
}

export async function saveDigitalPlaybillConfigAction(input: {
  tenant: string;
  productionId: number;
  config: DigitalPlaybillConfig;
}): Promise<SaveDigitalPlaybillResult> {
  const parsed = saveDigitalPlaybillSchema.safeParse(input);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      success: false,
      error: firstIssue?.message || "Invalid playbill settings.",
    };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) {
    return { success: false, error: guard.error };
  }

  try {
    const normalized = normalizeDigitalPlaybillConfig(parsed.data.config);
    const saved = await saveDigitalPlaybillConfigPg(
      parsed.data.tenant,
      parsed.data.productionId,
      normalized
    );

    revalidatePath(`/${parsed.data.tenant}/playbill/${parsed.data.productionId}`);
    revalidatePath(`/${parsed.data.tenant}/playbill`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/playbill`);
    revalidatePath(`/${parsed.data.tenant}/production/active/playbill`);

    return { success: true, config: saved };
  } catch (err) {
    console.error("saveDigitalPlaybillConfigAction error:", err);
    return { success: false, error: "Failed to save digital playbill settings." };
  }
}
