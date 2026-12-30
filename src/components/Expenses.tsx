import { useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { localDate } from "@/lib/body";
import type { Expense } from "@/lib/types";
import { uid } from "@/lib/utils";

const categories = ["Membership fees", "Personal training", "Equipment", "Supplements", "Travel", "Other"];
const field = "mt-1 block w-full min-w-0 rounded-xl border border-[#30403c] bg-[#0a100f] p-3 text-base text-white";
const action = "flex items-center justify-center gap-1 rounded-xl bg-[#4ad29d] px-3 py-2.5 text-sm font-bold text-[#07251b]";

function money(cents: number, currency: string) {
  return (cents / 100).toLocaleString(undefined, {
    style: "currency", currency, currencyDisplay: "code", minimumFractionDigits: 2,
  });
}

interface Props {
  entries: Expense[];
  onSave: (entry: Expense) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function Expenses({ entries, onSave, onDelete }: Props) {
  const today = localDate(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = editing === "new" ? null : editing;
  const recent = entries.reduce<Expense | undefined>((last, item) =>
    !last || item.updatedAt > last.updatedAt ? item : last, undefined);
  const visible = entries.filter((entry) => entry.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  const currencies = [...new Set(visible.map((entry) => entry.currency))];

  async function commit(operation: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await operation();
      setEditing(null);
    } catch {
      setError("Could not save changes. Check your device storage and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">Gym expenses</h2>
        {!editing && (
          <button disabled={busy} className={action} onClick={() => setEditing("new")}>
            <Plus size={16} /> Add expense
          </button>
        )}
      </div>
      {error && <p role="alert" className="text-rose-300">{error}</p>}
      {editing && (
        <form className="rounded-2xl border border-[#253632] bg-[#101514] p-4"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const date = String(data.get("date"));
            const cents = Math.round(Number(data.get("amount")) * 100);
            if (!Number.isSafeInteger(cents) || cents < 1) {
              setError("Enter a positive amount.");
              return;
            }
            void commit(async () => {
              await onSave({
                id: current?.id ?? uid("expense"), date, cents,
                category: String(data.get("category")),
                currency: String(data.get("currency")).toUpperCase(),
                note: String(data.get("note")).trim(),
                updatedAt: new Date().toISOString(),
              });
              setMonth(date.slice(0, 7));
            });
          }}>
          <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-3 text-xs text-[#afc6bf]">
            <label>Amount
              <input required name="amount" type="number" inputMode="decimal" min="0.01" max="999999999.99" step="0.01"
                defaultValue={current ? current.cents / 100 : ""} placeholder="0.00" className={field} />
            </label>
            <label>Currency
              <input required name="currency" pattern="[a-zA-Z]{3}" maxLength={3} list="currency-codes"
                defaultValue={current?.currency ?? recent?.currency ?? "INR"} className={field + " uppercase"} />
              <datalist id="currency-codes">
                {["INR", "USD", "EUR", "GBP", "AED", "CAD", "AUD"].map((code) => <option key={code} value={code} />)}
              </datalist>
            </label>
            <label className="col-span-2">Category
              <select name="category" className={field} defaultValue={current?.category}>
                {categories.map((category) => <option key={category}>{category}</option>)}
              </select>
            </label>
            <label className="col-span-2">Payment date
              <input required type="date" name="date" className={field}
                defaultValue={current?.date ?? (today.startsWith(month) ? today : month + "-01")} />
            </label>
            <label className="col-span-2">Note (optional)
              <input name="note" maxLength={150} defaultValue={current?.note} className={field} placeholder="e.g. Annual gym pass" />
            </label>
            <button type="button" onClick={() => { setEditing(null); setError(""); }}>Cancel</button>
            <button type="submit" className={action}>{busy ? "Saving…" : "Save expense"}</button>
          </fieldset>
        </form>
      )}
      <div className="rounded-2xl border border-[#214b3d] bg-[#0c211a] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Monthly spending</h3>
          <input aria-label="Month" type="month" className="max-w-full rounded-lg bg-[#122f25] p-2"
            value={month} onChange={(event) => setMonth(event.target.value || today.slice(0, 7))} />
        </div>
        {visible.length === 0 && <p className="mt-3 text-[#acc6bc]">No expenses recorded this month.</p>}
        {currencies.map((currency) => {
          const totals = new Map<string, number>();
          let total = 0;
          for (const entry of visible) {
            if (entry.currency !== currency) continue;
            total += entry.cents;
            totals.set(entry.category, (totals.get(entry.category) ?? 0) + entry.cents);
          }
          return (
            <div key={currency} className="mt-3 space-y-2">
              <p className="text-2xl font-bold text-[#4ad29d]">{money(total, currency)}</p>
              {[...totals].map(([category, amount]) => (
                <div key={category} className="flex justify-between gap-2 text-xs">
                  <span>{category}</span><span>{money(amount, currency)}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {visible.map((entry) => (
        <article key={entry.id} className="flex items-center gap-1 border-b border-[#24342e] pb-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{entry.category}</p>
            <p className="break-words text-xs text-[#a6bab2]">{entry.date} {entry.note}</p>
            <p className="mt-1 font-bold">{money(entry.cents, entry.currency)}</p>
          </div>
          <button aria-label={`Edit ${entry.category} ${entry.date}`} disabled={!!editing || busy}
            className="p-3" onClick={() => { setEditing(entry); window.scrollTo(0, 0); }}><Pencil size={16} /></button>
          <button aria-label={`Delete ${entry.category} ${entry.date}`} disabled={!!editing || busy}
            className="p-3 text-rose-300" onClick={() => {
              if (window.confirm(`Delete ${money(entry.cents, entry.currency)} for ${entry.category}?`)) {
                void commit(() => onDelete(entry.id));
              }
            }}><Trash2 size={16} /></button>
        </article>
      ))}
    </section>
  );
}
