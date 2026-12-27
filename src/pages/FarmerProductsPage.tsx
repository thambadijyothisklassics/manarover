import { CategoriesPage } from "./CategoriesPage";

/** Farmer inventory keeps General Delivery scheduling, but is shopped separately. */
export function FarmerProductsPage() {
  return <CategoriesPage forcedMode="farmer" />;
}
