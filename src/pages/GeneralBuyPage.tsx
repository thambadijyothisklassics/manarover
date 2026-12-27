import { CategoriesPage } from "./CategoriesPage";

/** Scheduled shopping has its own route, category tree and product listing. */
export function GeneralBuyPage() {
  return <CategoriesPage forcedMode="general" />;
}
