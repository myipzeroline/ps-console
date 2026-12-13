"use client";

import { useRouter } from "next/navigation";
import { useId } from "react";

/** How many rows a list shows on a page: choosing one goes to that list from its first page. */
export function PerPage({ label, value, options }: { label: string; value: number; options: { value: number; href: string }[] }) {
  const router = useRouter();
  const id = useId();
  return (
    <span className="flex items-center gap-2 text-sm text-ink-2">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onChange={(e) => router.push(options.find((o) => o.value === Number(e.target.value))?.href ?? "")}
        className="h-10 rounded-control border border-line-strong bg-surface px-2.5 text-sm text-ink"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.value}
          </option>
        ))}
      </select>
    </span>
  );
}
