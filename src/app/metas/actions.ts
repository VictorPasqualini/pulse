"use server";

import { revalidatePath } from "next/cache";
import { writeConfig } from "@/lib/config";
import type { SavingsBox } from "@/lib/types";

/**
 * Reads a typed amount the way a Brazilian would write it: "1234,56",
 * "1.234,56" and "R$ 1.234,56" are all the same number. Without a comma, dots
 * grouped by three are thousands ("1.234"); any other dot is a decimal point.
 */
function parseAmount(raw: string): number | null {
  const text = raw.replace(/r\$|\s/gi, "");
  if (!text) return null;
  let normalized: string;
  if (text.includes(",")) normalized = text.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) normalized = text.replace(/\./g, "");
  else normalized = text;
  const value = Number(normalized);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** The cofrinhos form posts rows as box.N.name / box.N.amount. A row with no
 *  amount is dropped, which is how a cofrinho is removed. */
export async function saveSavings(formData: FormData): Promise<void> {
  const rows = Number(formData.get("rows") ?? 0);
  const savings: SavingsBox[] = [];
  for (let i = 0; i < Math.min(rows, 50); i++) {
    const amount = parseAmount(String(formData.get(`box.${i}.amount`) ?? ""));
    if (amount == null) continue;
    const name = String(formData.get(`box.${i}.name`) ?? "").trim();
    savings.push({ name, amount });
  }

  await writeConfig({ savings, savingsUpdatedAt: new Date().toISOString() });
  revalidatePath("/metas");
}
