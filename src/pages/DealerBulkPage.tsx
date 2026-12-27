import { CategoriesPage } from "./CategoriesPage";
/** Same catalogue UI as General Buy, with dealer-only routes and purchase rules. */
export function DealerBulkPage() { return <CategoriesPage forcedMode="general" dealer />; }
