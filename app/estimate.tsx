"use client";
import { useEffect, useState } from "react";
import { api } from "./api";
// The most this request can cost, before anything is sent.
export function Estimate({
  prompt,
  attachment,
  mode,
  label,
  money,
}: {
  prompt: string;
  attachment: string | null;
  mode: string;
  label: string;
  money: (n: number) => string;
}) {
  const [guess, setGuess] = useState<{ model: string; max: number }>();
  const text = prompt.trim();
  useEffect(() => {
    let current = true;
    const wait = setTimeout(() => {
      if (!text) return setGuess(undefined);
      api("gateway/estimate", { prompt: text, attachment, mode })
        .then((r) => current && setGuess(r.open ? r : undefined))
        .catch(() => current && setGuess(undefined));
    }, 900);
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [text, attachment, mode]);
  if (!text || !guess) return null;
  return (
    <p className="estimate" role="status">
      {label.replace("{max}", money(guess.max)).replace("{model}", guess.model)}
    </p>
  );
}
