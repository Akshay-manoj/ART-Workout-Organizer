"use client";

import { useState } from "react";
import { Check, HeartPulse, Plus, X } from "lucide-react";
import { CARDIO_TYPES, createCardioLog, EFFORT_META } from "@/lib/cardio";
import type { CardioLog, CardioPlan } from "@/lib/types";
import { parseNum } from "@/lib/utils";

interface CardioCardProps {
  cardio: CardioLog | undefined;
  /** Used when cardio is added to a workout that has none. */
  plan: CardioPlan;
  onChange: (cardio: CardioLog | undefined) => void;
}

const field =
  "h-[42px] w-full rounded-xl border border-[#242f2c] bg-[#141b19] px-2.5 text-sm font-semibold text-[#f2f6f5] outline-none placeholder:text-[#4e5b56] focus:border-[#18b77a]";

export function CardioCard({ cardio, plan, onChange }: CardioCardProps) {
  const [needsMinutes, setNeedsMinutes] = useState(false);

  if (!cardio) {
    return (
      <button
        type="button"
        onClick={() => onChange(createCardioLog(plan))}
        className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[#2a3633] bg-[#101514] px-4 py-3 text-xs font-semibold text-[#a3b3ad]"
      >
        <Plus className="h-3.5 w-3.5" />
        Add cardio
      </button>
    );
  }

  const effort = EFFORT_META[cardio.effort];
  const types = CARDIO_TYPES.includes(cardio.type) ? CARDIO_TYPES : [cardio.type, ...CARDIO_TYPES];

  const toggleDone = () => {
    if (cardio.completed) return onChange({ ...cardio, completed: false });
    // Left blank means the planned time was done
    const minutes = cardio.minutes || String(cardio.targetMinutes);
    if (parseNum(minutes) === 0) return setNeedsMinutes(true);
    onChange({ ...cardio, minutes, completed: true });
  };

  return (
    <section aria-label="Cardio" className="rounded-2xl border border-[#202927] bg-[#101514] p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-[16px] font-semibold text-[#f2f6f5]">
            <HeartPulse className="h-4 w-4 text-[#18b77a]" />
            Cardio
          </h3>
          <p className="mt-0.5 text-xs text-[#8c9a95]">
            Target: {cardio.targetMinutes} min · {effort.label} · after lifting
          </p>
        </div>
        {!cardio.completed && (
          <button
            type="button"
            aria-label="Remove cardio from this workout"
            onClick={() => onChange(undefined)}
            className="rounded-lg p-2 text-[#8c9a95] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-[#7c8c86]">
        {cardio.notes || effort.hint}
      </p>

      <div className="mt-3 grid grid-cols-[1fr_84px_42px] items-center gap-2">
        <select
          value={cardio.type}
          onChange={(e) => onChange({ ...cardio, type: e.target.value })}
          aria-label="Cardio type"
          className={field}
        >
          {types.map((t) => (
            <option key={t} value={t} className="bg-[#111615]">
              {t}
            </option>
          ))}
        </select>
        <input
          type="text"
          inputMode="numeric"
          value={cardio.minutes}
          placeholder={`${cardio.targetMinutes} min`}
          onChange={(e) => {
            setNeedsMinutes(false);
            const minutes = e.target.value.replace(/[^0-9]/g, "").slice(0, 3);
            // Finished cardio without a time no longer counts
            onChange({
              ...cardio,
              minutes,
              completed: cardio.completed && parseNum(minutes) > 0,
            });
          }}
          aria-label="Cardio minutes"
          className={field}
        />
        <button
          type="button"
          onClick={toggleDone}
          aria-label={`Mark cardio ${cardio.completed ? "incomplete" : "complete"}`}
          className={`flex h-[42px] w-[42px] items-center justify-center rounded-xl border transition active:scale-90 ${
            cardio.completed
              ? "border-[#1ed08b] bg-[#18b77a] text-[#051a11]"
              : "border-[#2b3734] bg-[#161e1c] text-[#5c6b66]"
          }`}
        >
          <Check className="h-4.5 w-4.5 stroke-[2.75]" />
        </button>
      </div>
      {needsMinutes && (
        <p role="alert" className="mt-1 text-[11px] font-medium text-[#eab459]">
          Enter how many minutes you did.
        </p>
      )}
    </section>
  );
}
