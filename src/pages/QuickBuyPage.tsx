import { CategoriesPage } from "./CategoriesPage";

/** Express shopping has its own route, title, category tree and product listing. */
export function QuickBuyPage() {
  return <CategoriesPage forcedMode="quick" />;
}
