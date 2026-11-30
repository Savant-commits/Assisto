import { z } from "zod";

export const OTHER_CITY_VALUE = "__other_city__";

export const CITY_GROUPS = [
  {
    label: "Chidambaram & nearby",
    options: [
      { label: "Chidambaram", value: "Chidambaram" },
      { label: "Annamalai Nagar", value: "Annamalai Nagar" },
      { label: "Ammapettai", value: "Ammapettai" },
      { label: "Usuppur", value: "Usuppur" },
      { label: "Lalpuram", value: "Lalpuram" },
    ],
  },
  {
    label: "Other",
    options: [{ label: "Other (type your town)", value: OTHER_CITY_VALUE }],
  },
] as const;

export type ListedCity = (typeof CITY_GROUPS)[0]["options"][number]["value"];

export const CITY_SELECT_ITEMS: { label: string; value: string }[] = CITY_GROUPS.flatMap((group) =>
  group.options.map((option) => ({ label: option.label, value: option.value }))
);

export function isListedCity(value: string): value is ListedCity {
  return CITY_GROUPS[0].options.some((option) => option.value === value);
}

export function normalizeCityKey(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[\p{P}\p{S}]/gu, "")
    .replace(/\s/g, "");
}

export function canonicalizeCity(value: string): string {
  const key = normalizeCityKey(value);
  const listedCity = CITY_GROUPS[0].options.find((option) => normalizeCityKey(option.value) === key);
  return listedCity?.label ?? value.trim();
}

export const cityValueSchema = z
  .string()
  .trim()
  .min(2, "Enter a town or city name (at least 2 characters)")
  .max(60, "Town or city must be 60 characters or fewer")
  .refine((value) => value !== OTHER_CITY_VALUE, "Enter your town or city")
  .transform(canonicalizeCity);