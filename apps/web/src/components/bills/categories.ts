import type { BillCategory } from "@billbuddy/core";

/** Display names for the categories the model and the review form pick from. */
export const CATEGORY_LABEL: Record<BillCategory, string> = {
  office_supplies: "Office supplies",
  software: "Software",
  equipment: "Equipment",
  inventory: "Stock for resale",
  travel: "Travel",
  fuel: "Fuel",
  food: "Food",
  rent: "Rent",
  utilities: "Electricity and water",
  telecom: "Phone and internet",
  professional_services: "Professional services",
  repairs: "Repairs",
  other: "Other",
};
