import { useSyncExternalStore } from "react";
import { localDate } from "./body";

function subscribe(onChange: () => void): () => void {
  const timer = setInterval(onChange, 60_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}

const getToday = () => localDate();

/** Today's local date, updated if the app is left open past midnight. */
export function useToday(): string {
  return useSyncExternalStore(subscribe, getToday, getToday);
}
