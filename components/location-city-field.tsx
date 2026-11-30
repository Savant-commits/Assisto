"use client";

import type { Control, FieldPath, FieldValues } from "react-hook-form";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  CITY_GROUPS,
  CITY_SELECT_ITEMS,
  OTHER_CITY_VALUE,
  isListedCity,
} from "@/lib/locations/city-options";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectGroupLabel,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@/components/ui/select";

type CityFieldProps<TFieldValues extends FieldValues> = {
  control: Control<TFieldValues>;
  name: FieldPath<TFieldValues>;
  label: string;
};

export function CityField<TFieldValues extends FieldValues>({ control, name, label }: CityFieldProps<TFieldValues>) {
  return (
    <FormField
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const city = typeof field.value === "string" ? field.value : "";
        const isCustomCity = !isListedCity(city);

        return (
          <FormItem>
            <Select
              name={isCustomCity ? undefined : field.name}
              items={CITY_SELECT_ITEMS}
              value={isCustomCity ? OTHER_CITY_VALUE : city}
              onValueChange={(value) => {
                if (!value) return;
                if (value === OTHER_CITY_VALUE) {
                  if (!isCustomCity) field.onChange("");
                  return;
                }
                field.onChange(value);
              }}
            >
              <SelectLabel className={fieldState.error ? "text-destructive" : undefined}>{label}</SelectLabel>
              <FormControl>
                <SelectTrigger
                  ref={isCustomCity ? undefined : field.ref}
                  onBlur={field.onBlur}
                  className="min-h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </FormControl>
              <SelectContent>
                {CITY_GROUPS.map((group) => (
                  <SelectGroup key={group.label}>
                    <SelectGroupLabel>{group.label}</SelectGroupLabel>
                    {group.options.map((option) => (
                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
            {isCustomCity && (
              <FormItem>
                <FormLabel>Enter your town or city</FormLabel>
                <FormControl>
                  <Input
                    ref={isCustomCity ? field.ref : undefined}
                    name={field.name}
                    value={city}
                    maxLength={60}
                    placeholder="Town or city name"
                    onChange={(event) => field.onChange(event.target.value)}
                    onBlur={(event) => {
                      field.onBlur();
                      field.onChange(event.target.value.trim());
                    }}
                    className="min-h-11"
                  />
                </FormControl>
              </FormItem>
            )}
            <FormMessage />
          </FormItem>
        );
      }}
    />
  );
}